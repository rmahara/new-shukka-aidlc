import { decimalCompare, decimalShape, normalizeDecimalText } from '../db/decimalCodec.ts';
import type { ResultError } from '../../shared/result.ts';

/** 欄ごとの誤り 1 件（BR10.3）。集めてから、まとめて invalid_input にする。 */
export interface Issue {
  readonly field: string;
  readonly message: string;
}

export type Validated<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly issues: readonly Issue[] };

export function toValidated<T>(issues: readonly Issue[], value: T): Validated<T> {
  return issues.length === 0 ? { ok: true, value } : { ok: false, issues };
}

/** 集めた誤りを、C0 の errors の形にする。 */
export function issuesToErrors(issues: readonly Issue[]): ResultError[] {
  return issues.map((issue) => ({
    kind: 'invalid_input' as const,
    field: issue.field,
    message: issue.message,
    details: {},
  }));
}

const CODE_PATTERN = /^[0-9A-Za-z-]+$/;
const ALNUM_PATTERN = /^[0-9A-Za-z]+$/;
const PHONE_PATTERN = /^[0-9-]+$/;

export const requiredMessage = (label: string): string => `${label}を入力してください。`;
export const maxLengthMessage = (label: string, max: number): string =>
  `${label}は ${max} 文字以内で入力してください。`;

/** 前後の空白を除く（BR10.3）。未指定は空の文字。 */
export function trimmed(value: string | null | undefined): string {
  return (value ?? '').trim();
}

/** 文字の項目。必須かどうかと、文字数を調べる。 */
export function checkText(
  issues: Issue[],
  field: string,
  label: string,
  raw: string | null | undefined,
  max: number,
  required: boolean,
): string {
  const value = trimmed(raw);
  if (value === '') {
    if (required) issues.push({ field, message: requiredMessage(label) });
  } else if (value.length > max) {
    issues.push({ field, message: maxLengthMessage(label, max) });
  }
  return value;
}

/** 契約コード・配合番号などの、半角英数字とハイフンのコード。 */
export function checkCode(
  issues: Issue[],
  field: string,
  label: string,
  raw: string | null | undefined,
  max: number,
): string {
  const before = issues.length;
  const value = checkText(issues, field, label, raw, max, true);
  if (issues.length === before && !CODE_PATTERN.test(value)) {
    issues.push({ field, message: `${label}は半角英数字とハイフンで入力してください。` });
  }
  return value;
}

/** ビン記号などの、半角英数字だけのコード。 */
export function checkAlphanumeric(
  issues: Issue[],
  field: string,
  label: string,
  raw: string | null | undefined,
  max: number,
): string {
  const before = issues.length;
  const value = checkText(issues, field, label, raw, max, true);
  if (issues.length === before && !ALNUM_PATTERN.test(value)) {
    issues.push({ field, message: `${label}は半角英数字で入力してください。` });
  }
  return value;
}

export function checkPhone(
  issues: Issue[],
  field: string,
  raw: string | null | undefined,
  max: number,
): string {
  const before = issues.length;
  const value = checkText(issues, field, '電話', raw, max, false);
  if (issues.length === before && value !== '' && !PHONE_PATTERN.test(value)) {
    issues.push({ field, message: '電話は半角数字とハイフンで入力してください。' });
  }
  return value;
}

export function digitsMessage(
  label: string,
  integerDigits: number,
  fractionDigits: number,
): string {
  return fractionDigits === 0
    ? `${label}は ${integerDigits} 桁以内の整数で入力してください。`
    : `${label}は整数 ${integerDigits} 桁、小数 ${fractionDigits} 桁以内の数値で入力してください。`;
}

export interface DecimalRule {
  readonly integerDigits: number;
  readonly fractionDigits: number;
  readonly required: boolean;
}

/**
 * 10 進の入力。先頭の不要な 0 を直してから（`007` → `7`）、桁を調べる。空欄は null（必須なら誤り）。
 * 返す文字は、直したあとのもの（number に変えない。T14）。
 */
export function checkDecimal(
  issues: Issue[],
  field: string,
  label: string,
  raw: string | null | undefined,
  rule: DecimalRule,
  message?: string,
): string | null {
  const text = trimmed(raw);
  if (text === '') {
    if (rule.required) issues.push({ field, message: message ?? requiredMessage(label) });
    return null;
  }
  const normalized = normalizeDecimalText(text);
  const shape = normalized === null ? null : decimalShape(normalized);
  if (
    normalized === null ||
    shape === null ||
    shape.integerDigits > rule.integerDigits ||
    shape.fractionDigits > rule.fractionDigits
  ) {
    issues.push({
      field,
      message: message ?? digitsMessage(label, rule.integerDigits, rule.fractionDigits),
    });
    return null;
  }
  return normalized;
}

/** 0 より大きいか（正のとき true）。 */
export function isPositive(normalized: string): boolean {
  return decimalCompare(normalized, '0') === 1;
}

/** 上限以下か。 */
export function isAtMost(normalized: string, limit: string): boolean {
  const result = decimalCompare(normalized, limit);
  return result === -1 || result === 0;
}

export interface IntegerRule {
  readonly min: number;
  readonly max: number;
  readonly required: boolean;
}

/** 整数の項目（number で受ける。範囲だけを調べる）。 */
export function checkInteger(
  issues: Issue[],
  field: string,
  label: string,
  value: number | null | undefined,
  rule: IntegerRule,
): number | null {
  if (value === null || value === undefined) {
    if (rule.required) issues.push({ field, message: requiredMessage(label) });
    return null;
  }
  if (!Number.isInteger(value) || value < rule.min || value > rule.max) {
    issues.push({
      field,
      message: `${label}は ${rule.min}〜${rule.max} の整数で入力してください。`,
    });
    return null;
  }
  return value;
}
