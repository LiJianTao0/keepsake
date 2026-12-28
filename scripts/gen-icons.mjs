// 生成 Keepsake 应用图标（iOS 风格：渐变底 + 扇形照片卡片叠层 + 星芒）—— 纯 Node，无外部依赖
// 用法：node scripts/gen-icons.mjs
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(__dirname, '../public/icons');
fs.mkdirSync(outDir, { recursive: true });

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
// e0 > e1 时同样成立（反向渐变）
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

/** 多段线性渐变色带：[[t, [r,g,b]], ...]，t 递增 */
function stops(list, t) {
  if (t <= list[0][0]) return list[0][1];
  const last = list[list.length - 1];
  if (t >= last[0]) return last[1];
  for (let i = 1; i < list.length; i++) {
    if (t <= list[i][0]) {
      const [t0, c0] = list[i - 1];
      const [t1, c1] = list[i];
      return mix3(c0, c1, (t - t0) / (t1 - t0));
    }
  }
  return last[1];
}

// ---------------- SDF ----------------
function sdRoundRect(x, y, hw, hh, r) {
  const qx = Math.abs(x) - (hw - r);
  const qy = Math.abs(y) - (hh - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** 屏幕像素 → 元素局部坐标（元素绕中心顺时针旋转 ang 弧度） */
function rotLocal(x, y, cx, cy, ang) {
  const dx = x - cx;
  const dy = y - cy;
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  return [c * dx + s * dy, -s * dx + c * dy];
}

/** 任意简单多边形 SDF（iq 版本） */
function sdPolygon(px, py, v) {
  const n = v.length;
  let d = (px - v[0][0]) ** 2 + (py - v[0][1]) ** 2;
  let s = 1;
  for (let i = 0, j = n - 1; i < n; j = i, i++) {
    const ex = v[j][0] - v[i][0];
    const ey = v[j][1] - v[i][1];
    const wx = px - v[i][0];
    const wy = py - v[i][1];
    const t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey));
    const bx = wx - ex * t;
    const by = wy - ey * t;
    d = Math.min(d, bx * bx + by * by);
    const c1 = py >= v[i][1];
    const c2 = py < v[j][1];
    const c3 = ex * wy > ey * wx;
    if ((c1 && c2 && c3) || (!c1 && !c2 && !c3)) s = -s;
  }
  return s * Math.sqrt(d);
}

/** 四角星（星芒）近似有符号距离：|x|^0.5 + |y|^0.5 = r^0.5 */
function sdSparkle(x, y, r) {
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const k = Math.sqrt(r);
  const g = (Math.sqrt(ax) + Math.sqrt(ay)) / k;
  const gx = 0.5 / (Math.sqrt(Math.max(ax, 1e-3)) * k);
  const gy = 0.5 / (Math.sqrt(Math.max(ay, 1e-3)) * k);
  const gm = Math.hypot(gx, gy);
  return (g - 1) / Math.max(gm, 1e-4);
}

// ---------------- 几何（512 设计网格） ----------------
const CARD_L = { cx: 198, cy: 256, hw: 104, hh: 120, r: 30, ang: (-15 * Math.PI) / 180 };
const CARD_R = { cx: 314, cy: 256, hw: 104, hh: 120, r: 30, ang: (15 * Math.PI) / 180 };
const CARD_F = { cx: 256, cy: 260, hw: 118, hh: 148, r: 35 };
const FRAME = 13; // 前卡白框厚度
const PHOTO_HW = CARD_F.hw - FRAME; // 105
const PHOTO_HH = CARD_F.hh - FRAME; // 135
const PHOTO_R = 24;

const BACK_RIDGE = [
  [-118, 26],
  [-60, -20],
  [-20, 12],
  [24, -36],
  [70, 2],
  [118, -24],
  [118, 150],
  [-118, 150],
];
const FRONT_RIDGE = [
  [-118, 60],
  [-64, 18],
  [-12, 52],
  [40, 6],
  [118, 46],
  [118, 150],
  [-118, 150],
];

