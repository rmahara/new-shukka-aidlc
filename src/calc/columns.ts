import { CATEGORIES, sortByBin } from './common.ts';
import { failure, success } from './outcome.ts';
import type { CalculationOutcome, ColumnAssignment, ColumnBin } from './types.ts';
import { validateColumns } from './validateOps.ts';

/** 区分ごとの列の数（BR22.1）。セメント 1・混和材 2・水 1・細骨材 3・粗骨材 3・混和剤 3。 */
export const COLUMN_COUNTS: Readonly<Record<number, number>> = {
  1: 1,
  2: 2,
  3: 1,
  4: 3,
  5: 3,
  6: 3,
};

const OVER_COLUMNS_REASON = '列数を超えています';

/** 検査済みのビンを列へ割り当てる（BR22.1・BR22.2）。納入書の計算も、これを使う。 */
export function placeBins(bins: readonly ColumnBin[]): ColumnAssignment {
  const perCategory = CATEGORIES.map((category) => {
    const inCategory = bins.filter((b) => b.category === category);
    // 配合に使うビンが先、動荷重だけのビンが後。それぞれビン番号順。
    const ordered = [
      ...sortByBin(inCategory.filter((b) => b.usedInMix)),
      ...sortByBin(inCategory.filter((b) => !b.usedInMix)),
    ];
    const columns = COLUMN_COUNTS[category] ?? 0;
    return {
      placements: ordered
        .slice(0, columns)
        .map((b, i) => ({ binNumber: b.binNumber, category, slot: i + 1 })),
      unplaced: ordered
        .slice(columns)
        .map((b) => ({ binNumber: b.binNumber, reason: OVER_COLUMNS_REASON })),
    };
  });
  return {
    placements: perCategory.flatMap((p) => p.placements),
    unplaced: perCategory.flatMap((p) => p.unplaced),
  };
}

/** 列の割り当て（BR22）。呼ぶ側は、placements に入ったビンだけを、順算・判定・逆算に渡す（BR22.4）。 */
export function assignColumns(bins: readonly ColumnBin[]): CalculationOutcome<ColumnAssignment> {
  const invalid = validateColumns(bins);
  if (invalid.length > 0) return failure(invalid);
  return success(placeBins(bins));
}
