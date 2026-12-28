import { db, uuid } from '../db/db';
import { blobstore } from '../lib/blobstore';
import { extOf } from '../lib/format';
import { computeHash, previewKeyFor, thumbKeyFor } from '../lib/hash';
import { readExif } from '../media/exif';
import { decodeHeicToJpeg, isHeicName, looksLikeHeic } from '../media/heic';
import { mediaService } from '../media/mediaService';
import type { DirRecord, Photo } from '../types';

const IMAGE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);
const SKIP_DIRS = new Set(['_trash', 'System Volume Information', '$RECYCLE.BIN', '@eaDir']);
const SKIP_FILES = new Set(['Thumbs.db', 'thumbs.db', 'desktop.ini', '.DS_Store']);

export interface ScanProgress {
  phase: 'walk' | 'match' | 'process' | 'finish';
  done: number;
  total: number;
  ok: number;
  skipped: number;
  failed: number;
  detail?: string;
}

export interface ScanControl {
  isPaused(): boolean;
  isCancelled(): boolean;
}

export interface ScanSummary {
  ok: number;
  skipped: number;
  failed: number;
  moved: number;
  missing: number;
  cancelled: boolean;
  fatal?: string;
  errors: string[];
}

interface FoundFile {
  relPath: string;
  name: string;
  handle: FileSystemFileHandle;
}
interface Entry extends FoundFile {
  size: number;
  lastModified: number;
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
      return 'application/octet-stream';
  }
}

async function walk(
  dir: any,
  prefix: string,
  depth: number,
  out: FoundFile[],
  control: ScanControl,
): Promise<void> {
  if (depth > 24) return;
  for await (const handle of dir.values()) {
    if (control.isCancelled()) return;
    while (control.isPaused() && !control.isCancelled()) await sleep(120);
    const name: string = handle.name || '';
    if (!name || name.startsWith('.')) continue;
    if (handle.kind === 'directory') {
      if (SKIP_DIRS.has(name) || name.startsWith('_trash')) continue;
      try {
        await walk(handle, prefix ? `${prefix}/${name}` : name, depth + 1, out, control);
      } catch {
        /* 子目录不可读（权限/连接点等）时跳过 */
      }
    } else if (handle.kind === 'file') {
      if (SKIP_FILES.has(name)) continue;
      if (!IMAGE_EXT.has(extOf(name))) continue;
      out.push({ relPath: prefix ? `${prefix}/${name}` : name, name, handle: handle as FileSystemFileHandle });
    }
  }
}

async function runPool<T>(
  items: T[],
  limit: number,
  control: ScanControl,
  workerFn: (item: T) => Promise<void>,
): Promise<void> {
  if (!items.length) return;
  let next = 0;
  const count = Math.max(1, Math.min(limit, items.length));
  const runners: Promise<void>[] = [];
  for (let i = 0; i < count; i++) {
    runners.push(
      (async () => {
        for (;;) {
          if (control.isCancelled()) return;
          while (control.isPaused()) {
            if (control.isCancelled()) return;
            await sleep(120);
          }
          const idx = next++;
          if (idx >= items.length) return;
          await workerFn(items[idx]);
        }
      })(),
    );
  }
  await Promise.all(runners);
}