// ---------------- 背景 ----------------
function background(x, y) {
  // 对角渐变：左上亮蓝 → 中段靛紫 → 右下紫罗兰
  const t = clamp((x * 0.26 + y * 0.74) / 512);
  let col = stops(
    [
      [0, hex('#3D9FFF')],
      [0.32, hex('#4666FF')],
      [0.64, hex('#6E3CF8')],
      [0.86, hex('#8B2AE9')],
      [1, hex('#A02CE0')],
    ],
    t,
  );

  // 左上主光源（天光）
  let d = Math.hypot(x - 60, y - 26);
  col = mix3(col, [150, 224, 255], Math.exp(-((d / 165) ** 2)) * 0.55);

  // 左下暖色日出光
  d = Math.hypot(x - 10, y - 486);
  col = mix3(col, [255, 144, 92], Math.exp(-((d / 150) ** 2)) * 0.55);

  // 右下深紫压暗，制造体积感
  d = Math.hypot(x - 530, y - 540);
  col = mix3(col, [46, 8, 146], Math.exp(-((d / 250) ** 2)) * 0.5);

  // 右上柔光晕（衬托星芒）
  d = Math.hypot(x - 420, y - 94);
  col = mix3(col, [200, 224, 255], Math.exp(-((d / 116) ** 2)) * 0.22);

  // 背景景深光斑
  const blob = (cx, cy, r, edge) => smoothstep(r + edge, r - edge, Math.hypot(x - cx, y - cy));
  col = mix3(col, [190, 226, 255], blob(430, 400, 104, 44) * 0.06);
  col = mix3(col, [150, 235, 255], blob(58, 350, 72, 36) * 0.06);

  // 轻微暗角
  const v = smoothstep(0.62, 1.06, Math.hypot((x - 256) / 256, (y - 256) / 256));
  col = col.map((c) => c * (1 - v * 0.14));
  return col;
}

// ---------------- 卡片绘制 ----------------
/** 高斯近似的卡片投影 */
function shadowAt(x, y, card, ox, oy, sigma, strength) {
  const [lx, ly] = rotLocal(x - ox, y - oy, card.cx, card.cy, card.ang || 0);
  const d = sdRoundRect(lx, ly, card.hw, card.hh, card.r);
  return strength / (1 + Math.exp(clamp((d / sigma) * 1.8, -30, 30)));
}

/** 卡片边缘内侧高光带 + 斜向柔光 */
function rimAndGloss(col, lx, ly, hh, d, px) {
  const band = smoothstep(-9, -2.5, d) * clamp(0.5 - d / px);
  const w = clamp(0.52 + (-lx * 0.6 - ly * 0.8) / (hh * 1.55));
  col = mix3(col, [255, 255, 255], band * w * 0.42);
  const gl = smoothstep(-0.05, -0.95, (lx * 0.22 + ly * 0.85) / hh) * 0.1;
  col = mix3(col, [255, 255, 255], gl);
  return col;
}

function warmCard(lx, ly, hh) {
  const t = clamp((ly + hh) / (2 * hh));
  let col = stops(
    [
      [0, hex('#FFD173')],
      [0.45, hex('#FF8F5E')],
      [1, hex('#FF587C')],
    ],
    t,
  );
  // 左上柔光
  const g = Math.exp(-(((lx + 34) ** 2 + (ly + 72) ** 2) / 5600)) * 0.24;
  col = mix3(col, [255, 246, 218], g);
  // 右下压暗
  const sh = smoothstep(-40, 150, lx * 0.6 + ly * 0.8) * 0.13;
  col = mix3(col, [196, 60, 112], sh);
  return col;
}

function mintCard(lx, ly, hh) {
  const t = clamp((ly + hh) / (2 * hh));
  let col = stops(
    [
      [0, hex('#82F4D4')],
      [0.5, hex('#3ED8EE')],
      [1, hex('#3C90FF')],
    ],
    t,
  );
  const g = Math.exp(-(((lx + 34) ** 2 + (ly + 72) ** 2) / 5600)) * 0.22;
  col = mix3(col, [236, 255, 250], g);
  const sh = smoothstep(-40, 150, lx * 0.6 + ly * 0.8) * 0.14;
  col = mix3(col, [34, 110, 224], sh);
  return col;
}

