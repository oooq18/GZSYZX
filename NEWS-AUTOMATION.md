# 新闻自动同步说明

## 先说结论

微信公众号没有公开的“文章列表 API”，纯静态的 GitHub Pages 也没法在浏览器里直接抓取微信文章。之前失败不是代码写错了，而是这条路本身走不通：

- `mp.weixin.qq.com/mp/profile_ext` 需要微信客户端里的 `key` / `pass_ticket`，外部拿不到，会返回“环境异常”验证页。
- 搜狗微信搜索能搜到公众号文章，但只给 **6 小时有效的临时链接**，而且对境外 IP 经常直接返回验证码。
- RSSHub 的 `wechat/ce`、`sogou`、`wechat2rss` 等路由，依赖的第三方服务大多已经失效或需要额外账号。

所以现在的 `news.json` 仍然是静态文件。要想“发布后自动出现在网站上”，需要借助一个能稳定拿到**永久文章链接**的中间服务。

## 三种可选方案

| 方案 | 成本 | 稳定性 | 需要什么 |
| --- | --- | --- | --- |
| wechat2rss / wewe-rss 的 RSS | 15 元/月起，或自建 | 高，链接永久 | 一个 RSS 地址，配置到 GitHub Secret |
| 自建 wewe-rss | 免费 | 中，需要常开机器 | 一台国内服务器 + Docker + 微信读书扫码 |
| 搜狗微信搜索 | 免费 | 低 | 国内网络，且只能拿 6 小时临时链接 |

**推荐第一种。** 拿到 RSS 后，本仓库的 GitHub Action 每天自动把最新 3 篇写进 `news.json`，并把封面下载到 `images/`，站点继续走 GitHub Pages，不需要服务器。

## 已写好的同步脚本

`tools/sync_wechat_news.py` 支持两种来源：

### 1. RSS / Atom（正式站用这个）

```bash
python tools/sync_wechat_news.py --source rss --feed "https://你的-rss-地址/feed/xxx.xml"
```

脚本会：

- 读取 RSS 里的标题、永久链接、发布日期、摘要、封面；
- 下载封面到 `images/news-日期-哈希.jpg`，自动丢弃微信 140×140 防盗链占位图；
- 按日期倒序合并进 `news.json`，默认保留最新 3 篇；
- 同一篇文章重复同步不会产生重复记录。

### 2. 搜狗微信搜索（仅本地预览）

```bash
python tools/sync_wechat_news.py --source sogou --allow-temp-links
```

不加 `--allow-temp-links` 时脚本会拒绝写入，因为搜狗给的是 6 小时临时链接，几小时后点开就会失效。它只适合在国内网络下临时看看最新标题/封面，**不要直接用于正式站**。

## 配置 GitHub Action

1. 在仓库 `Settings → Secrets and variables → Actions` 新增 Secret：
   - 名称：`WECHAT2RSS_FEED`
   - 值：你的 RSS 地址（例如 `https://wechat2rss.xlab.app/feed/xxxxxxxx.xml`）
2. 打开 `Actions → sync-wechat-news → Run workflow` 手动跑一次。
3. 之后每天北京时间 08:00 会自动运行；没有新文章时不会产生提交。

没配置 Secret 时，Action 会直接跳过，不会报错，也不会改动 `news.json`。

## 关于搜狗临时链接

如果你只是想先看效果，可以在本地跑搜狗模式，生成一份带临时链接的 `news.json`。但请记住：

- 临时链接一般 6 小时后失效；
- 搜狗对境外 IP 会返回验证码，GitHub Actions / Cloudflare Worker 都跑不了；
- 不要把这种链接提交到正式站。

正式站要么用 RSS 的永久链接，要么继续人工维护 `news.json`。
