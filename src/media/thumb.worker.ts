/// <reference lib="webworker" />
import { rgbaToThumbHash } from 'thumbhash';
import type { MediaRequest, MediaResponse } from './protocol';

const ctx = self as unknown as DedicatedWorkerGlobalScope;

function toBase64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + chunk)) as any);
  }
  return btoa(s);
}

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  let s = 0;
  if (d !== 0) {
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
    else if (max === g) h = ((b - r) / d + 2) / 6;
    else h = ((r - g) / d + 4) / 6;
  }
  return [h, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  if (s === 0) return [l * 255, l * 255, l * 255];
  const hue2rgb = (p: number, q: number, t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return [hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255];
}

function toHex(rgb: [number, number, number]): string {
  return (
    '#' +
    rgb
      .map((v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0'))
      .join('')
  );
}

/** 从缩略图的像素中提取 2–3 个主色，并调整到适合做环境光的明度/饱和度 */
function paletteFromRgba(rgba: Uint8ClampedArray, w: number, h: number): [string, string, string] {
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 4000)));
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let y = 0; y < h; y += step) {
    for (let x = 0; x < w; x += step) {
      const i = (y * w + x) * 4;
      if (rgba[i + 3] < 128) continue;
      const r = rgba[i];
      const g = rgba[i + 1];
      const b = rgba[i + 2];
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      const e = buckets.get(key);
      if (e) {
        e.n++;
        e.r += r;
        e.g += g;
        e.b += b;
      } else {
        buckets.set(key, { n: 1, r, g, b });
      }
    }
  }
  const sorted = [...buckets.values()]
    .map((e) => ({ n: e.n, r: e.r / e.n, g: e.g / e.n, b: e.b / e.n }))
    .sort((a, b) => b.n - a.n);

  const picked: { r: number; g: number; b: number }[] = [];
  for (const c of sorted) {
    if (picked.length >= 3) break;
    const far = picked.every((p) => Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b) > 46);
    if (far) picked.push(c);
  }
  if (!picked.length) picked.push({ r: 150, g: 156, b: 176 });

  const tune = (c: { r: number; g: number; b: number }, idx: number): string => {
    let [hh, ss, ll] = rgbToHsl(c.r, c.g, c.b);
    // 太灰的颜色给一点点倾向性，避免环境光完全失去氛围
    if (ss < 0.1) {
      ss = 0.14;
      hh = (0.6 + idx * 0.08) % 1;
    }
    ss = clamp(ss * 1.08, 0.2, 0.72);
    ll = clamp(ll, 0.4, 0.68);
    return toHex(hslToRgb(hh, ss, ll));
  };

  const colors = picked.map((c, i) => tune(c, i));
  while (colors.length < 3) {
    // 不足三个主色时，用已有主色做明度/色相偏移补齐
    const [hh, ss, ll] = rgbToHsl(picked[0].r, picked[0].g, picked[0].b);
    const shift = colors.length === 1 ? 0.07 : -0.08;
    const nl = colors.length === 1 ? clamp(ll + 0.08, 0.45, 0.72) : clamp(ll - 0.06, 0.36, 0.6);
    colors.push(toHex(hslToRgb((hh + shift + 1) % 1, clamp(ss, 0.22, 0.6), nl)));
  }
  return [colors[0], colors[1], colors[2]];
}

async function makeThumb(blob: Blob) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as any);
  try {
    const width = bmp.width;
    const height = bmp.height;
    if (!width || !height) throw new Error('图片尺寸无效');
    const max = 320;
    const scale = Math.min(1, max / Math.max(width, height));
    const tw = Math.max(1, Math.round(width * scale));
    const th = Math.max(1, Math.round(height * scale));
    const canvas = new OffscreenCanvas(tw, th);
    const c2d = canvas.getContext('2d');
    if (!c2d) throw new Error('无法创建绘图上下文');
    c2d.imageSmoothingEnabled = true;
    c2d.imageSmoothingQuality = 'high';
    c2d.drawImage(bmp, 0, 0, tw, th);

    let thumb = await canvas.convertToBlob({ type: 'image/webp', quality: 0.75 });
    if (thumb.type !== 'image/webp') {
      thumb = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.78 });
    }
    const mime = thumb.type || 'image/webp';

    // ThumbHash：最长边不超过 100
    const hr = Math.min(1, 100 / Math.max(width, height));
    const hw = Math.max(1, Math.round(width * hr));
    const hh = Math.max(1, Math.round(height * hr));
    const hc = new OffscreenCanvas(hw, hh);
    const hctx = hc.getContext('2d');
    if (!hctx) throw new Error('无法创建占位上下文');
    hctx.drawImage(bmp, 0, 0, hw, hh);
    const img = hctx.getImageData(0, 0, hw, hh);
    const hashBytes = rgbaToThumbHash(hw, hh, img.data);
    const placeholder = toBase64(hashBytes);
    const palette = paletteFromRgba(img.data, hw, hh);

    return { thumb, mime, width, height, placeholder, palette };
  } finally {
    if (typeof (bmp as any).close === 'function') (bmp as any).close();
  }
}

async function makePreview(blob: Blob, max: number) {
  const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' } as any);
  try {
    const width = bmp.width;
    const height = bmp.height;
    const scale = Math.min(1, max / Math.max(width, height));
    const tw = Math.max(1, Math.round(width * scale));
    const th = Math.max(1, Math.round(height * scale));
    const canvas = new OffscreenCanvas(tw, th);
    const c2d = canvas.getContext('2d');
    if (!c2d) throw new Error('无法创建绘图上下文');
    c2d.imageSmoothingEnabled = true;
    c2d.imageSmoothingQuality = 'high';
    c2d.drawImage(bmp, 0, 0, tw, th);
    const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.86 });
    return { blob: out, width, height };
  } finally {
    if (typeof (bmp as any).close === 'function') (bmp as any).close();
  }
}

ctx.onmessage = async (ev: MessageEvent<MediaRequest>) => {
  const req = ev.data;
  const post = (msg: MediaResponse) => ctx.postMessage(msg);
  try {
    if (req.kind === 'thumb') {
      const r = await makeThumb(req.blob);
      post({ id: req.id, ok: true, kind: 'thumb', ...r });
    } else {
      const r = await makePreview(req.blob, req.max ?? 2048);
      post({ id: req.id, ok: true, kind: 'preview', ...r });
    }
  } catch (e: any) {
    post({ id: req.id, ok: false, error: e?.message ? String(e.message) : String(e) });
  }
};
