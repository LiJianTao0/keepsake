import type { Album, Photo } from '../types';
import { APP_VERSION } from './version';

/**
 * 整理成果（元数据）导出 / 导入：
 * 只包含收藏、相册、标签与浏览记录，不包含照片文件、缩略图、设置或回收站状态。
 * 导入时按字节指纹（hash）把记录重新关联到当前图库中的照片，只增不减。
 */
export const METADATA_APP = 'Keepsake';
/** 旧版本（曾用名 Luma）导出的文件仍可导入 */
export const METADATA_LEGACY_APPS = ['Keepsake', 'Luma'];
export const METADATA_KIND = 'luma-metadata';
export const METADATA_SCHEMA = 1;

export interface ExportedAlbum {
  id: string;
  name: string;
  coverHash?: string;
  createdAt: number;
  updatedAt: number;
  order: number;
}

export interface ExportedPhotoMeta {
  hash: string;
  fileName?: string;
  size?: number;
  favorite?: boolean;
  tags?: string[];
  albumIds?: string[];
  lastViewedAt?: number;
  viewCount?: number;
}

export interface MetadataFile {
  app: string;
  kind: string;
  schema: number;
  version: string;
  exportedAt: number;
  albums: ExportedAlbum[];
  photos: ExportedPhotoMeta[];
}

export interface MetadataCounts {
  /** 有整理信息的照片记录数 */
  photos: number;
  favorites: number;
  /** 去重后的标签数 */
  tags: number;
  albums: number;
}

export interface ImportSummary {
  /** 文件里能与当前图库照片按指纹匹配上的记录数 */
  matchedPhotos: number;
  /** 文件里在当前图库找不到对应照片的记录数 */
  unmatchedPhotos: number;
  favoritesAdded: number;
  /** 新增的「照片-标签」关联数 */
  tagsAdded: number;
  /** 新增的「照片-相册」关联数 */
  albumLinksAdded: number;
  albumsCreated: number;
  /** 按 id 或同名复用的已有相册数 */
  albumsMatched: number;
  viewsUpdated: number;
}

export interface PhotoMetaPatch {
  favorite?: boolean;
  tags?: string[];
  albumIds?: string[];
  lastViewedAt?: number;
  viewCount?: number;
}

export interface ImportPlan {
  albumsToPut: Album[];
  photoPatches: Array<{ id: string; patch: PhotoMetaPatch }>;
  summary: ImportSummary;
  warnings: string[];
}

export const EMPTY_IMPORT_SUMMARY: ImportSummary = {
  matchedPhotos: 0,
  unmatchedPhotos: 0,
  favoritesAdded: 0,
  tagsAdded: 0,
  albumLinksAdded: 0,
  albumsCreated: 0,
  albumsMatched: 0,
  viewsUpdated: 0,
};

function normalizeTag(raw: string): string {
  return raw.trim().replace(/^#+/, '').replace(/\s+/g, ' ').slice(0, 20);
}

function cleanTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const t of raw) {
    if (typeof t !== 'string') continue;
    const v = normalizeTag(t);
    if (v && !out.includes(v)) out.push(v);
    if (out.length >= 50) break;
  }
  return out;
}

function defaultGenId(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  } catch {
    /* ignore */
  }
  return 'a' + Math.random().toString(36).slice(2, 12);
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export function metadataFileName(now: Date = new Date()): string {
  const d = `${now.getFullYear()}${pad2(now.getMonth() + 1)}${pad2(now.getDate())}`;
  return `keepsake-metadata-${d}-${pad2(now.getHours())}${pad2(now.getMinutes())}.json`;
}

