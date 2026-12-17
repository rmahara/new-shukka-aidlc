import {
  checkDecimalText,
  MAX_DECIMAL_CHARS,
  MAX_SIGNIFICANT_DIGITS,
  parseDecimal,
} from './parseDecimal.ts';
import type { Problem } from './types.ts';

// 操作に共通の入力の検査（BR20.4・NFR8.21）。Problem をすべて集める。
// 失敗の文は固定の文だけで、入力の値を含めない（場所は field で示す。NFR8.22）。

/** 1 回の呼び出しで受け取る量の上限（NFR8.21）。 */
export const LIMITS = {
  bins: 13,
  batches: 200,
  slips: 200,
  mixNameChars: 200,
} as const;

export const MESSAGES = {
  notObject: '入力の形が正しくありません。',
  notArray: '一覧の形が正しくありません。',
  notString: '文字で指定してください。',
  required: '値を指定してください。',
  format: `数値の書き方が正しくありません。半角の数字と小数点だけで書いてください（指数表記・先頭の + や不要な 0 は使えません）。`,
  length: `数値の文字が長すぎます（${MAX_DECIMAL_CHARS} 文字まで）。`,
  digits: `数値の桁数が多すぎます（有効数字 ${MAX_SIGNIFICANT_DIGITS} 桁まで）。`,
  negative: '0 以上の数値にしてください。',
  ratio: '0 以上 100 以下の数値にしてください。',
  duplicateBin: 'ビン番号が重複しています。',
  notBoolean: '真偽で指定してください。',
} as const;

export interface Collector {
  readonly problems: Problem[];
  add(field: string, message: string): void;
}

/** 問題を集める入れ物（検査の間だけ使う局所の状態）。 */
export function newCollector(): Collector {
  const problems: Problem[] = [];
  return {
    problems,
    add(field, message) {
      problems.push({ field, message });
    },
  };
}

export type Row = Readonly<Record<string, unknown>>;

export function isRow(value: unknown): value is Row {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function intRangeMessage(min: number, max: number): string {
  return `${min} 以上 ${max} 以下の整数にしてください。`;
}

/** 整数の範囲の検査。合格なら true。 */
export function checkInt(
  c: Collector,
  value: unknown,
  field: string,
  min: number,
  max: number,
): boolean {
  if (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max)
    return true;
  c.add(field, intRangeMessage(min, max));
  return false;
}

export type DecimalRule = 'any' | 'nonNegative' | 'ratio';

const NONZERO_DIGIT = /[1-9]/;

/** 10 進の文字の検査（段階②③）。null・undefined は空欄で、required のときだけ誤り。 */
export function checkDecimal(
  c: Collector,
  value: unknown,
  field: string,
  rule: DecimalRule,
  required = false,
): void {
  if (value === null || value === undefined) {
    if (required) c.add(field, MESSAGES.required);
    return;
  }
  if (typeof value !== 'string') {
    c.add(field, MESSAGES.format);
    return;
  }
  const check = checkDecimalText(value);
  if (check !== 'ok') {
    c.add(field, MESSAGES[check]); // 書式の誤りは、その項目の③を飛ばす
    return;
  }
  if (rule === 'any') return;
  // 符号は文字で調べる（10 進への変換を避けて速くする。-0 は 0 なので、マイナスではない）。
  if (value.startsWith('-') && NONZERO_DIGIT.test(value)) {
    c.add(field, rule === 'ratio' ? MESSAGES.ratio : MESSAGES.negative);
    return;
  }
  if (rule === 'ratio' && parseDecimal(value).gt(100)) c.add(field, MESSAGES.ratio);
}

/** 段階①: 一覧の形と、量の上限。上限を超えたら、中身を読まない。 */
export function checkList(
  c: Collector,
  value: unknown,
  field: string,
  max: number,
): readonly unknown[] | null {
  if (!Array.isArray(value)) {
    c.add(field, MESSAGES.notArray);
    return null;
  }
  if (value.length > max) {
    c.add(field, `件数が多すぎます（${max} 件まで）。`);
    return null;
  }
  return value;
}

export interface BinShape {
  readonly category: boolean;
  readonly decimalPlaces: boolean;
}

/** ビン 1 つの共通の項目。binNumber が使える値（重複の検査の対象）なら、その値を返す。 */
export function checkBinRow(
  c: Collector,
  bin: unknown,
  field: string,
  shape: BinShape,
): number | null {
  if (!isRow(bin)) {
    c.add(field, MESSAGES.notObject);
    return null;
  }
  const binOk = checkInt(c, bin['binNumber'], `${field}.binNumber`, 1, LIMITS.bins);
  if (shape.category) checkInt(c, bin['category'], `${field}.category`, 1, 6);
  if (shape.decimalPlaces) checkInt(c, bin['decimalPlaces'], `${field}.decimalPlaces`, 0, 4);
  return binOk ? (bin['binNumber'] as number) : null;
}

/** ビン番号の重複を、後に出てきた側の場所に集める。 */
export function checkDuplicateBins(
  c: Collector,
  numbers: readonly (number | null)[],
  fieldOf: (index: number) => string,
): void {
  const seen = new Set<number>();
  numbers.forEach((n, i) => {
    if (n === null) return;
    if (seen.has(n)) c.add(fieldOf(i), MESSAGES.duplicateBin);
    seen.add(n);
  });
}

/** ビンの一覧の共通の検査（上限の検査のあと）。使えたビン番号の並びを返す。 */
export function checkBins(
  c: Collector,
  list: readonly unknown[],
  field: string,
  shape: BinShape,
  extra?: (bin: Row, binField: string) => void,
): readonly (number | null)[] {
  const numbers = list.map((bin, i) => {
    const binField = `${field}[${i}]`;
    const n = checkBinRow(c, bin, binField, shape);
    if (extra !== undefined && isRow(bin)) extra(bin, binField);
    return n;
  });
  checkDuplicateBins(c, numbers, (i) => `${field}[${i}].binNumber`);
  return numbers;
}

/** 入力の最上位が、オブジェクトかを調べる。 */
export function checkRoot(c: Collector, input: unknown): Row | null {
  if (!isRow(input)) {
    c.add('input', MESSAGES.notObject);
    return null;
  }
  return input;
}
