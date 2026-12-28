# Keepsake

本地优先、纯前端、液态玻璃风格的照片图库 PWA，适配桌面与手机双端。

在线体验：https://lijiantao0.github.io/keepsake/

## 特点

- **本地优先**：照片、缩略图与整理信息全部保存在浏览器本地（OPFS / IndexedDB），无服务器、无账号、无上传。
- **桌面端只读引用**：通过 File System Access API 授权本机照片文件夹，不复制原图；**iPhone 端副本导入**，主屏独立运行。
- **整理能力**：相册、标签、收藏、搜索、重复照片对比与一键去重、整理模式、保留 30 天的回收站、整理信息导出 / 导入。
- **外观**：深浅模式、七套主题配色、液态模式、玻璃浓度、网格密度、界面动效，支持安装到桌面 / 主屏离线使用。

## 技术栈

Vite · React · TypeScript · Tailwind CSS · Zustand · React Router · Dexie（IndexedDB） · exifr · thumbhash · heic2any · vite-plugin-pwa

## 本地开发

```bash
npm install
npm run dev      # http://localhost:5273
npm run build
npm run test
```

## 部署

当前通过 GitHub Pages 的 `gh-pages` 分支发布 `dist/` 产物（子路径 `/keepsake/`）：

```bash
VITE_BASE=/keepsake/ npm run build
```

构建产物内置 `404.html` 回退页与 `.nojekyll`，支持直接访问任意路由。

## 作者

李建涛
