import Dexie, { type Table } from 'dexie';
import type { Album, DirRecord, Photo, Prefs } from '../types';

export interface MetaRow {
  key: string;
  value: any;
}
export interface BlobRow {
  key: string;
  blob: Blob;
  size: number;
}

export class LumaDB extends Dexie {
  photos!: Table<Photo, string>;
  dirs!: Table<DirRecord, string>;
  albums!: Table<Album, string>;
  meta!: Table<MetaRow, string>;
  blobs!: Table<BlobRow, string>;

  constructor(name = 'luma') {
    super(name);
    this.version(1).stores({
      photos: 'id, dateTaken, *tags, *albumIds, dirId, hash, deletedAt, missingAt, status, &[dirId+relPath]',
      dirs: 'id, addedAt',
      albums: 'id, name',
      meta: 'key',
      blobs: 'key',
    });
  }
}

export const db = new LumaDB();

export const DEFAULT_PREFS: Prefs = {
  theme: 'system',
  glass: 'std',
  palette: 'obsidian',
  liquid: false,
  motion: true,
  gridDensity: 'comfy',
  slideshowSec: 5,
  saveSpace: false,
  tipsSeen: [],
  tipsDisabled: false,
};

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  try {
    const row = await db.meta.get(key);
    return row ? (row.value as T) : fallback;
  } catch {
    return fallback;
  }
}

export async function setMeta(key: string, value: any): Promise<void> {
  await db.meta.put({ key, value });
}

export async function loadPrefs(): Promise<Prefs> {
  const saved = await getMeta<Partial<Prefs> | null>('prefs', null);
  const merged = { ...DEFAULT_PREFS, ...(saved || {}) };
  // 兼容更早独立存储的键
  const theme = await getMeta<Prefs['theme'] | null>('theme', null);
  if (theme && !saved?.theme) merged.theme = theme;
  // 兼容旧版本存档：缺失或非法的外观字段回退到默认值
  if (!merged.palette || !['obsidian', 'aurora', 'sunset', 'ocean', 'sakura', 'forest', 'mono'].includes(merged.palette)) {
    merged.palette = DEFAULT_PREFS.palette;
  }
  merged.liquid = !!merged.liquid;
  if (merged.gridDensity !== 'comfy' && merged.gridDensity !== 'compact') merged.gridDensity = DEFAULT_PREFS.gridDensity;
  if (merged.slideshowSec !== 3 && merged.slideshowSec !== 5 && merged.slideshowSec !== 8) merged.slideshowSec = DEFAULT_PREFS.slideshowSec;
  if (merged.glass !== 'clear' && merged.glass !== 'std' && merged.glass !== 'frost') merged.glass = DEFAULT_PREFS.glass;
  if (merged.theme !== 'system' && merged.theme !== 'light' && merged.theme !== 'dark') merged.theme = DEFAULT_PREFS.theme;
  return merged;
}

export async function savePrefs(prefs: Prefs): Promise<void> {
  await setMeta('prefs', prefs);
}

export function uuid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
