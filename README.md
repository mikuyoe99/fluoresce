# Fluoresce

基于 **React + TypeScript + Tailwind CSS v4 + shadcn/ui + `@jellyfin/sdk`** 构建的现代化 Jellyfin Web 客户端与本地媒体工作台，搭配 **Express + WebTorrent** 轻量后端服务。

## 核心特性

### 1. 现代化观影与交互体验
- **首页与媒体库浏览**：Hero 精选推荐、继续观看、我的收藏、最近添加，支持按时间 / 评分 / 名称排序。
- **全局快捷命令面板 (`Ctrl + K`)**：实时搜索媒体库、快速跳转任意功能页。
- **二级分类导航与聚合浏览 (`/browse`)**：左侧边栏动态拉取 Jellyfin 分类标签与女优/演员列表，支持快速筛选与直达。
- **收藏与观看状态同步**：详情页一键收藏、标为已看、加入「稍后观看」队列。
- **随机抽签（「随机看」）**：顶栏骰子按钮随机抽取一部影片。

### 2. 沉浸式播放器 (`/play/:id` & `/bt-play/:infoHash`)
- **直连 / HLS 转码自适应**：支持直连播放与 `hls.js` 转码无缝回退及手动切换，自动回传 Jellyfin 播放进度与断点续播。
- **多音轨与字幕增强**：
  - 自动优先选择中文/默认字幕，支持下拉切换与本地 `.srt` / `.vtt` 外挂字幕加载。
  - 窗口（非全屏）模式下在**播放器下方独立字幕栏**展示当前台词，不遮挡画面；全屏时自动切回内嵌字幕。
  - 无字幕时主动提示并提供 SubHD 搜索与本地字幕挂载入口。
- **观影效率工具**：`Space` / `←` / `→` / `↑` / `↓` / `F` / `M` 快捷键、倍速切换（`0.75x–2x`）、剧集/队列自动连播、高光书签（`B` 键）、一键截图、画中画（PiP）。
- **2D 看板娘陪伴 (`/companion`)**：内置纯 2D 分层骨骼动画看板娘（眼神追踪、自动眨眼、随播放状态律动、2D 比基尼/水手服切换），支持切换 `live2d-widget` 或上传自定义立绘/GIF，支持位置/大小/透明度与自定义台词配置。

### 3. 媒体整理、刮削与内置下载
- **内置 BitTorrent 下载中心 (`/downloads`)**：基于 WebTorrent，支持多条磁力链接批量下载、任务持久化断点续传（`server/bt-tasks.json`），下载完成后自动触发 Jellyfin 扫库。
- **磁力边下边播 (`/bt-play/:infoHash`)**：通过 HTTP `Range` 流式传输，无需等待下载完成即可在线播放与拖拽进度条，支持多文件切换。
- **文件名清洗 & 归档入库**：自动去除广告前缀、保留标准番号/电影年份与 `-C`/`-4K` 标识，重命名移入媒体库目录并扫库。
- **刮削与批量打标签 (`/scraper` & `/library/:id`)**：支持扫描媒体库提取番号、本地智能识别分辨率/字幕标签、详情页快速编辑女优与标签、媒体库多选批量打标签、调用 `ffmpeg` 自动截帧设封面。
- **资源中心 (`/resources`)**：集成 MissAV（含周浏览榜入口与批量番号提取）、TorrentKitty、YTS 电影、BT4G、SubHD、Mikan 蜜柑计划、Nyaa 及自定义站点，支持 `window.open` 独立小窗打开。

