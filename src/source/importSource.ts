import { db, uuid } from '../db/db';
import { blobstore } from '../lib/blobstore';
import { extOf } from '../lib/format';
import { computeHash, thumbKeyFor } from '../lib/hash';
import { readExif } from '../media/exif';
import { decodeHeicToJpeg, isHeicName } from '../media/heic';
import { mediaService } from '../media/mediaService';
import type { Photo } from '../types';
import type { ScanControl } from './scan';

export interface ImportProgress {
  done: number;
  total: number;
  ok: number;
  skipped: number;
  failed: number;
  detail?: string;
}

export interface ImportSummary {
  ok: number;
  skipped: number;
  failed: number;
  cancelled: boolean;
  quotaExceeded: boolean;
  errors: string[];
  total: number;
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function mimeFromName(name: string): string {
  switch (extOf(name)) {
    case 'jpg':
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'heic':
      return 'image/heic';
    case 'heif':
      return 'image/heif';
    default:
      return 'image/jpeg';
  }
}

function isQuotaError(e: any): boolean {
  if (!e) return false;
  if (e.name === 'QuotaExceededError') return true;
  if (e.code === 22 || e.code === 1014) return true;
  return /quota|空间不足|storage/i.test(String(e.message || ''));
}

/**
 * iPhone 相册导入（导入副本）：
 * - 逐张处理，原始字节计算 hash 去重（含已软删除的记录）
 * - 先写 OPFS 二进制，再写 IndexedDB 元数据；任一步失败清理半截文件
 * - 省空间模式下只保存长边 2048 展示版；原始 hash/size/尺寸仍按选择到的原文件记录
 */
export async function importFiles(
  files: File[],
  control: ScanControl,
  onProgress: (p: ImportProgress) => void,
  opts: { saveSpace?: boolean } = {},
): Promise<ImportSummary> {
  const summary: ImportSummary = { ok: 0, skipped: 0, failed: 0, cancelled: false, quotaExceeded: false, errors: [], total: files.length };
  const report = (detail: string, done: number) =>
    onProgress({ done, total: files.length, ok: summary.ok, skipped: summary.skipped, failed: summary.failed, detail });

  let index = 0;
  for (const file of files) {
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

    const name = file.name || '未命名';
    report(name, index);
    try {
      const isImage = (file.type && file.type.startsWith('image/')) || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || '');
      if (!isImage || file.size === 0) {
        summary.failed++;
        summary.errors.push(`${name}：不是可用的图片文件`);
        continue;
      }

      // 指纹按选择到的原始字节计算，不因省空间而改变
      const hash = await computeHash(file);
      const dup = await db.photos.where('hash').equals(hash).first();
      if (dup) {
        summary.skipped++;
        continue;
      }

      const id = uuid();
      const now = Date.now();
      let storedBlobKey: string | null = null;
      let thumbKey: string | null = null;
      try {
        const heic = isHeicName(file.name, file.type);
        let work: Blob = file;
        if (heic) work = await decodeHeicToJpeg(file);
        const exif = await readExif(file);
        const thumb = await mediaService.thumb(work);

        let stored: Blob = work;
        let storedExt = heic ? 'jpg' : extOf(file.name) || 'jpg';
        let storedMime = heic ? 'image/jpeg' : file.type || mimeFromName(file.name);
        const longEdge = Math.max(thumb.width, thumb.height);
        if (opts.saveSpace && (longEdge > 2048 || !/^image\/(jpeg|png|webp)$/i.test(storedMime))) {
          const prev = await mediaService.preview(work, 2048);
          stored = prev.blob;
          storedExt = 'jpg';
          storedMime = 'image/jpeg';
        }

        storedBlobKey = `originals/${id}.${storedExt}`;
        thumbKey = thumbKeyFor(hash, thumb.mime);
        // 先写 OPFS 二进制
        await blobstore.put(storedBlobKey, stored);
        if (!(await blobstore.exists(thumbKey))) await blobstore.put(thumbKey, thumb.thumb);

        const row: Photo = {
          id,
          source: 'import',
          hash,
          fileName: file.name || `IMG_${now}.jpg`,
          blobKey: storedBlobKey,
          thumbKey,
          mime: file.type || mimeFromName(file.name),
          size: file.size,
          width: thumb.width,
          height: thumb.height,
          orientation: exif.orientation,
          dateTaken: exif.dateTaken ?? (file.lastModified || now),
          dateAdded: now,
          importedAt: now,
          camera: exif.camera,
          lens: exif.lens,
          fNumber: exif.fNumber,
          exposureTime: exif.exposureTime,
          iso: exif.iso,
          focalLength: exif.focalLength,
          gps: exif.gps,
          palette: thumb.palette,
          placeholder: thumb.placeholder,
          favorite: false,
          albumIds: [],
          tags: [],
          status: 'ready',
        };
        await db.photos.put(row);
        summary.ok++;
      } catch (e: any) {
        // 失败清理已写文件，不留下半截数据
        try {
          if (storedBlobKey) await blobstore.delete(storedBlobKey);
        } catch {
          /* ignore */
        }
        try {
          if (thumbKey) await blobstore.delete(thumbKey);
        } catch {
          /* ignore */
        }
        if (isQuotaError(e)) {
          summary.quotaExceeded = true;
          summary.errors.push('存储空间不足，导入已停止');
          break;
        }
        summary.failed++;
        summary.errors.push(`${name}：${e?.message || '导入失败'}`);
      }
    } finally {
      index++;
      report(name, index);
    }
  }
  return summary;
}
