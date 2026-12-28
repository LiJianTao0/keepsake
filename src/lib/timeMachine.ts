import type { Photo } from '../types';

export const DAY_MS = 86400000;

/**
 * 时光机权重：排除 30 天内浏览过的（权重 0）；
 * 否则 1 + min(距上次浏览天数 / 30, 12)；从未看过权重最高（13）。
 */
export function timeMachineWeight(p: Photo, now: number): number {
  if (p.lastViewedAt == null) return 13;
  const days = (now - p.lastViewedAt) / DAY_MS;
  if (days < 30) return 0;
  return 1 + Math.min(days / 30, 12);
}

/**
 * 加权随机抽取一张。若所有照片都在 30 天内看过，退化为全库均匀随机。
 * excludeId 用于“再来一张”避免连续重复。
 */
export function pickTimeMachine(
  photos: Photo[],
  now: number,
  excludeId?: string,
  rng: () => number = Math.random,
): Photo | null {
  const pool = photos.filter((p) => !p.deletedAt && p.status !== 'missing' && p.status !== 'error');
  if (!pool.length) return null;
  const withoutLast = excludeId ? pool.filter((p) => p.id !== excludeId) : pool;
  const candidates = withoutLast.length ? withoutLast : pool;

  let weighted = candidates
    .map((p) => ({ p, w: timeMachineWeight(p, now) }))
    .filter((x) => x.w > 0);
  if (!weighted.length) weighted = candidates.map((p) => ({ p, w: 1 }));

  const total = weighted.reduce((s, x) => s + x.w, 0);
  let r = rng() * total;
  for (const x of weighted) {
    r -= x.w;
    if (r <= 0) return x.p;
  }
  return weighted[weighted.length - 1].p;
}
