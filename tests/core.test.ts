import { describe, expect, it } from 'vitest';
import type { Album, Photo } from '../src/types';
import { computeHash, previewKeyFor, thumbKeyFor } from '../src/lib/hash';
import {
  activePhotos,
  collectTags,
  duplicateGroups,
  filterPhotos,
  onThisDay,
  sortByDateDesc,
} from '../src/lib/filter';
import { DAY_MS, pickTimeMachine, timeMachineWeight } from '../src/lib/timeMachine';
import { removableCount, suggestKeepId } from '../src/lib/duplicates';
import { DAILY_TIPS, dailyTip } from '../src/lib/tips';
import { formatBytes, relativeDayLabel, trashDaysLeft } from '../src/lib/format';

function photo(over: Partial<Photo> = {}): Photo {
  return {
    id: 'p' + Math.random().toString(36).slice(2, 8),
    source: 'import',
    hash: 'h' + Math.random().toString(36).slice(2, 10),
    fileName: 'a.jpg',
    mime: 'image/jpeg',
    size: 1000,
    width: 1000,
    height: 800,
    dateTaken: new Date(2024, 4, 1).getTime(),
    dateAdded: new Date(2025, 0, 1).getTime(),
    favorite: false,
    albumIds: [],
    tags: [],
    status: 'ready',
    ...over,
  };
}

