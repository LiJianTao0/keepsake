import { thumbHashToDataURL } from 'thumbhash';

const cache = new Map<string, string | null>();

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** ThumbHash base64 → 模糊占位 dataURL（带缓存）。失败返回 null。 */
export function placeholderDataUrl(b64?: string | null): string | null {
  if (!b64) return null;
  if (cache.has(b64)) return cache.get(b64) ?? null;
  let url: string | null = null;
  try {
    url = thumbHashToDataURL(base64ToBytes(b64));
  } catch {
    url = null;
  }
  if (cache.size > 4000) cache.clear();
  cache.set(b64, url);
  return url;
}
