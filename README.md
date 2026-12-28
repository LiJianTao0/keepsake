<div align="center">

<img src="docs/icon-round.png" width="112" alt="Keepsake" />

# Keepsake

**把值得珍藏的照片留在手边。**

本地优先 · 纯前端 · 液态玻璃风格的照片图库 PWA

[![GitHub release](https://img.shields.io/github/v/release/LiJianTao0/keepsake?style=flat-square&label=release&color=6c8cff)](https://github.com/LiJianTao0/keepsake/releases/latest)
[![Online demo](https://img.shields.io/badge/demo-lijiantao0.github.io%2Fkeepsake-34a853?style=flat-square)](https://lijiantao0.github.io/keepsake/)
[![PWA](https://img.shields.io/badge/PWA-installable-5a67d8?style=flat-square)](#安装到桌面与主屏)
[![React 19](https://img.shields.io/badge/React-19-149eca?style=flat-square&logo=react&logoColor=white)](https://react.dev)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Vite 8](https://img.shields.io/badge/Vite-8-646cff?style=flat-square&logo=vite&logoColor=white)](https://vite.dev)

[在线体验](https://lijiantao0.github.io/keepsake/) · [下载 Windows 发行版](https://github.com/LiJianTao0/keepsake/releases/latest) · [快速上手](#一键打开windows-发行版) · [更新日志](#更新日志)

</div>

![Keepsake 图库时间线（内置示例图库）](public/screenshots/home-wide.png)

<p align="center"><sub>首次打开自带一组内置示例照片，导入或扫描你自己的照片后会自动清空替换</sub></p>

---

## 目录

- [这是什么](#这是什么)
- [为什么是 Keepsake](#为什么是-keepsake)
- [界面预览](#界面预览)
- [功能一览](#功能一览)
- [内置示例图库](#内置示例图库)
- [外观与设计](#外观与设计)
- [安装到桌面与主屏](#安装到桌面与主屏)
- [一键打开（Windows 发行版）](#一键打开windows-发行版)
- [技术栈与架构](#技术栈与架构)
- [本地开发](#本地开发)
- [构建、打包与部署](#构建打包与部署)
- [测试](#测试)
- [隐私与边界](#隐私与边界)
- [更新日志](#更新日志)
- [作者与致谢](#作者与致谢)

---

## 这是什么

**Keepsake** 在英文里指"值得珍藏的纪念物、信物"。这是一款**本地优先、纯前端、液态玻璃风格**的照片图库：它不接管、不上传你的照片，只把"浏览与整理自己的照片"变得轻巧、顺手、好看。

| 端 | 工作方式 | 数据存储 |
| --- | --- | --- |
| **电脑端**（Edge / Chrome） | 通过 File System Access API 以**只读**方式引用硬盘文件夹 | 目录句柄、索引、缩略图与预览缓存；原图始终留在硬盘 |
| **iPhone 端**（主屏 App） | 从系统相册手动多选，导入应用内副本 | 导入副本与缓存；系统相册原图不受影响 |

两端相互独立：**没有服务器、没有账号、没有上传，也没有云同步**。照片解码、指纹计算、缩略图与预览生成全部在本机浏览器里完成，安装为 PWA 后离线也能正常使用。

> Keepsake 是浏览与整理工具，**不是备份工具**。清除站点数据、卸载主屏 App 或更换访问地址都会得到一份全新的空白图库；重要照片请保留在硬盘或系统相册，并另行做好备份。

---

## 为什么是 Keepsake

| 原则 | 含义 |
| --- | --- |
| **照片留在原处** | 电脑端只读引用硬盘文件夹，任何删除、整理、清空操作都只作用于应用内索引与缓存，不会改动原图；iPhone 端只保存导入副本。 |
| **没有账号，就没有云端** | 没有登录、没有埋点、没有第三方字体或外部脚本；数据只属于当前设备与浏览器，断网也能用。 |
| **为照片让路的界面** | 玻璃、极光与液态光斑只做背景与层次，缩略图始终是主角；动效可一键关闭，并尊重系统的"减弱动态效果"与"降低透明度"。 |
| **克制的功能边界** | 不做云同步、AI 识图、图片编辑、视频与 Live Photo——让应用保持轻量、离线可用，也不去碰你的照片。 |

---

## 界面预览

| 桌面端 · 图库时间线 | 移动端 · 主屏 App 界面 |
| --- | --- |
| ![桌面端图库](public/screenshots/home-wide.png) | <img src="public/screenshots/home-narrow.png" width="270" alt="移动端图库" /> |

界面细节：

- **液态玻璃**：可安装为独立窗口应用，背景极光会随当前查看的照片染上主色。
- **七套主题**：黑曜石（默认）、极光、落日、深海、樱粉、森野、石墨，深浅模式各有一套独立配色。
- **响应式三端**：桌面端侧边栏 + 顶栏，移动端底部标签栏 + 手势；并内置"移动版界面预览"便于在电脑上验收手机布局。

---

## 功能一览

### 浏览与查看

| 能力 | 说明 |
| --- | --- |
| 时间线 | 按拍摄日期倒序分组，吸顶日期，ThumbHash 模糊占位淡入，不跳动；支持按年月快速跳转、手机端月份索引 |
| 查看器 | 双击 / 滚轮 / 捏合缩放（最高 6×），放大后平移，左右滑动切图，下滑关闭，共享元素转场，2.5 秒无操作自动隐藏工具条 |
| 幻灯片放映 | 在查看器中一键放映当前列表，间隔 3 / 5 / 8 秒可选，自动进入沉浸模式，手动操作即暂停 |
| 那年今日 | 图库顶部自动浮现往年"今天"拍摄的照片 |
| 时光机 | 按"多久没看过"加权，随机翻出一张久违的老照片；支持"再来一张 / 看大图 / 整理这张" |
| 逐张整理 | 整理模式：电脑 `J` 保留 / `K` 移入回收站，手机右滑保留 / 左滑移除，删除可原地撤销 |

### 整理与查找

| 能力 | 说明 |
| --- | --- |
| 相册 | 新建、重命名、删除；封面自动取相册里拍摄时间最新的一张，也可多选手动指定 |
| 标签 | 一次输入多个（逗号分隔），点选已有标签；支持重命名合并与删除 |
| 搜索与筛选 | 按关键词匹配文件名 / 相册 / 标签，叠加收藏、相册、标签与起止日期；条件写入地址栏，可刷新与分享 |
| 重复照片 | SHA-256 指纹找出字节级完全相同的照片；并排 / 滑动擦除 / 放大同步对比；逐组处理或"一键应用全部建议" |
| 收藏 | 查看器 `F`、多选栏批量收藏 / 取消收藏、电脑端右键菜单收藏 |
| 右键菜单 | 电脑端缩略图右键：查看大图、收藏、加入相册 / 打标签、复制文件名、移入回收站 |
| 回收站 | 保留 30 天，可还原到原位置；到期自动彻底清理（只清理应用内数据） |
| 整理成果备份 | 把收藏、标签、相册与浏览记录导出为 JSON；重新导入时按照片指纹自动匹配并合并 |

### 存储与外观

| 能力 | 说明 |
| --- | --- |
| 存储体检 | 应用占用与浏览器配额、原图 / 预览 / 缩略图 / 回收站 / 孤儿文件统计 |
| 维护工具 | 重建缩略图与占位、清理孤儿文件、重新生成缺失预览、申请持久化存储；任务条支持暂停 / 继续 / 取消 |
| 外观系统 | 深浅模式（跟随系统 / 浅色 / 深色）、七套主题、液态模式、三档玻璃浓度（清透 / 标准 / 磨砂）、网格密度（舒适 / 紧凑）、界面动效 |
| 键盘与手势 | `←/→` 切图、`F` 收藏、`I` 信息、`P` 放映、`J/K` 整理、`Delete` 移入回收站、`Esc` 退出、`Ctrl/Cmd+A` 全选、`/` 搜索、`?` 使用说明 |
| 安装体验 | PWA 安装、离线可用、应用快捷方式（收藏 / 相册 / 搜索 / 回收站）、安装截图、冷启动画面与路由骨架屏 |

---

## 内置示例图库

为了让首次打开不再是一张空页面，Keepsake 会在**图库为空且从未写入过示例**时，自动放入一组内置示例照片（位于 `public/sample/`，共 15 张，约 690 KB）：

- 覆盖 2023–2025 多个日期，其中包含 **12 月 28 日** 拍摄的照片，用于展示「那年今日」；
- 一个示例相册 **「示例 · 远行」**（6 张）；
- 3 张已收藏照片、19 个标签（日落 / 海边 / 城市 / 樱花 / 雪 / 冬天…）；
- 一组字节级完全相同的重复照片（`sunset-glow.jpg` 与 `sunset-glow-copy.jpg`），用于展示「重复照片」对比；
- 每张照片附带相机、镜头、光圈、快门、ISO、焦距等示例参数，方便查看信息面板。

**自动替换规则：**

1. 示例照片会生成与真实导入完全相同的缩略图、ThumbHash 占位与主色，并随 PWA 一起预缓存，离线也能看到；
2. 当你在电脑端「添加文件夹」扫描到真实照片，或从相册导入成功任意真实照片后，**全部示例照片与示例相册会自动清空并替换为你的照片**，同时给出提示；
3. 也可以点图库顶部横幅里的「清空示例」立即移除；示例只写入一次，之后不会再次出现；
4. 示例照片与示例相册**不参与**整理信息（JSON）导出；用户自己的相册、标签与收藏不受影响。

---

## 外观与设计

| 主题 | 中文名 | 主色气质 |
| --- | --- | --- |
| `obsidian` | 黑曜石（默认） | 深色玻璃与冷蓝主色，克制的高级感 |
| `aurora` | 极光 | 青绿与蓝紫流动感 |
| `sunset` | 落日 | 暖橙与玫红 |
| `ocean` | 深海 | 蓝青与深海渐变 |
| `sakura` | 樱粉 | 柔粉与淡紫 |
| `forest` | 森野 | 松绿与草木色 |
| `mono` | 石墨 | 黑白灰的纯粹中性 |

- 外观偏好写入 `localStorage` 的镜像（`luma.theme / glass / palette / liquid / motion`），由 `index.html` 的内联脚本在首屏渲染前应用，冷启动不闪屏；
- **液态模式**在玻璃表面叠加斜向高光与更强背景折射，并在背景中加入缓慢旋转、漂移的流动光斑（仅使用 `transform / opacity`，关闭动效后静止）；
- 不支持 `backdrop-filter` 或系统开启"降低透明度"时，玻璃自动降级为接近不透明的纯色底；
- 设计令牌集中在 `src/styles/tokens.css`，液态玻璃规则在 `src/styles/glass.css`，页面与组件样式在 `src/styles/index.css`。

---

## 安装到桌面与主屏

| 平台 | 步骤 |
| --- | --- |
| **电脑端**（Edge / Chrome） | 打开 [在线版](https://lijiantao0.github.io/keepsake/) 或本地预览，点击地址栏右侧的"安装"图标（或菜单 → 安装 Keepsake），从桌面 / 开始菜单以独立窗口运行 |
| **iPhone / iPad** | Safari 打开后点"分享 → 添加到主屏幕"，**从主屏幕图标打开**；Safari 标签页内只显示安装引导，因为标签页与主屏 App 的存储互不相通 |

> 目录引用、照片指纹计算（`crypto.subtle`）、OPFS 持久化与 PWA 安装都依赖**安全上下文**：`https://`、`http://localhost` 或 `http://127.0.0.1`。用局域网 `http://192.168.x.x` 直接访问无法正常工作。

---

## 一键打开（Windows 发行版）

在 [Releases](https://github.com/LiJianTao0/keepsake/releases/latest) 下载 `Keepsake-vX.Y.Z-win.zip`，解压后双击 **`打开 Keepsake.bat`**：

1. 脚本调用纯 PowerShell 写的本地静态服务器 `serve.ps1`（无需安装 Node.js、Python 或任何依赖，仅监听 `127.0.0.1`）；
2. 自动优先用 Edge / Chrome 打开 `http://127.0.0.1:4173/`（端口被占用时自动顺延到 4174–4192）；
3. 使用期间保持命令行窗口开启，关闭窗口或按 `Ctrl+C` 即停止服务；
4. 该目录中的 `index.html`、`assets/`、`icons/`、`sample/`、`sw.js`、`manifest.webmanifest` 也是完整可部署的站点，可直接上传到任意静态托管。

压缩包内容：

```text
Keepsake-vX.Y.Z/
├── 打开 Keepsake.bat     Windows 一键启动脚本
├── serve.ps1             纯 PowerShell 本地静态服务器
├── 使用说明.txt          图文步骤与常见问题
├── index.html / 404.html / .nojekyll
├── manifest.webmanifest / sw.js / workbox-*.js
├── assets/               脚本与样式
├── icons/                应用图标（含 maskable）
├── screenshots/          PWA 安装截图
└── sample/               内置示例照片
```

自行打包：

```bash
npm run build
npm run package:release   # 输出 release/Keepsake-vX.Y.Z-win.zip
```

---

## 技术栈与架构

| 层 | 选型 |
| --- | --- |
| 框架 | React 19 · TypeScript 5.9 · React Router 7 |
| 构建 | Vite 8（自定义 CSP 插件：内联脚本 SHA-256 + `worker-src blob:` + `wasm-unsafe-eval`） |
| 状态 | Zustand 5 |
| 存储 | Dexie 4（IndexedDB `luma`）+ OPFS 二进制存储（回退 IndexedDB `blobs`） |
| 媒体处理 | Web Worker 池（320px WebP 缩略图、ThumbHash 占位、主色提取、2048px 展示版）；exifr 读取 EXIF；heic2any 懒加载解码 HEIC |
| 列表 | @tanstack/react-virtual 虚拟时间线 |
| PWA | vite-plugin-pwa 2（Workbox 预缓存、`registerType: 'prompt'`、manifest 快捷方式与截图） |
| 测试 | Vitest · fake-indexeddb |
| 图标/样式 | lucide-react · Tailwind CSS 3.4（设计令牌 + 手写组件样式） |

### 数据与存储

```text
IndexedDB `luma`
├── photos   照片索引：指纹 hash、EXIF、尺寸、主色、ThumbHash 占位、收藏、标签、相册归属、回收站时间
├── albums   相册
├── dirs     电脑端目录句柄（File System Access API）
├── meta     偏好设置、示例图库标记、演示数据等
└── blobs    仅当 OPFS 不可用时的二进制降级存储

OPFS（优先）
├── thumbs/{hash}.{jpg|png|webp}    缩略图（内容寻址，可共享）
├── previews/{hash}.jpg             2048 展示版缓存（HEIC / 超大图按需生成）
└── originals/{id}.{ext}            iPhone 导入副本与示例原图
```

- **指纹**：`SHA-256(size(8B) + 首 64KB + 末 64KB)`（≤128KB 的文件取全量），用于去重、重复照片分组与整理信息关联；
- **单写者**：通过 Web Locks 保证同一浏览器只有一个写入标签页，其余标签页自动进入只读模式并拦截所有写操作；
- **回收站**：软删除 30 天，启动、回到前台、打开回收站时检查到期清理；
- **导入流程**：逐张解码 → 指纹去重 → 生成缩略图 / 占位 / 主色 → 先写二进制再写元数据，失败自动清理半截文件。

### 目录结构

```text
keepsake/
├── src/
│   ├── app/            App 路由（懒加载）、AppLayout（侧边栏 / 顶栏 / 启动页 / 安装门页）
│   ├── pages/          图库、相册、标签、文件夹、重复照片、回收站、搜索、设置、帮助
│   ├── components/     查看器、虚拟时间线、右键菜单、对比弹窗、多选栏、弹窗、骨架屏等
│   ├── store/useApp.ts Zustand 全局状态与全部业务动作
│   ├── db/db.ts        Dexie 表结构与偏好持久化
│   ├── lib/            指纹、Blob 存储、演示图库、元数据导入导出、筛选、主题、配色、GC 等
│   ├── media/          Media Worker 池、缩略图 Worker、EXIF、HEIC、查看器图源缓存
│   ├── source/         目录引用、扫描、导入、维护任务
│   └── styles/         设计令牌、玻璃与液态模式、页面样式
├── public/
│   ├── icons/          应用图标（192 / 512 / maskable）
│   ├── screenshots/    PWA 安装截图
│   └── sample/         内置示例照片（首次打开写入的示例图库）
├── packaging/          Windows 一键启动脚本与使用说明模板
├── scripts/            图标生成、发行版打包脚本
├── tests/              Vitest 单元测试
└── vite.config.ts      Vite + PWA + CSP + 404.html/.nojekyll 插件
```

---

## 本地开发

环境要求：Node.js 20+（建议 22 LTS）、npm。

```bash
npm install
npm run dev        # 开发服务 http://localhost:5273
npm run build      # 类型检查 + 生产构建（产物在 dist/）
npm run preview    # 本地预览生产构建
npm run test       # Vitest 单元测试
npm run icons      # 重新生成应用图标（scripts/gen-icons.mjs）
```

> 首次在全新浏览器打开 `http://localhost:5273` 时，图库会自动写入内置示例照片；想重新体验"首次打开"，可在 设置 → 存储体检 里点「清除全部应用数据」后刷新。

---

## 构建、打包与部署

### GitHub Pages（子路径部署）

`vite.config.ts` 支持 `VITE_BASE` 环境变量，默认 `/`：

```bash
VITE_BASE=/keepsake/ npm run build   # 为 https://<user>.github.io/keepsake/ 构建
```

构建会同步处理资源路径、路由 `basename`、PWA manifest（`start_url / scope / icons / shortcuts / screenshots`）、Service Worker 作用域，并自动生成 `404.html` 路由回退页与 `.nojekyll`。把 `dist/` 内容推送到 `gh-pages` 分支并在仓库设置中启用 Pages 即可。

当前线上地址：<https://lijiantao0.github.io/keepsake/>

### 其他静态托管

`dist/` 是纯静态文件，可直接部署到 Nginx、Vercel、Netlify、Cloudflare Pages 等任意静态托管。部署在域名根路径时使用默认构建，部署在子路径时设置 `VITE_BASE`。

### Windows 发行包

见 [一键打开（Windows 发行版）](#一键打开windows-发行版)，执行 `npm run package:release` 生成 `release/Keepsake-vX.Y.Z-win.zip`（含 bat、PowerShell 服务器、使用说明与 `dist` 全部文件）。

---

## 测试

```bash
npx tsc --noEmit   # 类型检查
npx vitest run     # 单元测试（核心逻辑 + 元数据导入导出 + 示例排除）
```

已覆盖：

- 指纹、筛选 / 排序 / 那年今日 / 重复分组、活跃照片、格式化等纯函数；
- 整理信息（`keepsake-metadata`）导出、解析、按指纹匹配导入，兼容旧版 `Luma` 备份，示例照片不参与导出；
- 端到端验收（无头 Edge + CDP）：桌面与移动版全部路由、查看器、幻灯片、右键菜单、重复照片对比与一键处理、相册 / 标签 / 搜索 / 回收站、设置与存储体检、示例图库写入与导入后自动替换、多标签页只读拦截、PWA Service Worker 与 CSP。

---

## 隐私与边界

- **不收集**：没有账号、登录、统计埋点、崩溃上报、第三方字体或外部脚本；应用运行时不发起任何外部请求，CSP 默认拒绝一切外部资源。
- **不上传**：照片解码、指纹、缩略图与预览全部在浏览器内完成。
- **不做**：云端同步、服务器端备份、AI 人脸 / 场景识别、图片编辑与滤镜、视频与 Live Photo、地图足迹。
- **不做备份**：本地数据属于当前浏览器与访问地址。清除站点数据、卸载主屏 App、更换域名或端口都会得到一份空白图库，且无法恢复；重要照片请留在硬盘或系统相册并另行备份。
- **只清理应用内数据**：移入回收站、彻底删除、清空回收站、移除文件夹，都只处理应用内的索引、缩略图、预览与导入副本，绝不触碰硬盘原图与系统相册。

---

## 更新日志

| 版本 | 主题 | 内容 |
| --- | --- | --- |
| **v1.5.1** | 补遗：关于页与图标细节 | 关于页新增关键数据条（15 张示例 / 7 套主题 / 0 字节上传 / 30 天回收站）、照片进入图库的五步流转、适合与不太适合的人群、七套主题配色一览（色带 + 英文名 + 风格说明）、示例图库与一键发行版两项能力说明、许可与起步信息，技术栈标签扩充到 14 项；自述文件顶部图标改为圆角版本 |
| **v1.5.0** | 初见：内置示例图库与发行版 | 首次打开自带一组示例照片（含示例相册、收藏、标签、那年今日与一组重复照片），导入或扫描真实照片后自动清空替换；重写关于页（项目介绍、功能矩阵、版本印记、项目信息）与自述文件；新增 Windows 一键本地预览发行包（bat + PowerShell 服务器 + 使用说明） |
| v1.4.1 | 打磨：九项细节修复 | 多标签页只读拦截补齐、`Ctrl / Cmd + A` 全选、相册封面不再被自动锁定、查看器删除撤销回到原位、收藏页选择自动清理、手机端重复照片入口、整理模式单一撤销入口、弹窗焦点稳定、相册重命名失败保留弹窗 |
| v1.4.0 | 顺手：放映、右键与密度 | 幻灯片放映与间隔设置、电脑端照片右键菜单、多选批量收藏 / 取消收藏、网格密度（舒适 / 紧凑）、重复照片一键应用全部建议、路由骨架屏、冷启动画面与玻璃层次收紧 |
| v1.3.0 | 更名：Keepsake | 全量更名为 Keepsake（界面、manifest、备份文件名），兼容旧版整理信息备份；本地数据键保持不变 |
| v1.2.0 | 可携带：备份与安装体验 | 整理信息导出 / 导入（JSON）、路由级懒加载、重复照片对比弹窗（并排 / 擦除 / 缩放同步）、PWA 快捷方式与安装截图 |
| v1.1.1 | 图标：iOS 风格应用图标 | 重绘并生成 192 / 512 / maskable / apple-touch-icon 全尺寸图标，BrandMark 与 favicon 同步换新 |
| v1.1.0 | 外观：液态模式与主题 | 液态模式、七套主题配色（深浅各一版）、去掉中文名只保留英文名，帮助页加入项目介绍与作者信息 |
| v1.0.0 | 定稿：V1 功能完成 | 时间线、查看器、相册、标签、搜索、重复照片、回收站、那年今日、时光机、存储体检与维护全部就绪 |

---

## 作者与致谢

- **作者**：李建涛（[@LiJianTao0](https://github.com/LiJianTao0)）
- **在线体验**：<https://lijiantao0.github.io/keepsake/>
- **源码仓库**：<https://github.com/LiJianTao0/keepsake>
- **致谢**：感谢以下开源项目 —— React、Vite、TypeScript、Zustand、Dexie、exifr、thumbhash、heic2any、lucide-react、vite-plugin-pwa、Workbox、@tanstack/react-virtual。

> 仓库暂未附带开源许可证，欢迎学习与参考；如需转载、分发修改版或用于商业用途，请先联系作者。

<div align="center"><sub>Keepsake · 把值得珍藏的照片留在手边</sub></div>
