import type { Photo } from '../types';

/** 保留建议：优先后分辨率（像素更多）→ 文件更大 → 拍摄时间更早 */
export function suggestKeepId(group: Photo[]): string | null {
  if (!group.length) return null;
  const sorted = [...group].sort(
    (a, b) =>
      b.width * b.height - a.width * a.height ||
      b.size - a.size ||
      a.dateTaken - b.dateTaken ||
      a.id.localeCompare(b.id),
  );
  return sorted[0].id;
}

export function removableCount(group: Photo[], keepId: string): number {
  return group.filter((p) => p.id !== keepId).length;
}
