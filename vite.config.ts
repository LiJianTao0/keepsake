import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

/** 部署子路径（如 GitHub Pages 项目站 /keepsake/）；默认根路径 */
const base = (() => {
  const b = process.env.VITE_BASE || '/';
  return b.endsWith('/') ? b : `${b}/`;
})();

/** 构建后补 SPA 回退页与 .nojekyll，供 GitHub Pages 直接托管 dist */
function pagesFallbackPlugin(): Plugin {
  return {
    name: 'keepsake-pages-fallback',
    apply: 'build',
    closeBundle() {
      const outDir = path.resolve(__dirname, 'dist');
      const indexFile = path.join(outDir, 'index.html');
      if (!fs.existsSync(indexFile)) return;
      fs.copyFileSync(indexFile, path.join(outDir, '404.html'));
      fs.writeFileSync(path.join(outDir, '.nojekyll'), '');
    },
  };
}

/** 仅在生产构建注入 CSP（开发期 Vite HMR 需要内联与 ws 连接，不启用） */
function cspPlugin(): Plugin {
  return {
    name: 'luma-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const m = html.match(/<script>([\s\S]*?)<\/script>/);
        const bootHash = m
          ? `'sha256-${crypto.createHash('sha256').update(m[1], 'utf8').digest('base64')}'`
          : '';
        const csp = [
          "default-src 'self'",
          `script-src 'self' 'wasm-unsafe-eval' ${bootHash}`.trim(),
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' blob: data:",
          "media-src 'self' blob:",
          "worker-src 'self' blob:",
          "connect-src 'self'",
          "font-src 'self'",
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join('; ');
        return html.replace('</head>', `    <meta http-equiv="Content-Security-Policy" content="${csp}">\n  </head>`);
      },
    },
  };
}

export default defineConfig({
  base,
  plugins: [
    react(),
    cspPlugin(),
    pagesFallbackPlugin(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Keepsake',
        short_name: 'Keepsake',
        description: '本地优先、纯前端、液态玻璃风格的照片图库',
        lang: 'zh-CN',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait-primary',
        theme_color: '#111114',
        background_color: '#111114',
        categories: ['photo', 'productivity'],
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${base}icons/icon-192-maskable.png`, sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: `${base}icons/icon-512-maskable.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          {
            name: '收藏',
            short_name: '收藏',
            description: '打开收藏的照片',
            url: `${base}favorites`,
            icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' }],
          },
          {
            name: '相册',
            short_name: '相册',
            description: '浏览相册',
            url: `${base}albums`,
            icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' }],
          },
          {
            name: '搜索',
            short_name: '搜索',
            description: '按关键词、日期与收藏筛选照片',
            url: `${base}search`,
            icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' }],
          },
          {
            name: '回收站',
            short_name: '回收站',
            description: '查看 30 天内可还原的照片',
            url: `${base}trash`,
            icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png' }],
          },
        ],
        screenshots: [
          {
            src: `${base}screenshots/home-wide.png`,
            sizes: '1440x900',
            type: 'image/png',
            form_factor: 'wide',
            label: '图库时间线',
          },
          {
            src: `${base}screenshots/home-narrow.png`,
            sizes: '390x844',
            type: 'image/png',
            form_factor: 'narrow',
            label: '移动版图库',
          },
        ],
      },
      workbox: {
        // 示例照片（sample/*.jpg）一并预缓存，保证离线首次打开也有示例图库
        globPatterns: ['**/*.{js,css,html,svg,png,jpg,ico,woff2}'],
        globIgnores: ['screenshots/**'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      devOptions: { enabled: false },
    }),
  ],
  server: { port: 5273, strictPort: true, host: 'localhost' },
  preview: { port: 5273, strictPort: true, host: 'localhost' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1600,
  },
  worker: { format: 'es' },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
} as any);
