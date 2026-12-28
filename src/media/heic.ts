const HEIC_EXT = /\.(heic|heif)$/i;

export function isHeicName(name?: string, mime?: string): boolean {
  if (mime && /image\/hei[cf]/i.test(mime)) return true;
  return !!name && HEIC_EXT.test(name);
}

/** 根据文件头判断是否为 HEIC/HEIF（ftyp 品牌） */
export function looksLikeHeic(head: Uint8Array): boolean {
  if (head.length < 12) return false;
  const brand = String.fromCharCode(head[4], head[5], head[6], head[7]);
  if (brand !== 'ftyp') return false;
  const brands = ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1'];
  const slice = String.fromCharCode(head[8], head[9], head[10], head[11]);
  return brands.includes(slice);
}

/**
 * 主线程按需懒加载 heic2any 解码 HEIC → JPEG。
 * 失败时抛出，由调用方标记为“无法解码”。
 */
export async function decodeHeicToJpeg(blob: Blob): Promise<Blob> {
  const mod: any = await import('heic2any');
  const heic2any = mod?.default ?? mod;
  if (typeof heic2any !== 'function') throw new Error('HEIC 解码器不可用');
  const out = await heic2any({ blob, toType: 'image/jpeg', quality: 0.9 });
  const result = Array.isArray(out) ? out[0] : out;
  if (!(result instanceof Blob)) throw new Error('HEIC 解码失败');
  return result;
}