describe('指纹', () => {
  it('同一内容得到同一指纹，不同内容指纹不同', async () => {
    const a = await computeHash(new Blob(['hello luma']));
    const b = await computeHash(new Blob(['hello luma']));
    const c = await computeHash(new Blob(['hello luma!']));
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('大于 128KB 的文件只取首尾各 64KB，中间变化不改变指纹，尾部变化会改变', async () => {
    const head = new Uint8Array(64 * 1024).fill(1);
    const tail = new Uint8Array(64 * 1024).fill(2);
    const mid = new Uint8Array(64 * 1024).fill(3);
    const a = await computeHash(new Blob([head, mid, tail]));
    const b = await computeHash(new Blob([head, new Uint8Array(64 * 1024).fill(9), tail]));
    const c = await computeHash(
      new Blob([new Uint8Array(64 * 1024).fill(1), mid, new Uint8Array(64 * 1024).fill(0)]),
    );
    const short = await computeHash(new Blob([head, mid])); // 恰好 128KB 走全量
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(short).not.toBe(a);
  });

  it('缩略图与预览 key 遵循约定命名', () => {
    expect(thumbKeyFor('abc', 'image/jpeg')).toBe('thumbs/abc.jpg');
    expect(thumbKeyFor('abc', 'image/png')).toBe('thumbs/abc.png');
    expect(thumbKeyFor('abc', 'image/webp')).toBe('thumbs/abc.webp');
    expect(thumbKeyFor('abc', 'image/heic')).toBe('thumbs/abc.webp');
    expect(previewKeyFor('abc')).toBe('previews/abc.jpg');
  });
});

describe('筛选与分组', () => {
  const albums: Album[] = [
    { id: 'a1', name: '2024 春天', createdAt: 0, updatedAt: 0, order: 0 },
    { id: 'a2', name: '海边', createdAt: 0, updatedAt: 0, order: 1 },
  ];
  const p1 = photo({
    id: 'p1',
    fileName: 'City-01.JPG',
    dateTaken: new Date(2024, 4, 3).getTime(),
    tags: ['风景', 'city'],
    albumIds: ['a1'],
    favorite: true,
  });
  const p2 = photo({
    id: 'p2',
    fileName: 'beach.jpg',
    dateTaken: new Date(2024, 4, 1).getTime(),
    tags: ['海边'],
    albumIds: ['a1', 'a2'],
  });
  const p3 = photo({
    id: 'p3',
    fileName: 'city-night.jpg',
    dateTaken: new Date(2024, 5, 1).getTime(),
    tags: [],
    albumIds: [],
  });
  const p4 = photo({ id: 'p4', fileName: 'deleted.jpg', deletedAt: 1 });
  const all = [p1, p2, p3, p4];

  it('未删除记录与时间倒序', () => {
    expect(activePhotos(all).map((p) => p.id)).not.toContain('p4');
    expect(sortByDateDesc([p2, p3, p1]).map((p) => p.id)).toEqual(['p3', 'p1', 'p2']);
  });

  it('关键词可命中文件名、标签与相册名，多词为 AND', () => {
    expect(filterPhotos(all, { q: 'city' }, albums).map((p) => p.id)).toEqual(['p3', 'p1']);
    expect(filterPhotos(all, { q: 'city 风景' }, albums).map((p) => p.id)).toEqual(['p1']);
    expect(filterPhotos(all, { q: '春天' }, albums).map((p) => p.id)).toEqual(['p1', 'p2']);
    expect(filterPhotos(all, { q: 'no-such' }, albums)).toEqual([]);
  });

  it('收藏 / 标签 / 相册 / 日期范围筛选可叠加', () => {
    expect(filterPhotos(all, { favorite: true }, albums).map((p) => p.id)).toEqual(['p1']);
    expect(filterPhotos(all, { tag: '海边' }, albums).map((p) => p.id)).toEqual(['p2']);
    expect(filterPhotos(all, { albumId: 'a2' }, albums).map((p) => p.id)).toEqual(['p2']);
    const may = new Date(2024, 4, 10).getTime();
    expect(filterPhotos(all, { from: new Date(2024, 4, 1).getTime(), to: may }, albums).map((p) => p.id)).toEqual([
      'p1',
      'p2',
    ]);
    expect(filterPhotos(all, { favorite: true, tag: 'city' }, albums).map((p) => p.id)).toEqual(['p1']);
  });

  it('那年今日只匹配月日相同且未删除的记录', () => {
    const now = new Date(2024, 4, 1, 12).getTime();
    expect(onThisDay(all, now).map((p) => p.id)).toEqual(['p2']);
  });

  it('标签汇总忽略已删除且按数量降序', () => {
    const tags = collectTags([
      ...all,
      photo({ id: 'p5', tags: ['风景'] }),
      photo({ id: 'p6', tags: ['风景'] }),
      photo({ id: 'p7', tags: ['city'] }),
      photo({ id: 'p8', tags: ['仅回收站可见'], deletedAt: 1 }),
    ]);
    expect(tags[0]).toEqual({ tag: '风景', count: 3 });
    expect(tags.find((t) => t.tag === 'city')?.count).toBe(2);
    expect(tags.find((t) => t.tag === '仅回收站可见')).toBeUndefined();
  });

  it('重复组按 hash 聚合且忽略已删除', () => {
    const a = photo({ id: 'a', hash: 'same' });
    const b = photo({ id: 'b', hash: 'same' });
    const c = photo({ id: 'c', hash: 'same', deletedAt: 1 });
    const d = photo({ id: 'd', hash: 'other' });
    const groups = duplicateGroups([a, b, c, d]);
    expect(groups).toHaveLength(1);
    expect(groups[0].map((p) => p.id).sort()).toEqual(['a', 'b']);
  });
});

describe('时光机', () => {
  const now = new Date(2025, 5, 1).getTime();
  const fresh = photo({ id: 'fresh', lastViewedAt: now - 5 * DAY_MS });
  const monthAgo = photo({ id: 'month', lastViewedAt: now - 31 * DAY_MS });
  const old = photo({ id: 'old', lastViewedAt: now - 400 * DAY_MS });
  const never = photo({ id: 'never' });
  const missing = photo({ id: 'missing', status: 'missing' });
  const deleted = photo({ id: 'deleted', deletedAt: now - DAY_MS });

  it('权重：30 天内为 0，从未看过最高（13），越久越高且封顶', () => {
    expect(timeMachineWeight(fresh, now)).toBe(0);
    expect(timeMachineWeight(never, now)).toBe(13);
    expect(timeMachineWeight(monthAgo, now)).toBeCloseTo(1 + 31 / 30, 5);
    expect(timeMachineWeight(old, now)).toBe(13);
  });

  it('只从未看过与 ≥30 天的池中抽取，排除删除与缺失', () => {
    const pool = [fresh, monthAgo, old, never, missing, deleted];
    for (const r of [0, 0.25, 0.5, 0.75, 0.999]) {
      const picked = pickTimeMachine(pool, now, undefined, () => r);
      expect(picked).not.toBeNull();
      expect(['month', 'old', 'never']).toContain(picked!.id);
    }
  });

  it('“再来一张”避开上一张；全部都在 30 天内看过时退化为全库随机', () => {
    for (const r of [0, 0.5, 0.999]) {
      const picked = pickTimeMachine([fresh, monthAgo], now, 'month', () => r);
      expect(picked?.id).toBe('fresh');
    }
    const fallback = pickTimeMachine([fresh, photo({ id: 'fresh2', lastViewedAt: now })], now, undefined, () => 0.5);
    expect(fallback).not.toBeNull();
    expect(pickTimeMachine([deleted], now)).toBeNull();
  });
});

describe('重复照片建议', () => {
  it('优先后分辨率、再大文件、再更早拍摄', () => {
    const a = photo({ id: 'sd', width: 4000, height: 3000, size: 900, dateTaken: 2 });
    const b = photo({ id: 'hd-mid', width: 4000, height: 3000, size: 800, dateTaken: 3 });
    const c = photo({ id: 'hd-small', width: 4000, height: 3000, size: 100, dateTaken: 1 });
    const d = photo({ id: 'low', width: 1000, height: 800, size: 5000, dateTaken: 0 });
    const group = [d, c, b, a];
    expect(suggestKeepId(group)).toBe('sd');
    expect(suggestKeepId([b, c])).toBe('hd-mid');
    expect(suggestKeepId([c, photo({ id: 'c2', width: 4000, height: 3000, size: 100, dateTaken: 5 })])).toBe(c.id);
    // 分辨率与大小都相同则取拍摄更早的；完全相同则按 id 稳定排序
    expect(suggestKeepId([photo({ id: 'z', width: 800, height: 600, size: 50, dateTaken: 9 }), photo({ id: 'a', width: 800, height: 600, size: 50, dateTaken: 2 })])).toBe('a');
    expect(suggestKeepId([photo({ id: 'same-b', width: 800, height: 600, size: 50, dateTaken: 2 }), photo({ id: 'same-a', width: 800, height: 600, size: 50, dateTaken: 2 })])).toBe('same-a');
    expect(suggestKeepId([])).toBeNull();
    expect(removableCount(group, 'sd')).toBe(3);
  });
});

describe('格式化与回收站', () => {
  it('剩余天数向上取整并在到期后为 0', () => {
    const now = 1_700_000_000_000;
    expect(trashDaysLeft(now, now)).toBe(30);
    expect(trashDaysLeft(now - 29.5 * 86400000, now)).toBe(1);
    expect(trashDaysLeft(now - 30 * 86400000, now)).toBe(0);
    expect(trashDaysLeft(now - 400 * 86400000, now)).toBe(0);
  });

  it('字节与相对日期显示', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.00 KB');
    expect(formatBytes(3.14 * 1024 * 1024)).toBe('3.14 MB');
    const now = new Date(2025, 5, 10, 9).getTime();
    expect(relativeDayLabel(new Date(2025, 5, 10, 1).getTime(), now)).toBe('今天');
    expect(relativeDayLabel(new Date(2025, 5, 9, 23).getTime(), now)).toBe('昨天');
    expect(relativeDayLabel(new Date(2025, 5, 8, 23).getTime(), now)).toBe('前天');
    expect(relativeDayLabel(new Date(2025, 5, 7, 23).getTime(), now)).toBeNull();
  });

  it('每日小贴士按日期确定轮换并有非空内容', () => {
    const n = DAILY_TIPS.length;
    expect(n).toBeGreaterThan(10);
    const d1 = new Date(2025, 0, 1, 23, 59);
    const d1b = new Date(2025, 0, 1, 0, 1);
    const d2 = new Date(2025, 0, 2, 12);
    expect(dailyTip(d1)).toBe(dailyTip(d1b));
    const set = new Set<string>();
    for (let i = 0; i < n; i++) set.add(DAILY_TIPS[i]);
    expect(set.size).toBe(n);
    for (let day = 0; day < n; day++) {
      const t = dailyTip(new Date(2025, 0, 1 + day, 12));
      expect(DAILY_TIPS).toContain(t);
    }
    expect(dailyTip(new Date(2025, 0, 1 + n, 12))).toBe(dailyTip(new Date(2025, 0, 1, 12)));
  });
});
