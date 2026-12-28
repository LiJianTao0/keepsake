import { db } from '../db/db';
import { blobstore } from '../lib/blobstore';
import { previewKeyFor, thumbKeyFor } from '../lib/hash';
import { decodeHeicToJpeg, isHeicName } from '../media/heic';
import { mediaService } from '../media/mediaService';
import type { DirRecord, Photo } from '../types';
import { getFileByRelPath } from './dirFs';
import type { ScanControl } from './scan';

export interface MaintProgress {
  done: number;
  total: number;
  ok: number;
  failed: number;
  detail?: string;
}

export interface MaintSummary {
  ok: number;
  failed: number;
  cancelled: boolean;
  errors: string[];
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function loadSource(photo: Photo, dirs: Map<string, DirRecord>): Promise<{ blob: Blob; heic: boolean } | null> {
  if (photo.source === 'import') {
    if (!photo.blobKey) return null;
    const blob = await blobstore.get(photo.blobKey);
    return blob ? { blob, heic: false } : null;
  }
  if (!photo.dirId || !photo.relPath) return null;
  const dir = dirs.get(photo.dirId);
  if (!dir) return null;
  try {
    const file = await getFileByRelPath(dir.handle, photo.relPath);
    return { blob: file, heic: isHeicName(photo.fileName, photo.mime) };
  } catch {
    return null;
  }
}

/**
 * 重建缩略图与占位（可暂停/取消）。只读取来源文件并重写应用内缓存，绝不修改原图。
 */
export async function rebuildThumbnails(
  targets: Photo[],
  control: ScanControl,
  onProgress: (p: MaintProgress) => void,
): Promise<MaintSummary> {
  const dirs = new Map((await db.dirs.toArray()).map((d) => [d.id, d] as const));
  const summary: MaintSummary = { ok: 0, failed: 0, cancelled: false, errors: [] };
  const total = targets.length;
  let done = 0;
  for (const photo of targets) {
    if (control.isCancelled()) {
      summary.cancelled = true;
      break;
    }
    while (control.isPaused()) {
      if (control.isCancelled()) {
        summary.cancelled = true;
        break;
      }
      await sleep(120);
    }
    if (summary.cancelled) break;
    onProgress({ done, total, ok: summary.ok, failed: summary.failed, detail: photo.fileName });
    try {
      const src = await loadSource(photo, dirs);
      if (!src) throw new Error('原文件不可用');
      let work = src.blob;
      if (src.heic) work = await decodeHeicToJpeg(src.blob);
      const thumb = await mediaService.thumb(work);
      const thumbKey = thumbKeyFor(photo.hash, thumb.mime);
      await blobstore.put(thumbKey, thumb.thumb);
      const patch: Partial<Photo> = {
        thumbKey,
        placeholder: thumb.placeholder,
        palette: thumb.palette,
        width: thumb.width,
        height: thumb.height,
        status: 'ready',
        error: undefined,
        missingAt: undefined,
      };
      if (src.heic) {
        const prev = await mediaService.preview(work, 2048);
        const pk = previewKeyFor(photo.hash);
        await blobstore.put(pk, prev.blob);
        patch.previewKey = pk;
      }
      await db.photos.update(photo.id, patch);
      summary.ok++;
    } catch (e: any) {
      summary.failed++;
      summary.errors.push(`${photo.fileName}：${e?.message || '重建失败'}`);
      if (photo.source === 'dir') {
        await db.photos.update(photo.id, { status: 'missing', missingAt: Date.now() }).catch(() => {});
      }
    }
    done++;
    onProgress({ done, total, ok: summary.ok, failed: summary.failed, detail: photo.fileName });
  }
  return summary;
}

/** 重新生成缺失的 2048 展示版预览（HEIC / 超大图 / 缓存缺失） */
export async function regeneratePreviews(
  targets: Photo[],
  control: ScanControl,
  onProgress: (p: MaintProgress) => void,
): Promise<MaintSummary> {
  const dirs = new Map((await db.dirs.toArray()).map((d) => [d.id, d] as const));
  const summary: MaintSummary = { ok: 0, failed: 0, cancelled: false, errors: [] };
  const total = targets.length;
  let done = 0;
  for (const photo of targets) {
    if (control.isCancelled()) {
      summary.cancelled = true;
      break;
    }
    while (control.isPaused()) {
      await sleep(120);
      if (control.isCancelled()) {
        summary.cancelled = true;
        break;
      }
    }
    if (summary.cancelled) break;
    onProgress({ done, total, ok: summary.ok, failed: summary.failed, detail: photo.fileName });
    try {
      const src = await loadSource(photo, dirs);
      if (!src) throw new Error('原文件不可用');
      let work = src.blob;
      if (src.heic) work = await decodeHeicToJpeg(src.blob);
      const prev = await mediaService.preview(work, 2048);
      const pk = previewKeyFor(photo.hash);
      await blobstore.put(pk, prev.blob);
      await db.photos.update(photo.id, { previewKey: pk });
      summary.ok++;
    } catch (e: any) {
      summary.failed++;
      summary.errors.push(`${photo.fileName}：${e?.message || '生成失败'}`);
    }
    done++;
    onProgress({ done, total, ok: summary.ok, failed: summary.failed, detail: photo.fileName });
  }
  return summary;
}

/** 需要重新生成预览的照片：软删除之外的 HEIC / 超大图 / previewKey 缓存缺失 */
export async function previewTargets(photos: Photo[]): Promise<Photo[]> {
  const out: Photo[] = [];
  for (const p of photos) {
    if (p.deletedAt) continue;
    if (p.previewKey) {
      const exists = await blobstore.exists(p.previewKey);
      if (!exists) out.push(p);
      continue;
    }
    if (isHeicName(p.fileName, p.mime) || Math.max(p.width, p.height) > 2800) out.push(p);
  }
  return out;
}