/** 从当前图库生成导出内容（只包含未删除、可读且带整理信息的照片） */
export function buildMetadata(
  photos: Photo[],
  albums: Album[],
  now: number = Date.now(),
  version: string = APP_VERSION,
): { file: MetadataFile; counts: MetadataCounts } {
  // 示例照片 / 示例相册不参与导出
  const active = photos.filter((p) => !p.deletedAt && p.status !== 'error' && p.hash && !p.demo);
  const byId = new Map(active.map((p) => [p.id, p] as const));
  const realAlbums = albums.filter((a) => !a.demo);
  const realAlbumIds = new Set(realAlbums.map((a) => a.id));
  const rows: ExportedPhotoMeta[] = [];
  const tagSet = new Set<string>();
  let favorites = 0;

  for (const p of active) {
    const albumIds = p.albumIds.filter((id) => realAlbumIds.has(id));
    const hasMeta = p.favorite || p.tags.length > 0 || albumIds.length > 0 || !!p.lastViewedAt || (p.viewCount || 0) > 0;
    if (!hasMeta) continue;
    const row: ExportedPhotoMeta = { hash: p.hash };
    if (p.fileName) row.fileName = p.fileName;
    if (p.size) row.size = p.size;
    if (p.favorite) {
      row.favorite = true;
      favorites++;
    }
    if (p.tags.length) {
      row.tags = [...p.tags];
      for (const t of p.tags) tagSet.add(t);
    }
    if (albumIds.length) row.albumIds = albumIds;
    if (p.lastViewedAt) row.lastViewedAt = p.lastViewedAt;
    if (p.viewCount) row.viewCount = p.viewCount;
    rows.push(row);
  }

  const exportedAlbums: ExportedAlbum[] = realAlbums.map((a) => {
    const cover = a.coverPhotoId ? byId.get(a.coverPhotoId) : undefined;
    const row: ExportedAlbum = {
      id: a.id,
      name: a.name,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      order: a.order,
    };
    if (cover?.hash) row.coverHash = cover.hash;
    return row;
  });

  return {
    file: {
      app: METADATA_APP,
      kind: METADATA_KIND,
      schema: METADATA_SCHEMA,
      version,
      exportedAt: now,
      albums: exportedAlbums,
      photos: rows,
    },
    counts: { photos: rows.length, favorites, tags: tagSet.size, albums: exportedAlbums.length },
  };
}

/** 解析并校验元数据文件，返回净化后的结构 */
export function parseMetadata(text: string): { ok: true; file: MetadataFile } | { ok: false; error: string } {
  let raw: any;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: '文件不是有效的 JSON，请选择由 Keepsake 导出的整理信息文件' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: '文件内容格式不正确' };
  }
  if (raw.kind !== METADATA_KIND || !METADATA_LEGACY_APPS.includes(raw.app)) {
    return { ok: false, error: '这不是 Keepsake 导出的整理信息文件' };
  }
  if (typeof raw.schema !== 'number' || !Number.isFinite(raw.schema) || raw.schema < 1) {
    return { ok: false, error: '文件缺少版本信息，无法识别' };
  }
  if (raw.schema > METADATA_SCHEMA) {
    return { ok: false, error: '该文件来自更新版本的 Keepsake，请先更新应用后再导入' };
  }

  const albums: ExportedAlbum[] = [];
  const seenAlbumIds = new Set<string>();
  if (Array.isArray(raw.albums)) {
    for (const a of raw.albums) {
      if (!a || typeof a !== 'object') continue;
      const name = typeof a.name === 'string' ? a.name.trim().slice(0, 40) : '';
      if (!name) continue;
      let id = typeof a.id === 'string' && a.id ? a.id : '';
      if (!id || seenAlbumIds.has(id)) id = `legacy-${albums.length}-${defaultGenId()}`;
      if (albums.filter((x) => x.name === name).length >= 1) continue; // 同名相册只取第一条
      seenAlbumIds.add(id);
      const row: ExportedAlbum = {
        id,
        name,
        createdAt: Number.isFinite(a.createdAt) ? Number(a.createdAt) : Date.now(),
        updatedAt: Number.isFinite(a.updatedAt) ? Number(a.updatedAt) : Date.now(),
        order: Number.isFinite(a.order) ? Number(a.order) : albums.length + 1,
      };
      if (typeof a.coverHash === 'string' && a.coverHash) row.coverHash = a.coverHash;
      albums.push(row);
    }
  }

  const photos: ExportedPhotoMeta[] = [];
  const seenHash = new Set<string>();
  if (Array.isArray(raw.photos)) {
    for (const p of raw.photos) {
      if (!p || typeof p !== 'object' || typeof p.hash !== 'string' || !p.hash) continue;
      if (seenHash.has(p.hash)) continue;
      seenHash.add(p.hash);
      const row: ExportedPhotoMeta = { hash: p.hash };
      if (typeof p.fileName === 'string' && p.fileName) row.fileName = p.fileName.slice(0, 260);
      if (Number.isFinite(p.size) && Number(p.size) >= 0) row.size = Number(p.size);
      if (p.favorite === true) row.favorite = true;
      const tags = cleanTags(p.tags);
      if (tags.length) row.tags = tags;
      if (Array.isArray(p.albumIds)) {
        const ids = [...new Set(p.albumIds.filter((x: unknown): x is string => typeof x === 'string' && !!x))] as string[];
        if (ids.length) row.albumIds = ids;
      }
      if (Number.isFinite(p.lastViewedAt) && Number(p.lastViewedAt) > 0) row.lastViewedAt = Number(p.lastViewedAt);
      if (Number.isFinite(p.viewCount) && Number(p.viewCount) > 0) row.viewCount = Math.floor(Number(p.viewCount));
      photos.push(row);
    }
  }

  if (!albums.length && !photos.length) {
    return { ok: false, error: '文件中没有可恢复的相册、收藏或标签信息' };
  }

  return {
    ok: true,
    file: {
      app: METADATA_APP,
      kind: METADATA_KIND,
      schema: raw.schema,
      version: typeof raw.version === 'string' ? raw.version : '',
      exportedAt: Number.isFinite(raw.exportedAt) ? Number(raw.exportedAt) : 0,
      albums,
      photos,
    },
  };
}

