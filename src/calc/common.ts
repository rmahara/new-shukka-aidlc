import { D, type Dec } from './decimalContext.ts';
import { parseDecimal } from './parseDecimal.ts';

export const CATEGORY_NAMES: Readonly<Record<number, string>> = {
  1: 'セメント',
  2: '混和材',
  3: '水',
  4: '細骨材',
  5: '粗骨材',
  6: '混和剤',
};

export const CATEGORY_CEMENT = 1;
export const CATEGORY_ADMIXTURE = 2;
export const CATEGORY_WATER = 3;
export const CATEGORIES: readonly number[] = [1, 2, 3, 4, 5, 6];

const ONE = new D(1);
const PERCENT = new D('0.01'); // ÷ 100 は、0.01 を掛けるのと同じ結果（10 進の位取りだけ）で、速い
const FACTOR_CACHE_LIMIT = 256;
const factorCache = new Map<string, Dec>();

/** 表面水率（文字。空欄は 0。BR20.3）から、補正の係数 1 + 率 ÷ 100 を作る。同じ率は、覚えて使い回す。 */
export function surfaceFactor(rateText: string | null | undefined): Dec {
  if (rateText === null || rateText === undefined) return ONE; // 0 × 0.01 ＋ 1 ＝ 1
  const cached = factorCache.get(rateText);
  if (cached !== undefined) return cached;
  const factor = parseDecimal(rateText).times(PERCENT).plus(1);
  if (factorCache.size >= FACTOR_CACHE_LIMIT) factorCache.clear();
  factorCache.set(rateText, factor);
  return factor;
}

/** 区分 4・5 だけが骨材（表面水の補正の対象。計の行を持つ）。 */
export function isAggregate(category: number): boolean {
  return category === 4 || category === 5;
}

/** ビン番号の昇順に並べた写しを返す（入力は書き換えない。BR20.6）。 */
export function sortByBin<T extends { readonly binNumber: number }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => a.binNumber - b.binNumber);
}

/** 値のあるものだけの合計。どれも空欄なら null（BR20.3）。 */
export function sumPresent(values: readonly (Dec | null)[]): Dec | null {
  const present = values.filter((v): v is Dec => v !== null);
  const [first, ...rest] = present;
  if (first === undefined) return null;
  return rest.reduce((total, v) => total.plus(v), first);
}

/** 0 より大きい値だけを「正」とする。null・0 以下は null（BR20.5）。 */
export function positiveOrNull(value: Dec | null): Dec | null {
  return value !== null && value.gt(0) ? value : null;
}