async function buildReadyRow(dir: DirRecord, entry: Entry, hash: string, base?: Photo): Promise<Photo> {
  const file = await entry.handle.getFile();
  const now = Date.now();
  let heic = isHeicName(entry.name, file.type);
  if (!heic) {
    try {
      const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
      heic = looksLikeHeic(head);
    } catch {
      /* ignore */
    }
  }
  let workBlob: Blob = file;
  if (heic) {
    workBlob = await decodeHeicToJpeg(file);
  }
  const exif = await readExif(file);
  const thumbRes = await mediaService.thumb(workBlob);

  // 先写 OPFS 二进制，成功后再写 IndexedDB 元数据（调用方负责）
  const thumbKey = thumbKeyFor(hash, thumbRes.mime);
  if (!(await blobstore.exists(thumbKey))) {
    await blobstore.put(thumbKey, thumbRes.thumb);
  }
  let previewKey = base?.previewKey;
  if (heic) {
    const prev = await mediaService.preview(workBlob, 2048);
    const pk = previewKeyFor(hash);
    await blobstore.put(pk, prev.blob);
    previewKey = pk;
  } else if (base && base.hash !== hash) {
    // 内容已变化的非 HEIC 文件，旧预览缓存失效
    previewKey = undefined;
  }

  return {
    id: base?.id ?? uuid(),
    source: 'dir',
    hash,
    fileName: entry.name,
    relPath: entry.relPath,
    dirId: dir.id,
    thumbKey,
    previewKey,
    mime: heic ? (extOf(entry.name) === 'heif' ? 'image/heif' : 'image/heic') : file.type || mimeFromName(entry.name),
    size: file.size,
    fileLastModified: entry.lastModified,
    width: thumbRes.width,
    height: thumbRes.height,
    orientation: exif.orientation,
    dateTaken: exif.dateTaken ?? entry.lastModified,
    dateAdded: base?.dateAdded ?? now,
    camera: exif.camera,
    lens: exif.lens,
    fNumber: exif.fNumber,
    exposureTime: exif.exposureTime,
    iso: exif.iso,
    focalLength: exif.focalLength,
    gps: exif.gps,
    palette: thumbRes.palette,
    placeholder: thumbRes.placeholder,
    favorite: base?.favorite ?? false,
    albumIds: base?.albumIds ?? [],
    tags: base?.tags ?? [],
    lastViewedAt: base?.lastViewedAt,
    viewCount: base?.viewCount,
    importedAt: base?.importedAt,
    deletedAt: undefined,
    missingAt: undefined,
    status: 'ready',
    error: undefined,
  };
}

function buildErrorRow(dir: DirRecord, entry: Entry, hash: string, err: any, base?: Photo): Photo {
  const raw = err?.message ? String(err.message) : '无法解码';
  const msg = /heic|decode|解码|image|bitmap/i.test(raw) ? '无法解码（HEIC 或文件损坏）' : raw.slice(0, 120);
  return {
    id: base?.id ?? uuid(),
    source: 'dir',
    hash: hash || '',
    fileName: entry.name,
    relPath: entry.relPath,
    dirId: dir.id,
    mime: mimeFromName(entry.name),
    size: entry.size,
    fileLastModified: entry.lastModified,
    width: 0,
    height: 0,
    dateTaken: base?.dateTaken ?? entry.lastModified,
    dateAdded: base?.dateAdded ?? Date.now(),
    favorite: base?.favorite ?? false,
    albumIds: base?.albumIds ?? [],
    tags: base?.tags ?? [],
    lastViewedAt: base?.lastViewedAt,
    viewCount: base?.viewCount,
    status: 'error',
    error: msg,
    deletedAt: undefined,
    missingAt: undefined,
  };
}

/**
 * 扫描 / 增量扫描一个目录（PC 目录引用）。
 * - 未变化文件按 relPath + size + fileLastModified 跳过
 * - 同 hash 新路径：旧路径消失视为“移动”，旧路径仍在则作为重复照片新建记录（共享缩略图）
 * - 消失的旧路径标记 missing，不自动彻底删除元数据
 * - 已软删除的记录保持删除状态，不自动复活
 */