### 4. 管理、统计与隐私保护
- **后台管理 (`/admin`)**：服务器状态概览、实时活动会话、一键全库扫描/重启服务器、用户列表、计划任务启停，以及 qBittorrent / Aria2 外部下载器联动。
- **片库数据看板 (`/stats`)**：总藏量、累计时长、已看比例、女优/演员作品榜 Top 10、热门标签 Top 10 与年份分布。
- **重复片源体检 (`/health`)**：自动识别同番号/同名重复副本，对比大小与分辨率并支持清理。
- **局域网遥控器 (`/remote`)**：通过 Jellyfin Session 控制接口在手机端遥控播放进度、音量与上下集。
- **隐私保护**：顶栏一键「隐私模糊模式」（`Ctrl + Shift + B`）与 4 位 PIN 码锁屏（`Ctrl + Shift + L`）。

---

## 技术栈

- **前端**：React 19, TypeScript, Vite 6, Tailwind CSS v4, shadcn/ui, `@tanstack/react-query`, `react-router-dom`, `hls.js`, `lucide-react`
- **后端**：Node.js, Express, `tsx`, `cheerio`, `undici`, `webtorrent`
- **Jellyfin SDK**：`@jellyfin/sdk`

---

## 快速开始

### 1. 环境要求
- Node.js `v20.12+`
- 本地或局域网运行的 Jellyfin Server（默认在 `.env` 配置为 `http://192.168.1.5:8096`）
- 可选：`ffmpeg`（用于「自动截帧设封面」功能，需加入系统 `PATH`）

### 2. 配置环境变量
编辑项目根目录 `.env`：

```env
VITE_JELLYFIN_URL=http://192.168.1.5:8096
```

### 3. 安装依赖并启动开发服务器

```bash
npm install
npm run dev
```

启动后访问：
- 前端界面：http://localhost:5173/
- 后端 API：http://localhost:3001/（Vite 已配置 `/api` 与 `/jf` 代理）

### 4. 构建生产版本

```bash
npm run build
```

---

## 无头浏览器刮削（Headless Scraping）

MissAV / TorrentKitty / SubHD 这类站点会返回 Cloudflare 人机验证，普通 HTTP 请求拿不到内容。
后端现在优先用**无头浏览器**（`puppeteer-core` + 系统已安装的 Chrome/Edge）抓取，失败才回退到 `undici`。

实现文件：`server/browser.ts`，入口封装为 `scrapeFetch()`（`server/index.ts`）。

### 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `SCRAPER_BROWSER` | `1` | `0` 关闭浏览器抓取，只用 HTTP |
| `CHROME_PATH` | 自动探测 | 指定 Chrome/Edge 路径 |
| `SCRAPER_PROXY` | 系统代理 | 例如 `http://127.0.0.1:7897`，会传给浏览器 `--proxy-server` |
| `SCRAPER_HEADLESS` | 有头 | `1` 强制无头（注意：Cloudflare 会识别无头特征，MissAV/SubHD 会失败） |
| `SCRAPER_CF_MANUAL` | `0` | `1` 启用「手动过验证」：延长等待到 180 秒让你点完验证 |
| `SCRAPER_USER_DATA_DIR` | `%TEMP%\fluoresce-headless-profile` | 浏览器 profile，`cf_clearance` cookie 会存在这里 |

> **为什么默认是有头而不是无头**：实测 Cloudflare 只放行真正可见的浏览器窗口，
> 且必须去掉 puppeteer 默认的 `--enable-automation`（否则 `navigator.webdriver`
> 暴露，一直卡在验证页）。MissAV 对部分出口 IP 会下发**需要点击**的交互式验证，
> 因此等待上限设为 180 秒：窗口里出现验证时手动点一下即可。
> 验证通过后 `cf_clearance` 存在 profile 里，后续请求通常几秒内返回。
>
> 刮削时会出现一个 Chrome 窗口（单例复用，闲置 5 分钟自动关闭）。

> 浏览器实例惰性启动、最多 2 个并发页、闲置 5 分钟自动关闭；服务退出时也会清理。

### 手动过一次验证（被 CF 拦时）

