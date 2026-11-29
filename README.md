# 广州实验中学官网

广州实验中学（Guangzhou Experimental Secondary School）静态官网，基于纯 HTML + CSS + JavaScript 构建，部署于 GitHub Pages。

## 页面结构

| 页面 | 文件 | 说明 |
|------|------|------|
| 首页 | `index.html` | 学校概览、二维码导航 |
| 学校简介 | `about/index.html` | 学校历史、定位、规模介绍 |
| 办学条件 | `condition/index.html` | 师资力量、办学设施 |
| 办学理念 | `philosophy/index.html` | 教学愿景、办学规划 |
| 404 | `404.html` | GitHub Pages 自定义错误页 |

## 技术栈

- **HTML5** — 语义化标签
- **CSS3** — 响应式布局，支持平板/手机适配
- **原生 JavaScript** — 滚动动画、头部交互（无框架依赖）
- **字体方案（流浪地球2）** — 中文标题：字魂创粗黑（子集）；英文/数字：Rajdhani Medium；倒计时数字：DIN 1451；正文：微软雅黑

### 字体子集

`fonts/字魂59号-创粗黑-subset.woff2` 和 `fonts/江城黑体900W-subset.woff2` 是按站内用字裁剪的子集文件。新增大量新文案后，如果标题缺字，用 `pyftsubset` 重新生成即可：

```bash
pyftsubset "fonts/字魂59号-创粗黑.ttf" \
  --text-file=<站内用字文本> \
  --output-file="fonts/字魂59号-创粗黑-subset.woff2" \
  --flavor=woff2 --layout-features='*' --no-hinting
```

## 本地开发

页面里的资源路径都是 `/style.css`、`/images/...` 这样的根路径绝对地址，**不能直接双击 `index.html` 打开**（`file://` 下会丢样式和图片），需要起一个本地服务器：

```bash
python3 -m http.server 8000
# 然后访问 http://localhost:8000/
```

## 部署

推送到 `main` 分支后自动部署到 GitHub Pages。

**自定义域名**：gzsyzx.l.cd（通过 CNAME 文件配置）

DNS 需添加 CNAME 记录指向 `oooq18.github.io`。

## 校训

研精覃思 · 循真至美