export async function scanDirectory(
  dir: DirRecord,
  control: ScanControl,
  onProgress: (p: ScanProgress) => void,
): Promise<ScanSummary> {
  const summary: ScanSummary = { ok: 0, skipped: 0, failed: 0, moved: 0, missing: 0, cancelled: false, errors: [] };
  const progress = (p: Partial<ScanProgress>) =>
    onProgress({
      phase: 'walk',
      done: 0,
      total: 0,
      ok: summary.ok,
      skipped: summary.skipped,
      failed: summary.failed,
      ...p,
    });

  const handle: any = dir.handle;
  try {
    if (typeof handle?.queryPermission === 'function') {
      const perm = await handle.queryPermission({ mode: 'read' });
      if (perm !== 'granted') {
        summary.fatal = 'PERMISSION';
        return summary;
      }
    }
  } catch {
    /* 继续尝试读取 */
  }

  // 1. 递归遍历目录
  const found: FoundFile[] = [];
  try {
    progress({ phase: 'walk', detail: '正在遍历文件夹…' });
    await walk(dir.handle, '', 0, found, control);
  } catch (e: any) {
    summary.fatal = '目录不可访问：' + (e?.message || '未知错误');
    return summary;
  }
  if (control.isCancelled()) {
    summary.cancelled = true;
    return summary;
  }

  // 2. 读取状态
  const existing = await db.photos.where('dirId').equals(dir.id).toArray();
  const allBefore = await db.photos.toArray();
  const rowsById = new Map<string, Photo>();
  const byPath = new Map<string, Photo>();
  const wasMissing = new Set<string>();
  for (const p of existing) {
    rowsById.set(p.id, p);
    if (p.relPath) byPath.set(p.relPath, p);
    if (p.status === 'missing') wasMissing.add(p.id);
  }
  const activeByHash = new Map<string, Photo[]>();
  const deletedHashes = new Set<string>();
  for (const p of allBefore) {
    if (!p.hash) continue;
    if (p.deletedAt) deletedHashes.add(p.hash);
    else {
      const arr = activeByHash.get(p.hash);
      if (arr) arr.push(p);
      else activeByHash.set(p.hash, [p]);
    }
  }

  // 文件基础信息（零字节文件直接跳过）
  const entries: Entry[] = [];
  for (const f of found) {
    try {
      const file = await f.handle.getFile();
      if (file.size === 0) continue;
      entries.push({ ...f, size: file.size, lastModified: file.lastModified });
    } catch {
      /* 无法读取的文件跳过 */
    }
  }
  const currentPaths = new Set(entries.map((e) => e.relPath));
  const seen = new Set<string>();

  const reprocess: { entry: Entry; existing: Photo }[] = [];
  const newEntries: Entry[] = [];
  for (const e of entries) {
    const ex = byPath.get(e.relPath);
    if (ex) {
      seen.add(e.relPath);
      if (ex.deletedAt) {
        summary.skipped++;
        continue;
      }
      if (ex.status === 'error' || ex.size !== e.size || ex.fileLastModified !== e.lastModified) {
        reprocess.push({ entry: e, existing: ex });
      } else {
        summary.skipped++;
        if (ex.status === 'missing' || ex.missingAt) {
          const updated: Photo = { ...ex, status: 'ready', missingAt: undefined };
          rowsById.set(ex.id, updated);
          byPath.set(e.relPath, updated);
          await db.photos.update(ex.id, { status: 'ready', missingAt: undefined });
        }
      }
    } else {
      newEntries.push(e);
    }
  }

  // 3. 新路径指纹匹配：移动 / 重复副本 / 待处理
  type Task = { entry: Entry; hash: string; existing?: Photo };
  const tasks: Task[] = [];
  const total = entries.length;
  for (const e of newEntries) {
    if (control.isCancelled()) {
      summary.cancelled = true;
      return summary;
    }
    while (control.isPaused() && !control.isCancelled()) await sleep(120);
    let hash = '';
    try {
      hash = await computeHash(await e.handle.getFile());
    } catch {
      summary.failed++;
      summary.errors.push(`${e.relPath}：无法读取文件`);
      continue;
    }
    if (deletedHashes.has(hash)) {
      summary.skipped++;
      continue;
    }
    const cands = activeByHash.get(hash) || [];
    const moved = cands.find((p) => p.dirId === dir.id && p.relPath && !currentPaths.has(p.relPath));
    if (moved) {
      const oldPath = moved.relPath as string;
      const updated: Photo = {
        ...moved,
        relPath: e.relPath,
        fileName: e.name,
        size: e.size,
        fileLastModified: e.lastModified,
        status: 'ready',
        missingAt: undefined,
      };
      try {
        await db.photos.put(updated);
        rowsById.set(moved.id, updated);
        byPath.delete(oldPath);
        byPath.set(e.relPath, updated);
        currentPaths.add(e.relPath);
        seen.add(e.relPath);
        const list = activeByHash.get(hash)!;
        const i = list.findIndex((p) => p.id === moved.id);
        if (i >= 0) list[i] = updated;
        summary.moved++;
        summary.ok++;
      } catch (err: any) {
        summary.failed++;
        summary.errors.push(`${e.relPath}：${err?.message || '更新失败'}`);
      }
      continue;
    }
    if (cands.length) {
      // 重复副本：新建记录，共享缩略图/预览/占位/主色
      const src = cands[0];
      const row: Photo = {
        ...src,
        id: uuid(),
        dirId: dir.id,
        relPath: e.relPath,
        fileName: e.name,
        size: e.size,
        fileLastModified: e.lastModified,
        dateAdded: Date.now(),
        favorite: false,
        albumIds: [],
        tags: [],
        lastViewedAt: undefined,
        viewCount: undefined,
        deletedAt: undefined,
        missingAt: undefined,
        status: 'ready',
        error: undefined,
      };
      try {
        await db.photos.put(row);
        cands.push(row);
        rowsById.set(row.id, row);
        byPath.set(e.relPath, row);
        seen.add(e.relPath);
        summary.ok++;
      } catch (err: any) {
        summary.failed++;
        summary.errors.push(`${e.relPath}：${err?.message || '写入失败'}`);
      }
      continue;
    }
    tasks.push({ entry: e, hash });
  }
  for (const r of reprocess) tasks.push({ entry: r.entry, hash: '', existing: r.existing });

  // 4. 并发处理（EXIF / 缩略图 / 占位 / 主色 / HEIC 解码 / 写库）
  let done = entries.length - tasks.length;
  progress({ phase: 'process', done, total, detail: '正在生成缩略图与占位…' });

  await runPool(tasks, 3, control, async (t) => {
    let hash = t.hash;
    try {
      if (!hash) hash = await computeHash(await t.entry.handle.getFile());
      const row = await buildReadyRow(dir, t.entry, hash, t.existing);
      await db.photos.put(row);
      rowsById.set(row.id, row);
      byPath.set(t.entry.relPath, row);
      seen.add(t.entry.relPath);
      const list = activeByHash.get(hash);
      if (list) {
        const i = list.findIndex((p) => p.id === row.id);
        if (i >= 0) list[i] = row;
        else list.push(row);
      } else activeByHash.set(hash, [row]);
      summary.ok++;
    } catch (e: any) {
      try {
        const errRow = buildErrorRow(dir, t.entry, hash, e, t.existing);
        await db.photos.put(errRow);
        rowsById.set(errRow.id, errRow);
        byPath.set(t.entry.relPath, errRow);
        seen.add(t.entry.relPath);
      } catch {
        /* 记录失败也失败时只计入汇总 */
      }
      summary.failed++;
      summary.errors.push(`${t.entry.relPath}：${e?.message || '处理失败'}`);
    }
    done++;
    progress({ phase: 'process', done, total, detail: t.entry.name });
  });

  if (control.isCancelled()) {
    summary.cancelled = true;
    await db.dirs.update(dir.id, { lastScanAt: Date.now() }).catch(() => {});
    return summary;
  }

  // 5. 失联文件标记
  for (const p of [...rowsById.values()]) {
    if (!p.dirId || p.dirId !== dir.id) continue;
    if (!p.relPath || p.deletedAt) continue;
    const still = seen.has(p.relPath) && byPath.get(p.relPath)?.id === p.id;
    if (still) continue;
    const missingAt = p.missingAt ?? Date.now();
    const updated: Photo = { ...p, status: 'missing', missingAt };
    rowsById.set(p.id, updated);
    await db.photos.update(p.id, { status: 'missing', missingAt }).catch(() => {});
    if (!wasMissing.has(p.id)) summary.missing++;
  }

  await db.dirs.update(dir.id, { lastScanAt: Date.now(), invalid: false }).catch(() => {});
  dir.lastScanAt = Date.now();
  dir.invalid = false;
  progress({ phase: 'finish', done: total, total, detail: '扫描完成' });
  return summary;
}
