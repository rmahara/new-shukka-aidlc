import { D, type Dec } from './decimalContext.ts';
import { checkDecimalText, parseDecimal } from './parseDecimal.ts';
import type { CalculationOutcome, Problem } from './types.ts';
import { failure, success } from './outcome.ts';

const NONZERO_DIGIT = /[1-9]/;

/**
 * 内部: 丸めた固定桁の文字（BR27.1）。丸める（0 から遠ざかる向き）→ 0 なら符号を落とす → toFixed（指数表記にしない）。
 * 末尾の 0 は、桁の分だけ残す。toFixed は、複製した設定の丸め（0 から遠ざかる向き）で丸める。
 */
export function formatFixed(value: Dec, places: number): string {
  const text = value.toFixed(places, D.ROUND_HALF_UP);
  return text.startsWith('-') && !NONZERO_DIGIT.test(text) ? text.slice(1) : text; // -0.00 を出さない
}

/**
 * 内部: `roundTo(…, places)` で丸めたあとの値の、固定桁の文字。formatFixed と同じ文字になる（もう一度丸めない分だけ速い）。
 * 丸めていない値には使わない（桁が places より多いと、桁が切られない）。
 */
export function formatRounded(value: Dec, places: number): string {
  const text = value.toFixed(); // 丸め済みなので、小数部は places 桁以下
  const dot = text.indexOf('.');
  const decimals = dot < 0 ? 0 : text.length - dot - 1;
  const padded =
    places === 0 ? text : `${dot < 0 ? `${text}.` : text}${'0'.repeat(places - decimals)}`;
  return padded.startsWith('-') && !NONZERO_DIGIT.test(padded) ? padded.slice(1) : padded; // -0.00 を出さない
}

/** 内部: 丸めない値の文字。有効数字をそのまま、末尾の 0 を足さず、指数表記にしない。null は null。 */
export function serializeDecimal(value: Dec | null): string | null {
  if (value === null) return null;
  return value.isZero() ? '0' : value.toFixed();
}

/** 内部: 丸め済みの値の固定桁の文字（null は null）。formatRounded と同じ前提。 */
export function formatRoundedNullable(value: Dec | null, places: number): string | null {
  return value === null ? null : formatRounded(value, places);
}

/** 内部: 丸める場所の値の文字（null は null）。 */
export function formatFixedNullable(value: Dec | null, places: number): string | null {
  return value === null ? null : formatFixed(value, places);
}

const DIGITS_MESSAGE = '桁は 0 以上 4 以下の整数にしてください。';
const VALUE_MESSAGE =
  '数値の書き方が正しくありません。半角の数字と小数点だけで書いてください（有効数字 28 桁・40 文字まで）。';

/**
 * 公開: 表示用の文字（BR27.1）。もう一度丸めて、固定桁の文字にする。空欄は空の文字。
 * 桁が 0〜4 の整数でない、値の書式が誤り、のときは失敗（例外にしない）。
 */
export function formatDecimal(value: string | null, digits: number): CalculationOutcome<string> {
  const problems: Problem[] = [];
  if (typeof digits !== 'number' || !Number.isInteger(digits) || digits < 0 || digits > 4) {
    problems.push({ field: 'digits', message: DIGITS_MESSAGE });
  }
  if (value !== null && (typeof value !== 'string' || checkDecimalText(value) !== 'ok')) {
    problems.push({ field: 'value', message: VALUE_MESSAGE });
  }
  if (problems.length > 0) return failure(problems);
  if (value === null) return success('');
  return success(formatFixed(parseDecimal(value), digits));
}
