import Decimal from 'decimal.js';
import { ReportCalcProblem, ReportStageError } from './errors.ts';

// u7 の 10 進の部品。decimal.js を読み込む唯一のファイル（structure.test.ts が確かめる）。
// 設定は u2 の `D` と同じ（精度 28 桁・0 から遠ざかる向きの丸め）。全体の Decimal の設定は読まない・書かない。
export const D = Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

/** u2 の入力の約束と同じ範囲の形（整数部・小数部とも 40 桁まで）。壊れた値を decimal.js に渡さない。 */
const DECIMAL_SHAPE = /^-?\d{1,40}(\.\d{1,40})?$/;
const NONZERO_DIGIT = /[1-9]/;
const BROKEN_MESSAGE = '数値の書き方が正しくありません。';

function checked(text: string, field: string, stage: 'sum' | 'round'): void {
  if (typeof text !== 'string' || !DECIMAL_SHAPE.test(text)) {
    // 値は、文にも例外にも入れない（field は呼び出し側が付ける名前だけ）。
    throw new ReportCalcProblem(stage, [{ field, message: BROKEN_MESSAGE }]);
  }
}

/** 10 進の足し算（丸めない）。空欄（null）は飛ばし、1 つも値がなければ null。指数表記にしない。 */
export function sumDecimals(values: readonly (string | null)[], field: string): string | null {
  const present = values.filter((v): v is string => v !== null);
  if (present.length === 0) return null;
  for (const value of present) checked(value, field, 'sum');
  try {
    return present.reduce((total, v) => total.plus(new D(v)), new D(0)).toFixed();
  } catch {
    throw new ReportStageError('sum');
  }
}

/** 0 から遠ざかる向きで、指定の桁（0〜5）の固定桁の文字にする。-0 は 0。桁区切りなし・末尾の 0 を残す。 */
export function roundFixed(text: string, digits: number, field: string): string {
  checked(text, field, 'round');
  try {
    const fixed = new D(text).toFixed(digits, D.ROUND_HALF_UP);
    return fixed.startsWith('-') && !NONZERO_DIGIT.test(fixed) ? fixed.slice(1) : fixed;
  } catch {
    throw new ReportStageError('round');
  }
}