/** 在同指纹的多张照片中挑选要回填的目标：优先同名同大小，其次同名，再次非回收站中的第一张 */
function pickTarget(rec: ExportedPhotoMeta, candidates: Photo[]): Photo {
  if (rec.fileName) {
    const same = candidates.find((p) => p.fileName === rec.fileName && (rec.size == null || p.size === rec.size));
    if (same) return same;
    const byName = candidates.find((p) => p.fileName === rec.fileName);
    if (byName) return byName;
  }
  return candidates[0];
}

/**
 * 生成导入计划（纯函数，不写库）：
 * - 相册：先按 id、再按同名复用已有相册，否则新建；
 * - 照片：按指纹匹配，收藏 / 标签 / 相册关联取并集，浏览记录取较大值；
 * - 只增不减，不修改未在文件中的照片。
 */
export function planMetadataImport(
  file: MetadataFile,
  photos: Photo[],
  albums: Album[],
  opts: { now?: number; genId?: () => string } = {},
): ImportPlan {
  const now = opts.now ?? Date.now();
  const genId = opts.genId ?? defaultGenId;
  const warnings: string[] = [];
  const summary: ImportSummary = { ...EMPTY_IMPORT_SUMMARY };
  const albumsToPut = new Map<string, Album>();

  const active = photos.filter((p) => !p.deletedAt && p.status !== 'error' && p.hash);
  const byHash = new Map<string, Photo[]>();
  for (const p of active) {
    const arr = byHash.get(p.hash);
    if (arr) arr.push(p);
    else byHash.set(p.hash, [p]);
  }

  // 1) 相册映射与新建
  const allAlbums = albums.map((a) => ({ ...a }));
  const albumById = new Map(allAlbums.map((a) => [a.id, a] as const));
  const albumByName = new Map(allAlbums.map((a) => [a.name, a] as const));
  const albumMap: Record<string, string> = {};
  let nextOrder = allAlbums.reduce((m, a) => Math.max(m, a.order || 0), 0) + 1;

  for (const ea of file.albums) {
    let target = albumById.get(ea.id) || albumByName.get(ea.name);
    if (!target) {
      const id = albumById.has(ea.id) ? genId() : ea.id || genId();
      target = {
        id,
        name: ea.name,
        createdAt: ea.createdAt || now,
        updatedAt: now,
        order: nextOrder++,
      };
      albumById.set(target.id, target);
      albumByName.set(target.name, target);
      allAlbums.push(target);
      albumsToPut.set(target.id, target);
      summary.albumsCreated++;
    } else {
      summary.albumsMatched++;
    }
    albumMap[ea.id] = target.id;
  }

  // 2) 照片记录回填
  let missingAlbumRefs = 0;
  const touched = new Set<string>();
  const planPatches = new Map<string, PhotoMetaPatch>();
  for (const rec of file.photos) {
    const candidates = byHash.get(rec.hash);
    if (!candidates || !candidates.length) {
      summary.unmatchedPhotos++;
      continue;
    }
    if (touched.has(rec.hash)) continue;
    touched.add(rec.hash);
    summary.matchedPhotos++;
    const target = pickTarget(rec, candidates);
    const patch: PhotoMetaPatch = {};

    if (rec.favorite && !target.favorite) {
      patch.favorite = true;
      target.favorite = true;
      summary.favoritesAdded++;
    }

    if (rec.tags?.length) {
      const merged = [...target.tags];
      let added = 0;
      for (const t of rec.tags) {
        if (!merged.includes(t)) {
          merged.push(t);
          added++;
        }
      }
      if (added) {
        patch.tags = merged;
        target.tags = merged;
        summary.tagsAdded += added;
      }
    }

    if (rec.albumIds?.length) {
      const mapped = [...new Set(rec.albumIds.map((id) => albumMap[id]).filter((x): x is string => !!x))];
      missingAlbumRefs += rec.albumIds.length - rec.albumIds.filter((id) => albumMap[id]).length;
      const merged = [...target.albumIds];
      let added = 0;
      for (const id of mapped) {
        if (!merged.includes(id)) {
          merged.push(id);
          added++;
        }
      }
      if (added) {
        patch.albumIds = merged;
        target.albumIds = merged;
        summary.albumLinksAdded += added;
      }
    }

    let viewsChanged = false;
    if (rec.lastViewedAt && rec.lastViewedAt > (target.lastViewedAt || 0)) {
      patch.lastViewedAt = rec.lastViewedAt;
      target.lastViewedAt = rec.lastViewedAt;
      viewsChanged = true;
    }
    if ((rec.viewCount || 0) > (target.viewCount || 0)) {
      patch.viewCount = rec.viewCount;
      target.viewCount = rec.viewCount;
      viewsChanged = true;
    }
    if (viewsChanged) summary.viewsUpdated++;

    if (Object.keys(patch).length) {
      const existing = planPatches.get(target.id);
      if (existing) Object.assign(existing, patch);
      else planPatches.set(target.id, { ...patch });
    }
  }

  // 3) 相册封面：按 coverHash 找回匹配照片
  for (const ea of file.albums) {
    if (!ea.coverHash) continue;
    const albumId = albumMap[ea.id];
    const album = albumId ? albumById.get(albumId) : undefined;
    if (!album || album.coverPhotoId) continue;
    const candidates = byHash.get(ea.coverHash);
    if (!candidates?.length) continue;
    const cover = candidates[0];
    const next: Album = { ...album, coverPhotoId: cover.id, updatedAt: now };
    albumById.set(next.id, next);
    albumsToPut.set(next.id, next);
  }

  if (missingAlbumRefs > 0) {
    warnings.push(`文件中有 ${missingAlbumRefs} 处相册引用在文件里找不到对应相册，已忽略`);
  }

  // 回填更新后的相册对象：新建但未改动的也要写入；已存在仅更新封面的写入
  const finalAlbums: Album[] = [];
  for (const a of albumsToPut.values()) {
    // 去掉多余字段（Photo 类型之外的），只保留 Album 字段
    finalAlbums.push({
      id: a.id,
      name: a.name,
      ...(a.coverPhotoId ? { coverPhotoId: a.coverPhotoId } : {}),
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
      order: a.order,
    });
  }

  return {
    albumsToPut: finalAlbums,
    photoPatches: [...planPatches.entries()].map(([id, patch]) => ({ id, patch })),
    summary,
    warnings,
  };
}