function photoColor(lx, ly, px) {
  const t = clamp((ly + PHOTO_HH) / (2 * PHOTO_HH));
  // 天空：天蓝 → 浅青 → 地平线暖色
  let col = stops(
    [
      [0, hex('#2D95FF')],
      [0.3, hex('#58BEFF')],
      [0.5, hex('#A2E0FF')],
      [0.575, hex('#F2F0DC')],
      [0.64, hex('#FFD9A8')],
      [0.72, hex('#FFBB94')],
    ],
    t,
  );

  // 太阳：外发光 + 本体
  const sx = 40;
  const sy = -54;
  const sd = Math.hypot(lx - sx, ly - sy);
  col = mix3(col, [255, 240, 196], Math.exp(-((sd / 64) ** 2)) * 0.58);
  const sunCov = clamp(0.5 - (sd - 26) / px);
  if (sunCov > 0) {
    const sc = mix3([255, 222, 146], [255, 255, 252], clamp(1 - sd / 26));
    col = mix3(col, sc, sunCov);
  }

  // 远山（雾蓝紫）
  const dBack = sdPolygon(lx, ly, BACK_RIDGE);
  const covBack = clamp(0.5 - dBack / px);
  if (covBack > 0) {
    const mb = stops(
      [
        [0, [146, 168, 255]],
        [0.65, [110, 122, 250]],
        [1, [86, 96, 232]],
      ],
      t,
    );
    let c = mb;
    // 迎光面（左侧）微亮
    const light = smoothstep(-60, 60, -lx) * 0.12;
    c = mix3(c, [214, 224, 255], light);
    col = mix3(col, c, covBack);
  }

  // 近山（深靛蓝）
  const dFront = sdPolygon(lx, ly, FRONT_RIDGE);
  const covFront = clamp(0.5 - dFront / px);
  if (covFront > 0) {
    let c = stops(
      [
        [0.3, [86, 72, 226]],
        [0.7, [58, 46, 192]],
        [1, [40, 30, 144]],
      ],
      t,
    );
    const light = smoothstep(-50, 70, -lx) * 0.14;
    c = mix3(c, [156, 150, 255], light);
    col = mix3(col, c, covFront);
  }

  // 照片表面斜向柔光（玻璃相纸质感）
  const gl = smoothstep(-0.05, -1.0, (lx * 0.22 + ly * 0.86) / PHOTO_HH) * 0.14;
  col = mix3(col, [255, 255, 255], gl);
  return col;
}

function frontCard(lx, ly, px, dF) {
  const hh = CARD_F.hh;
  const t = clamp((ly + hh) / (2 * hh));
  // 白色相纸框：上亮下微冷
  let col = stops(
    [
      [0, [255, 255, 255]],
      [0.55, [250, 251, 255]],
      [1, [228, 234, 255]],
    ],
    t,
  );

  // 相片区域
  const dP = sdRoundRect(lx, ly, PHOTO_HW, PHOTO_HH, PHOTO_R);
  const covP = clamp(0.5 - dP / px);
  if (covP > 0) {
    const pc = photoColor(lx, ly, px);
    col = mix3(col, pc, covP);
    // 相片贴近白框的内阴影，让相片稍微“嵌入”
    const inner = smoothstep(-10, -1.5, dP) * 0.09;
    col = mix3(col, [38, 56, 150], inner * covP);
  }

  // 白框边缘的高光带与斜向柔光（只在白框区，不盖过相片）
  const band = smoothstep(-8, -2.5, dF) * (1 - covP);
  const w = clamp(0.55 + (-lx * 0.6 - ly * 0.8) / (hh * 1.6));
  col = mix3(col, [255, 255, 255], band * w * 0.6);

  return col;
}

function drawSparkle(col, x, y, cx, cy, r, px, strength = 1) {
  const dx = x - cx;
  const dy = y - cy;
  const dist = Math.hypot(dx, dy);
  // 柔光晕
  col = mix3(col, [255, 255, 255], Math.exp(-((dist / (r * 1.7)) ** 2)) * 0.38 * strength);
  // 星体
  const sd = sdSparkle(dx, dy, r);
  const cov = clamp(0.5 - sd / px) * strength;
  if (cov > 0) col = mix3(col, [255, 255, 255], cov);
  return col;
}