```bash
# 1. 以「窗口可见 + 等待手动验证」模式启动
set SCRAPER_CF_MANUAL=1
npm run dev:server

# 2. 触发预热，浏览器会弹出页面，手动点完人机验证
curl -X POST http://localhost:3001/api/scraper/warmup -H "Content-Type: application/json" -d "{\"url\":\"https://missav.ai/\"}"

# 3. 验证通过后 cookie 已写入 profile，可切回无头模式
```

### 扫描后自动刮削

后端常驻监听 Jellyfin 的「扫描媒体库」任务（轮询 `/ScheduledTasks`，20s 一次），
检测到任务从 Running 变 Idle 后，自动把「名字还是文件名 / 没有简介」的条目刮一遍：
浏览器抓 missav → 写 NFO/封面 → 写入 Jellyfin → 上传封面。

- 页面开关：刮削页 → 媒体库模式 → **「扫描后自动刮削：开/关」**
- 接口：`POST /api/scrape/auto/watch`（开关，`{ enabled, serverUrl, accessToken, limit? }`）
- 立即执行一轮：`POST /api/scrape/auto`（`{ serverUrl, accessToken, limit? }`）
- 进度查询：`GET /api/scrape/auto/status`
- 开关状态持久化在 `.cache/auto-scrape.json`，服务重启后自动恢复

### 相关接口

- `GET /api/scraper/status` — 浏览器状态、Chrome 路径、代理、最近错误
- `POST /api/scraper/warmup` — 打开页面等待验证通过（配合手动模式）
- `POST /api/scrape`、`GET /api/torrents` — 返回体新增 `via: "browser" | "http"`，便于前端判断走了哪条通道
- `POST /api/scrape/apply` — **一条龙**：浏览器刮削 → 写 NFO/封面 → 写入 Jellyfin 元数据 → 上传封面
  ```json
  { "query": "DLDSS-598", "itemId": "<jellyfin item id>", "serverUrl": "http://192.168.1.5:8096", "accessToken": "<token>" }
  ```
- `POST /api/jellyfin/apply-metadata` — 用前端已抓到的元数据写库，同时会落本地 NFO/封面并上传封面

> 刮削页面的「一键刮削并入库」按钮就是调用 `/api/scrape/apply`；
> 「写入 Jellyfin」按钮调用 `apply-metadata`，两者都会更新封面。

### 实测（2026-12）

| 站点 | 结果 |
| --- | --- |
| MissAV 详情页 | ✅ 验证后 8s 返回，标题/原名/简介/封面/女优/类型全部解析成功 |
| TorrentKitty | ✅ `via=browser`，返回磁力列表 |
| SubHD | ✅ 200 |
| nowsecure.nl（CF 挑战测试站） | ✅ 3s 通过 |
| 无头模式 / 离屏窗口 | ❌ 停在「请稍候…」，CF 验证脚本不执行 |

> 解析逻辑在 `server/missav-parse.ts`：按 `div.text-secondary` 字段块取值，
> 避免把侧边栏的「女优排行」「类型」导航链接当成元数据。

### 命令行单独刮削

不启动后端也能抓：

```bash
set SCRAPER_PROXY=http://127.0.0.1:7897
npx tsx scripts/scrape-browser.ts DLDSS-487
```

输出单行 JSON，并把页面快照存到 `.cache/last-missav.html` 方便排查解析问题。

---

## 目录结构

```text
fluoresce/
├── public/                 # 静态资源
├── server/
│   ├── index.ts            # Express 后端（代理、元数据写入、BT 下载/流媒体、文件清洗）
│   └── browser.ts          # 无头浏览器抓取层（puppeteer-core + 系统 Chrome）
├── src/
│   ├── components/         # UI 组件、AppShell、CommandPalette、AnimeCompanion 等
│   ├── contexts/           # AuthContext、PreferencesContext
│   ├── lib/                # Jellyfin SDK 封装与工具函数
│   └── pages/              # 首页、媒体库、详情、播放器、资源中心、下载中心、看板、后台等页面
├── .env                    # Jellyfin 地址配置
└── vite.config.ts          # Vite 与开发代理配置
```
