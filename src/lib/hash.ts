const CHUNK = 64 * 1024;

/**
 * 字节级指纹：SHA-256(size(8B 大端) + 文件内容)。
 * 小于等于 128KB 的文件对全部字节取一次哈希；更大的文件只取首 64KB + 末 64KB，避免首尾重叠。
 */
export async function computeHash(blob: Blob): Promise<string> {
  const size = blob.size;
  const sizeBuf = new Uint8Array(8);
  new DataView(sizeBuf.buffer).setBigUint64(0, BigInt(size), false);
  let payload: Uint8Array<ArrayBuffer>;
  if (size <= CHUNK * 2) {
    const all = new Uint8Array(await blob.arrayBuffer());
    payload = new Uint8Array(8 + all.length);
    payload.set(sizeBuf, 0);
    payload.set(all, 8);
  } else {
    const head = new Uint8Array(await blob.slice(0, CHUNK).arrayBuffer());
    const tail = new Uint8Array(await blob.slice(size - CHUNK).arrayBuffer());
    payload = new Uint8Array(8 + CHUNK * 2);
    payload.set(sizeBuf, 0);
    payload.set(head, 8);
    payload.set(tail, 8 + CHUNK);
  }
  const digest = await crypto.subtle.digest('SHA-256', payload);
  const bytes = new Uint8Array(digest);
  let out = '';
  for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, '0');
  return out;
}

/** 生成内容寻址的缩略图 key */
export function thumbKeyFor(hash: string, mime: string): string {
  const ext = mime.includes('jpeg') || mime.includes('jpg') ? 'jpg' : mime.includes('png') ? 'png' : 'webp';
  return `thumbs/${hash}.${ext}`;
}

export function previewKeyFor(hash: string): string {
  return `previews/${hash}.jpg`;
}