// ---------------- 单像素着色 ----------------
// px：一个设备像素对应的设计单位；fg：前景组缩放（maskable 用 <1，背景不缩）
function shade(x, y, px, fg) {
  let col = background(x, y);

  const gx = 256 + (x - 256) / fg;
  const gy = 256 + (y - 256) / fg;
  const pxf = px / fg;

  // ---- 左后卡（暖 Sunset）----
  let a = shadowAt(gx, gy, CARD_L, 0, 16, 19, 0.36);
  col = mix3(col, [30, 14, 96], a);
  {
    const [lx, ly] = rotLocal(gx, gy, CARD_L.cx, CARD_L.cy, CARD_L.ang);
    const d = sdRoundRect(lx, ly, CARD_L.hw, CARD_L.hh, CARD_L.r);
    const cov = clamp(0.5 - d / pxf);
    if (cov > 0) {
      let c = warmCard(lx, ly, CARD_L.hh);
      c = rimAndGloss(c, lx, ly, CARD_L.hh, d, pxf);
      col = mix3(col, c, cov);
    }
  }

  // ---- 右后卡（薄荷青）----
  a = shadowAt(gx, gy, CARD_R, 0, 16, 19, 0.36);
  col = mix3(col, [30, 14, 96], a);
  {
    const [lx, ly] = rotLocal(gx, gy, CARD_R.cx, CARD_R.cy, CARD_R.ang);
    const d = sdRoundRect(lx, ly, CARD_R.hw, CARD_R.hh, CARD_R.r);
    const cov = clamp(0.5 - d / pxf);
    if (cov > 0) {
      let c = mintCard(lx, ly, CARD_R.hh);
      c = rimAndGloss(c, lx, ly, CARD_R.hh, d, pxf);
      col = mix3(col, c, cov);
    }
  }

  // ---- 前卡（白框相片）----
  a = shadowAt(gx, gy, CARD_F, 0, 24, 26, 0.34);
  col = mix3(col, [24, 10, 84], a);
  a = shadowAt(gx, gy, CARD_F, 0, 10, 9, 0.32);
  col = mix3(col, [24, 10, 84], a);
  {
    const lx = gx - CARD_F.cx;
    const ly = gy - CARD_F.cy;
    const d = sdRoundRect(lx, ly, CARD_F.hw, CARD_F.hh, CARD_F.r);
    const cov = clamp(0.5 - d / pxf);
    if (cov > 0) {
      const c = frontCard(lx, ly, pxf, d);
      col = mix3(col, c, cov);
    }
  }

  // ---- 星芒 ----
  col = drawSparkle(col, gx, gy, 424, 100, 27, pxf, 1);
  col = drawSparkle(col, gx, gy, 396, 74, 11, pxf, 0.92);

  return col;
}

function render(size, fgScale, ss = 2) {
  const buf = Buffer.alloc(size * size * 4);
  const px = 512 / size; // 每个设备像素的设计单位
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = ((x + (sx + 0.5) / ss) / size) * 512;
          const v = ((y + (sy + 0.5) / ss) / size) * 512;
          const c = shade(u, v, px / ss, fgScale);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const n = ss * ss;
      const i = (y * size + x) * 4;
      buf[i] = clamp(Math.round(r / n), 0, 255);
      buf[i + 1] = clamp(Math.round(g / n), 0, 255);
      buf[i + 2] = clamp(Math.round(b / n), 0, 255);
      buf[i + 3] = 255;
    }
  }
  return buf;
}

// ---------------- PNG 编码 ----------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function encodePNG(width, height, rgba, withAlpha = false) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = withAlpha ? 6 : 2; // 图标全部不透明，写 RGB（无 alpha 通道），iOS 主屏图标要求无透明
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const bpp = withAlpha ? 4 : 3;
  const stride = width * bpp;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const row = y * (stride + 1);
    raw[row] = 0;
    if (withAlpha) {
      rgba.copy(raw, row + 1, y * width * 4, (y + 1) * width * 4);
    } else {
      for (let x = 0; x < width; x++) {
        const si = (y * width + x) * 4;
        const di = row + 1 + x * 3;
        raw[di] = rgba[si];
        raw[di + 1] = rgba[si + 1];
        raw[di + 2] = rgba[si + 2];
      }
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function writePNG(file, size, fgScale, ss = 2) {
  const png = encodePNG(size, size, render(size, fgScale, ss));
  fs.writeFileSync(file, png);
  console.log('wrote', path.relative(path.resolve(__dirname, '..'), file), `${(png.length / 1024).toFixed(1)}KB`);
}

// App / PWA 图标（全幅方形，圆角由系统遮罩施加）
writePNG(path.join(outDir, 'icon-512.png'), 512, 1.0, 2);
writePNG(path.join(outDir, 'icon-192.png'), 192, 1.0, 3);
// maskable：前景缩到安全区，背景保持满幅
writePNG(path.join(outDir, 'icon-512-maskable.png'), 512, 0.82, 2);
writePNG(path.join(outDir, 'icon-192-maskable.png'), 192, 0.82, 3);
// iOS 主屏图标（180×180，不透明、无圆角）
writePNG(path.resolve(__dirname, '../public/apple-touch-icon.png'), 180, 1.0, 3);
