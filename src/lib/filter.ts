import type { Album, Photo } from '../types';
import { endOfDay, startOfDay } from './format';

export interface FilterCriteria {
  q?: string;
  favorite?: boolean;
  tag?: string | null;
  albumId?: string | null;
  /** 起始日期（含当天） */
  from?: number | null;
  /** 结束日期（含当天） */
  to?: number | null;
}

export function sortByDateDesc(photos: Photo[]): Photo[] {
  return [...photos].sort(
    (a, b) => b.dateTaken - a.dateTaken || b.dateAdded - a.dateAdded || (a.id < b.id ? 1 : -1),
  );
}

export function activePhotos(photos: Photo[]): Photo[] {
  return photos.filter((p) => !p.deletedAt);
}

/** 搜索 / 筛选（纯函数，内存过滤） */
export function filterPhotos(
  photos: Photo[],
  c: FilterCriteria,
  albums: Album[],
  opts: { includeDeleted?: boolean } = {},
): Photo[] {
  const q = (c.q || '').trim().toLowerCase();
  const tokens = q.split(/\s+/).filter(Boolean);
  const albumNames = new Map<string, string>();
  for (const a of albums) albumNames.set(a.id, a.name.toLowerCase());
  const from = c.from != null ? startOfDay(c.from) : null;
  const to = c.to != null ? endOfDay(c.to) : null;

  const out = photos.filter((p) => {
    if (!opts.includeDeleted && p.deletedAt) return false;
    if (c.favorite && !p.favorite) return false;
    if (c.tag && !p.tags.includes(c.tag)) return false;
    if (c.albumId && !p.albumIds.includes(c.albumId)) return false;
    if (from != null && p.dateTaken < from) return false;
    if (to != null && p.dateTaken > to) return false;
    if (tokens.length) {
      const hay: string[] = [p.fileName.toLowerCase(), ...p.tags.map((t) => t.toLowerCase())];
      for (const id of p.albumIds) {
        const n = albumNames.get(id);
        if (n) hay.push(n);
      }
      if (!tokens.every((tk) => hay.some((h) => h.includes(tk)))) return false;
    }
    return true;
  });
  return sortByDateDesc(out);
}

/** 那年今日：本地日期月/日与今天相同的历年纪录（2 月 29 日只在闰年匹配） */
export function onThisDay(photos: Photo[], now = Date.now()): Photo[] {
  const today = new Date(now);
  const m = today.getMonth() + 1;
  const d = today.getDate();
  return sortByDateDesc(
    photos.filter((p) => {
      if (p.deletedAt) return false;
      const dt = new Date(p.dateTaken);
      return dt.getMonth() + 1 === m && dt.getDate() === d;
    }),
  );
}

/** 汇总全部标签及数量（按数量降序、同数按名称） */
export function collectTags(photos: Photo[]): { tag: string; count: number }[] {
  const map = new Map<string, number>();
  for (const p of photos) {
    if (p.deletedAt) continue;
    for (const t of p.tags) map.set(t, (map.get(t) || 0) + 1);
  }
  return [...map.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'zh-CN'));
}

/** 精确重复组：同一 hash 的未删除记录 ≥ 2 条 */
export function duplicateGroups(photos: Photo[]): Photo[][] {
  const map = new Map<string, Photo[]>();
  for (const p of photos) {
    if (p.deletedAt || !p.hash) continue;
    const list = map.get(p.hash);
    if (list) list.push(p);
    else map.set(p.hash, [p]);
  }
  return [...map.values()].filter((g) => g.length >= 2).map((g) => sortByDateDesc(g));
}
