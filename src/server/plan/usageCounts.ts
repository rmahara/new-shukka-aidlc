import { USED_BY } from '../master/index.ts';
import type { UsedByCount } from '../master/index.ts';

export { USED_BY };
export type { UsedByCount };

/** 同じ種類の件数を足し合わせ、0 件を除く。順序は最初に現れた順。 */
export function mergeCounts(counts: readonly UsedByCount[]): UsedByCount[] {
  const sums = new Map<string, number>();
  for (const { usedBy, count } of counts) sums.set(usedBy, (sums.get(usedBy) ?? 0) + count);
  return [...sums.entries()].filter(([, n]) => n > 0).map(([usedBy, count]) => ({ usedBy, count }));
}

export function totalOf(counts: readonly UsedByCount[]): number {
  return counts.reduce((sum, c) => sum + c.count, 0);
}
