import Decimal from 'decimal.js';

// 10 進の文字の検査・先頭の 0 の直し・比較（NFR1.7・NFR1.8）。保存と読み出しは文字のまま（TEXT）で、
// number を通さない。比べるときだけ decimal.js の値にする。符号・指数・全角・カンマは受け付けない。
const DECIMAL_FORMAT = /^[0-9]+(\.[0-9]+)?$/;
const LEADING_ZEROS = /^0+(?=[0-9])/;
/** 受け付ける文字の長さと有効数字（u2 の C2 と同じ上限）。 */
export const MAX_DECIMAL_TEXT_LENGTH = 40;
export const MAX_DECIMAL_SIGNIFICANT_DIGITS = 28;

const Dec = Decimal.clone({ precision: MAX_DECIMAL_SIGNIFICANT_DIGITS });

function significantDigits(text: string): number {
  const dot = text.indexOf('.');
  const integerPart = dot < 0 ? text : text.slice(0, dot);
  const fraction = dot < 0 ? '' : text.slice(dot + 1);
  if (integerPart !== '0') return integerPart.length + fraction.length;
  return fraction.replace(/^0+/, '').length;
}

/**
 * 書式を確かめ、先頭の不要な 0 を直した文字を返す（`007` → `7`、`0.50` はそのまま）。
 * 受け付けない文字（空・符号・指数・全角・桁あふれ）は null。
 */
export function normalizeDecimalText(text: string): string | null {
  if (text.length > MAX_DECIMAL_TEXT_LENGTH + 4 || !DECIMAL_FORMAT.test(text)) return null;
  const normalized = text.replace(LEADING_ZEROS, '');
  if (normalized.length > MAX_DECIMAL_TEXT_LENGTH) return null;
  if (significantDigits(normalized) > MAX_DECIMAL_SIGNIFICANT_DIGITS) return null;
  return normalized;
}

/** 整数部の桁数と小数部の桁数を返す。書式に合わない文字は null。 */
export function decimalShape(
  text: string,
): { readonly integerDigits: number; readonly fractionDigits: number } | null {
  if (!DECIMAL_FORMAT.test(text)) return null;
  const dot = text.indexOf('.');
  return dot < 0
    ? { integerDigits: text.length, fractionDigits: 0 }
    : { integerDigits: dot, fractionDigits: text.length - dot - 1 };
}

function toDec(text: string): Decimal | null {
  const normalized = normalizeDecimalText(text);
  return normalized === null ? null : new Dec(normalized);
}

/**
 * 2 つの 10 進の文字が、数値として等しいか。`337` と `337.0` は等しい。空欄（null）どうしは等しい。
 * 書式に合わない文字は、何とも等しくない。
 */
export function decimalEquals(a: string | null, b: string | null): boolean {
  if (a === null || b === null) return a === b;
  const left = toDec(a);
  const right = toDec(b);
  return left !== null && right !== null && left.eq(right);
}

/** 大小の比較（-1・0・1）。書式に合わない文字は null。 */
export function decimalCompare(a: string, b: string): -1 | 0 | 1 | null {
  const left = toDec(a);
  const right = toDec(b);
  if (left === null || right === null) return null;
  const result = left.cmp(right);
  return result < 0 ? -1 : result > 0 ? 1 : 0;
}

/** 0 より大きいか（u4 の予定数量。書式に合わない文字は false）。 */
export function isPositiveDecimal(text: string): boolean {
  const value = toDec(text);
  return value !== null && value.gt(0);
}

/**
 * 小数の桁をそろえた文字（`12.5` → `12.50`）。number を通さない。書式に合わない文字と、
 * 指定の桁より小数が長い文字（丸めが要る）は null。
 */
export function toFixedDecimalText(text: string, places: number): string | null {
  const normalized = normalizeDecimalText(text);
  const shape = normalized === null ? null : decimalShape(normalized);
  if (normalized === null || shape === null || shape.fractionDigits > places) return null;
  return new Dec(normalized).toFixed(places);
}
