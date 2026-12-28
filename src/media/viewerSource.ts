import { db } from '../db/db';
import { blobstore } from '../lib/blobstore';
import { previewKeyFor } from '../lib/hash';
import { getFileByRelPath } from '../source/dirFs';
import type { Photo } from '../types';
import { decodeHeicToJpeg, isHeicName } from './heic';
import { mediaService } from './mediaService';

export type SourceErrorCode = 'missing' | 'permission' | 'decode' | 'unknown';

export class SourceError extends Error {
  code: SourceErrorCode;
  constructor(code: SourceErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

const PREVIEW_THRESHOLD = 2800;

async function ensurePreview(photo: Photo, source: Blob, needDecodeHeic: boolean): Promise<Blob> {
  let work: Blob = source;
  if (needDecodeHeic) {
    try {
      work = await decodeHeicToJpeg(source);
    } catch {
      throw new SourceError('decode', '无法解码该 HEIC 照片');
    }
  }
  try {
    const prev = await mediaService.preview(work, 2048);
    const key = previewKeyFor(photo.hash);
    await blobstore.put(key, prev.blob);
    await db.photos.update(photo.id, { previewKey: key });
    photo.previewKey = key;
    return prev.blob;
  } catch {
    // 预览生成失败时退回直接使用来源文件（若可解码）
    if (needDecodeHeic) throw new SourceError('decode', '无法生成展示版');
    return source;
  }
}

/**
 * 查看器大图来源解析：
 * 1) 优先 previewKey（2048 展示版缓存）；
 * 2) import：读取 OPFS 原图副本，超大图按需生成展示版；
 * 3) dir：按 relPath 读取硬盘原文件（不复制），HEIC 或超大图生成 2048 展示版并缓存。
 */
export async function resolvePhotoBlob(photo: Photo): Promise<Blob> {
  if (photo.previewKey) {
    try {
      const cached = await blobstore.get(photo.previewKey);
      if (cached) return cached;
    } catch {
      /* 继续走来源 */
    }
  }

  if (photo.source === 'import') {
    if (!photo.blobKey) throw new SourceError('missing', '导入副本不存在');
    const blob = await blobstore.get(photo.blobKey);
    if (!blob) throw new SourceError('missing', '导入副本缺失');
    if (Math.max(photo.width, photo.height) > PREVIEW_THRESHOLD) {
      return ensurePreview(photo, blob, false);
    }
    return blob;
  }

  if (!photo.dirId || !photo.relPath) throw new SourceError('missing', '缺少路径信息');
  const dir = await db.dirs.get(photo.dirId);
  if (!dir) throw new SourceError('missing', '所属文件夹已从图库移除');
  let file: File;
  try {
    file = await getFileByRelPath(dir.handle, photo.relPath);
  } catch (e: any) {
    const name = e?.name || '';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new SourceError('permission', '没有访问该文件夹的权限，请点击“恢复访问”');
    }
    throw new SourceError('missing', '原文件已不在该位置');
  }
  const heic = isHeicName(photo.fileName, photo.mime);
  if (!heic && Math.max(photo.width, photo.height) <= PREVIEW_THRESHOLD) return file;
  return ensurePreview(photo, file, heic);
}

/** 仅用于测试 / 维护：释放 URL 缓存（由调用方负责） */
export function isPreviewNeeded(photo: Photo): boolean {
  return isHeicName(photo.fileName, photo.mime) || Math.max(photo.width, photo.height) > PREVIEW_THRESHOLD;
}
