#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
同步“广州实验中学订阅号”的最新文章到 news.json。

两种来源：
  1) RSS / Atom（推荐）：wechat2rss、wewe-rss 等生成的订阅地址。
     链接是永久链接，封面可下载到站内，适合 GitHub Actions 定时跑。
  2) 搜狗微信搜索（仅限国内网络）：能拿到标题、日期、摘要、封面。
     但搜狗只给 6 小时有效的临时链接，必须加 --allow-temp-links 才会写入，
     只适合本地预览，不建议直接用于正式站点。

示例：
  python tools/sync_wechat_news.py --source rss --feed "$WECHAT2RSS_FEED"
  python tools/sync_wechat_news.py --source rss --feed "https://.../feed/xxx.xml" --dry-run
  python tools/sync_wechat_news.py --source sogou --allow-temp-links
"""

from __future__ import annotations

import argparse
import hashlib
import html
import io
import json
import os
import re
import sys
import urllib.parse
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any, Dict, Iterable, List, Optional, Tuple
from xml.etree import ElementTree as ET

import requests
from bs4 import BeautifulSoup

try:
    from PIL import Image
except Exception:  # pragma: no cover - Pillow 仅用于校验/压缩封面
    Image = None

CST = timezone(timedelta(hours=8))
UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/120.0.0.0 Safari/537.36"
)
SOGOU_HOST = "https://weixin.sogou.com"
DEFAULT_ACCOUNT = "广州实验中学订阅号"


def log(message: str) -> None:
    print(message, file=sys.stderr)


def clean_text(value: str, limit: int = 120) -> str:
    """去掉 HTML 标签、压缩空白，并按字数截断。"""
    if not value:
        return ""
    text = BeautifulSoup(value, "html.parser").get_text(" ", strip=True)
    text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) > limit:
        text = text[: limit - 1].rstrip("，。；、,. ") + "…"
    return text


def normalize_date(value: str) -> str:
    """把 RSS / 搜狗里各种日期格式统一成 YYYY-MM-DD。"""
    if not value:
        return ""
    value = value.strip()
    match = re.search(r"(20\d{2})[-/年.](\d{1,2})[-/月.](\d{1,2})", value)
    if match:
        return f"{int(match.group(1)):04d}-{int(match.group(2)):02d}-{int(match.group(3)):02d}"
    try:
        dt = parsedate_to_datetime(value)
        if dt:
            return dt.astimezone(CST).strftime("%Y-%m-%d")
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(CST).strftime("%Y-%m-%d")
    except Exception:
        return ""


def canonical_link(url: str) -> str:
    """去掉微信链接里会变化的参数，方便去重。"""
    if not url:
        return ""
    url = url.replace("&amp;", "&").replace("http://mp.weixin.qq.com/", "https://mp.weixin.qq.com/")
    url = url.split("#", 1)[0]
    # nwr_flag 是微信客户端追加的标记，不影响文章本身
    url = re.sub(r"[?&]nwr_flag=\d+", "", url)
    return url


def is_temp_wechat_link(url: str) -> bool:
    return bool(re.search(r"mp\.weixin\.qq\.com/s\?", url) and "signature=" in url)


def article_key(article: Dict[str, Any]) -> str:
    link = canonical_link(str(article.get("link") or ""))
    if link:
        return link
    return f"{article.get('date','')}|{article.get('title','')}"


def request_get(
    url: str,
    *,
    headers: Optional[Dict[str, str]] = None,
    params: Optional[Dict[str, str]] = None,
    timeout: int = 30,
) -> requests.Response:
    final_headers = {
        "User-Agent": UA,
        "Accept-Language": "zh-CN,zh;q=0.9",
    }
    if headers:
        final_headers.update(headers)
    response = requests.get(
        url, headers=final_headers, params=params, timeout=timeout, allow_redirects=True
    )
    response.raise_for_status()
    return response


# ---------------------------------------------------------------------------
# RSS / Atom
# ---------------------------------------------------------------------------

def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1].lower()


def _child_text(element: ET.Element, names: Iterable[str]) -> str:
    for child in list(element):
        if _local_name(child.tag) in names:
            if child.text and child.text.strip():
                return child.text.strip()
            # Atom 的 link 是属性
            href = child.attrib.get("href")
            if href:
                return href.strip()
    return ""


def _first_image_from_html(value: str, base_url: str) -> str:
    if not value:
        return ""
    soup = BeautifulSoup(value, "html.parser")
    img = soup.find("img")
    if not img:
        return ""
    src = img.get("src") or img.get("data-src") or ""
    if not src:
        return ""
    return urllib.parse.urljoin(base_url, src.replace("&amp;", "&"))


def parse_feed(xml_text: str, feed_url: str) -> List[Dict[str, Any]]:
    try:
        root = ET.fromstring(xml_text.encode("utf-8"))
    except ET.ParseError as exc:
        raise RuntimeError(f"RSS 解析失败：{exc}") from exc

    items: List[Dict[str, Any]] = []
    for node in root.iter():
        if _local_name(node.tag) not in {"item", "entry"}:
            continue

        title = clean_text(_child_text(node, {"title"}), 200)
        link = _child_text(node, {"link"})
        if not link:
            # 有些 feed 把链接放在 guid / id
            guid = _child_text(node, {"guid", "id"})
            if guid.startswith("http"):
                link = guid
        link = canonical_link(link)

        date = normalize_date(
            _child_text(node, {"pubdate", "published", "updated", "date"})
        )
        description = _child_text(node, {"description", "summary", "encoded", "content"})

        thumb = ""
        # media:content / media:thumbnail / enclosure
        for child in list(node):
            name = _local_name(child.tag)
            if name in {"content", "thumbnail"} and child.attrib.get("url"):
                thumb = child.attrib["url"]
                break
            if name == "enclosure" and child.attrib.get("url"):
                if str(child.attrib.get("type", "")).startswith("image/"):
                    thumb = child.attrib["url"]
                    break
        if not thumb:
            thumb = _first_image_from_html(description, feed_url)

        if not title or not link:
            continue
        items.append({
            "title": title,
            "link": link,
            "date": date,
            "desc": clean_text(description, 118),
            "thumb_url": thumb.replace("&amp;", "&") if thumb else "",
        })

    items.sort(key=lambda item: (item.get("date") or "", item.get("title") or ""), reverse=True)
    return items


def fetch_rss(feed_url: str, timeout: int) -> List[Dict[str, Any]]:
    response = request_get(feed_url, timeout=timeout)
    items = parse_feed(response.text, feed_url)
    if not items:
        raise RuntimeError("RSS 里没有解析到文章，请检查 feed 地址或格式")
    return items


# ---------------------------------------------------------------------------
# 搜狗微信搜索（国内网络）
# ---------------------------------------------------------------------------

def _unwrap_sogou_thumb(url: str) -> str:
    """搜狗缩略图是 img0*.sogoucdn.com/v2/thumb?...&url=<mmbiz>，取出原始 mmbiz 地址。"""
    if not url:
        return ""
    url = url.replace("&amp;", "&")
    if "sogoucdn.com" in url:
        parsed = urllib.parse.urlparse(url)
        query = urllib.parse.parse_qs(parsed.query)
        original = (query.get("url") or [""])[0]
        if original:
            return urllib.parse.unquote(original)
    return url


def fetch_sogou(account: str, timeout: int) -> List[Dict[str, Any]]:
    params = {
        "type": "1",
        "query": account,
        "ie": "utf8",
        "s_from": "input",
        "_sug_": "n",
        "_sug_type_": "",
    }
    response = request_get(
        f"{SOGOU_HOST}/weixin",
        headers={"Referer": f"{SOGOU_HOST}/"},
        params=params,
        timeout=timeout,
    )
    soup = BeautifulSoup(response.text, "html.parser")
    cards = soup.select("article.result-card")
    if not cards:
        if len(response.text) < 6000:
            raise RuntimeError(
                "搜狗返回了验证页/空页面。搜狗只对国内网络较友好，"
                "请在境内网络环境运行，或改用 RSS 来源。"
            )
        raise RuntimeError("搜狗页面里没有找到文章卡片，接口可能改版")

    items: List[Dict[str, Any]] = []
    for card in cards:
        title_node = card.find(
            "a", href=lambda href: href and "mp.weixin.qq.com/s" in href
        )
        if not title_node:
            continue

        link = canonical_link(title_node.get("href", ""))
        title = clean_text(title_node.get_text(" ", strip=True), 200)
        if not title or not link:
            continue

        captions = [node.get_text(strip=True) for node in card.select("span.text-yb-caption")]
        card_account = captions[0] if captions else ""
        card_date = captions[1] if len(captions) > 1 else ""
        if card_account and card_account != account:
            continue
        if not card_account:
            # 没有账号字段的卡片无法安全过滤，跳过
            continue

        summary_node = card.select_one("p")
        summary = clean_text(summary_node.get_text(" ", strip=True), 118) if summary_node else ""

        thumb = ""
        image_node = card.select_one('div[style*="background-image"]')
        if image_node:
            match = re.search(r"url\((.+?)\)", image_node.get("style", ""))
            if match:
                thumb = _unwrap_sogou_thumb(match.group(1).strip().strip("'\""))

        items.append({
            "title": title,
            "link": link,
            "date": normalize_date(card_date),
            "desc": summary,
            "thumb_url": thumb,
            "temp_link": is_temp_wechat_link(link),
        })

    items.sort(key=lambda item: (item.get("date") or "", item.get("title") or ""), reverse=True)
    if not items:
        raise RuntimeError(f"搜狗结果里没有找到公众号「{account}」的文章")
    return items


# ---------------------------------------------------------------------------
# 封面下载 / 合并 / 写入
# ---------------------------------------------------------------------------

def download_thumb(
    url: str,
    images_dir: Path,
    date: str,
    title: str,
    *,
    timeout: int,
) -> str:
    if not url:
        return ""
    headers = {"Referer": "https://mp.weixin.qq.com/"}
    try:
        response = request_get(url, headers=headers, timeout=timeout)
        content = response.content
        if len(content) < 5000:
            return ""
        content_type = response.headers.get("Content-Type", "")
        if "image" not in content_type and not content[:3] == b"\xff\xd8\xff":
            return ""

        if Image is not None:
            image = Image.open(io.BytesIO(content))
            image.load()
            width, height = image.size
            # 微信防盗链占位图通常是 140x140，直接丢弃
            if width < 300 or height < 100:
                log(f"跳过尺寸过小的封面：{width}x{height} {url[:80]}")
                return ""
            if width > 1200:
                height = int(height * 1200 / width)
                image = image.resize((1200, height), Image.LANCZOS)
            if image.mode not in {"RGB", "L"}:
                image = image.convert("RGB")
            buffer = io.BytesIO()
            image.save(buffer, format="JPEG", quality=82, optimize=True, progressive=True)
            content = buffer.getvalue()

        date_part = re.sub(r"\D", "", date) or datetime.now(CST).strftime("%Y%m%d")
        digest = hashlib.md5(f"{date}|{title}|{url}".encode("utf-8")).hexdigest()[:8]
        filename = f"news-{date_part}-{digest}.jpg"
        images_dir.mkdir(parents=True, exist_ok=True)
        (images_dir / filename).write_bytes(content)
        return f"/images/{filename}"
    except Exception as exc:
        log(f"封面下载失败：{url[:100]} ({exc})")
        return ""


def merge_articles(
    new_items: List[Dict[str, Any]],
    existing: List[Dict[str, Any]],
    *,
    limit: int,
    images_dir: Path,
    timeout: int,
) -> List[Dict[str, Any]]:
    merged: Dict[str, Dict[str, Any]] = {}
    for item in existing:
        if item.get("title"):
            merged[article_key(item)] = dict(item)

    # 以新抓到的文章为准，同标题+日期也覆盖旧记录
    old_by_date_title = {
        f"{item.get('date','')}|{item.get('title','')}": key
        for key, item in merged.items()
    }
    for item in new_items[: max(1, limit)]:
        key = article_key(item)
        old_key = old_by_date_title.get(f"{item.get('date','')}|{item.get('title','')}")
        old = merged.get(key, {})
        if old_key and old_key != key:
            # 链接变了但标题+日期相同，保留原封面，避免重复下载后丢图
            old = merged.pop(old_key, old)

        article: Dict[str, Any] = {
            "title": item["title"],
            "link": item["link"],
            "date": item.get("date", ""),
            "desc": item.get("desc", ""),
            "thumb": old.get("thumb", ""),
        }
        thumb = item.get("thumb_url", "")
        if thumb:
            local_thumb = download_thumb(
                thumb, images_dir, article["date"], article["title"], timeout=timeout
            )
            if local_thumb:
                article["thumb"] = local_thumb
        merged[key] = article

    articles = sorted(
        merged.values(),
        key=lambda item: (item.get("date") or "", item.get("title") or ""),
        reverse=True,
    )
    return articles[: max(1, limit)]


def load_existing(path: Path) -> List[Dict[str, Any]]:
    if not path.exists():
        return []
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data.get("articles", []) if isinstance(data, dict) else []
    except Exception:
        return []


def write_news(path: Path, articles: List[Dict[str, Any]]) -> bool:
    """返回是否真的写入了；文章没变化时不改动 updated 时间，避免每天产生空提交。"""
    if path.exists():
        try:
            old = json.loads(path.read_text(encoding="utf-8"))
            if isinstance(old, dict) and old.get("articles") == articles:
                return False
        except Exception:
            pass

    payload = {
        "updated": datetime.now(CST).strftime("%Y-%m-%d %H:%M"),
        "articles": articles,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="同步公众号文章到 news.json")
    parser.add_argument("--source", choices=["rss", "sogou"], required=True)
    parser.add_argument("--feed", default=os.environ.get("WECHAT2RSS_FEED", ""))
    parser.add_argument("--account", default=DEFAULT_ACCOUNT)
    parser.add_argument("--news-json", default="news.json")
    parser.add_argument("--images-dir", default="images")
    parser.add_argument("--limit", type=int, default=3)
    parser.add_argument("--timeout", type=int, default=30)
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument(
        "--allow-temp-links",
        action="store_true",
        help="允许写入搜狗 6 小时临时链接（仅本地预览，不建议正式站使用）",
    )
    args = parser.parse_args()

    if args.source == "rss":
        if not args.feed:
            log("缺少 --feed（或环境变量 WECHAT2RSS_FEED）")
            return 2
        items = fetch_rss(args.feed, args.timeout)
    else:
        items = fetch_sogou(args.account, args.timeout)
        if not args.allow_temp_links:
            log(
                "搜狗只提供 6 小时有效的临时链接，直接写进正式站会在几小时后失效。\n"
                "如只在本机预览，可加 --allow-temp-links；正式站请改用 RSS 来源。"
            )
            return 3

    if args.dry_run:
        for item in items[: args.limit]:
            print(json.dumps(item, ensure_ascii=False, indent=2))
        return 0

    news_path = Path(args.news_json)
    images_dir = Path(args.images_dir)
    existing = load_existing(news_path)
    articles = merge_articles(
        items,
        existing,
        limit=args.limit,
        images_dir=images_dir,
        timeout=args.timeout,
    )
    if not write_news(news_path, articles):
        log(f"{news_path} 没有变化，跳过写入")
        return 0
    log(f"已写入 {news_path}，共 {len(articles)} 篇")
    for article in articles:
        log(f"  {article.get('date','')}  {article.get('title','')}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
