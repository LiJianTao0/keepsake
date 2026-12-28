import { db } from '../db/db';
import type { Photo } from '../types';
import { blobstore } from './blobstore';
import { TRASH_RETENTION_MS } from './format';

function blobKeysOf(p: Photo): string[] {
  const keys: string[] = [];
  if (p.thumbKey) keys.push(p.thumbKey);
  if (p.previewKey) keys.push(p.previewKey);
  if (p.blobKey) keys.push(p.blobKey);
  return keys;
}

async function cleanupBlobsIfUnreferenced(keys: string[]): Promise<void> {
  if (!keys.length) return;
  const remaining = await db.photos.toArray();
  const used = new Set<string>();
  for (const p of remaining) for (const k of blobKeysOf(p)) used.add(k);
  for (const k of new Set(keys)) {
    if (used.has(k)) continue;
    try {
      await blobstore.delete(k);
    } catch {
      /* 下次清理再试 */
    }
  }
}

/** 彻底删除记录：清元数据 + 无引用的缩略图/预览缓存 + import 原图副本；绝不触碰硬盘原图与系统相册 */
export async function purgePhotos(ids: string[]): Promise<number> {
  if (!ids.length) return 0;
  const rows = (await db.photos.bulkGet(ids)).filter(Boolean) as Photo[];
  const keys: string[] = [];
  for (const p of rows) keys.push(...blobKeysOf(p));
  await db.photos.bulkDelete(rows.map((p) => p.id));
  await cleanupBlobsIfUnreferenced(keys);
  return rows.length;
}

/** 回收站到期清理：deletedAt 已满 30 天的记录批量彻底删除 */
export async function purgeExpired(now = Date.now()): Promise<number> {
  const cutoff = now - TRASH_RETENTION_MS;
  const deleted = await db.photos.filter((p) => !!p.deletedAt).toArray();
  const expired = deleted.filter((p) => (p.deletedAt as number) <= cutoff);
  if (!expired.length) return 0;
  return purgePhotos(expired.map((p) => p.id));
}

/** 孤儿文件：OPFS / Blob 存储中存在但没有任何照片记录引用 */
export async function findOrphans(): Promise<{ keys: string[]; bytes: number }> {
  const keys = await blobstore.list();
  const photos = await db.photos.toArray();
  const used = new Set<string>();
  for (const p of photos) for (const k of blobKeysOf(p)) used.add(k);
  const orphans = keys.filter((k) => !used.has(k));
  let bytes = 0;
  for (const k of orphans) {
    try {
      const b = await blobstore.get(k);
      bytes += b?.size ?? 0;
    } catch {
      /* ignore */
    }
  }
  return { keys: orphans, bytes };
}

export async function cleanOrphans(): Promise<{ count: number; bytes: number }> {
  const { keys, bytes } = await findOrphans();
  for (const k of keys) {
    try {
      await blobstore.delete(k);
    } catch {
      /* ignore */
    }
  }
  return { count: keys.length, bytes };
}

export interface StorageBucket {
  key: 'originals' | 'previews' | 'thumbs' | 'trash' | 'orphans';
  label: string;
  bytes: number;
  count: number;
}

export interface StorageReport {
  buckets: StorageBucket[];
  blobTotal: number;
  usage: number;
  quota: number;
  persisted: boolean;
  orphanCount: number;
  orphanBytes: number;
}

/** 存储体检：按类别统计应用存储占用 + 配额余量 */
export async function storageReport(): Promise<StorageReport> {
  const keys = await blobstore.list();
  const photos = await db.photos.toArray();
  // key -> { active, deleted }
  const refs = new Map<string, { active: number; deleted: number }>();
  for (const p of photos) {
    for (const k of blobKeysOf(p)) {
      const r = refs.get(k) || { active: 0, deleted: 0 };
      if (p.deletedAt) r.deleted++;
      else r.active++;
      refs.set(k, r);
    }
  }
  const buckets: Record<StorageBucket['key'], StorageBucket> = {
    originals: { key: 'originals', label: '导入原图 / 展示版', bytes: 0, count: 0 },
    previews: { key: 'previews', label: '展示版预览缓存（2048）', bytes: 0, count: 0 },
    thumbs: { key: 'thumbs', label: '缩略图与占位', bytes: 0, count: 0 },
    trash: { key: 'trash', label: '回收站内文件', bytes: 0, count: 0 },
    orphans: { key: 'orphans', label: '孤儿文件（无记录引用）', bytes: 0, count: 0 },
  };
  let blobTotal = 0;
  for (const k of keys) {
    let size = 0;
    try {
      const b = await blobstore.get(k);
      size = b?.size ?? 0;
    } catch {
      /* ignore */
    }
    blobTotal += size;
    const r = refs.get(k);
    let target: StorageBucket;
    if (!r || r.active + r.deleted === 0) target = buckets.orphans;
    else if (r.active === 0) target = buckets.trash;
    else if (k.startsWith('originals/')) target = buckets.originals;
    else if (k.startsWith('previews/')) target = buckets.previews;
    else target = buckets.thumbs;
    target.bytes += size;
    target.count++;
  }
  let usage = 0;
  let quota = 0;
  let persisted = false;
  try {
    if (navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usage = est.usage ?? 0;
      quota = est.quota ?? 0;
    }
    if (navigator.storage?.persisted) persisted = await navigator.storage.persisted();
  } catch {
    /* ignore */
  }
  return {
    buckets: [buckets.originals, buckets.previews, buckets.thumbs, buckets.trash, buckets.orphans],
    blobTotal,
    usage,
    quota,
    persisted,
    orphanCount: buckets.orphans.count,
    orphanBytes: buckets.orphans.bytes,
  };
}
