import type { ResultError } from '../../shared/result.ts';

// 画面で、送る前にその場で出す、欄ごとの誤り（BR10.3）。最終の判断はサーバー側。文は旧システムに合わせる。

export interface FieldIssue {
  readonly field: string;
  readonly message: string;
}

export function required(issues: FieldIssue[], field: string, label: string, value: string): void {
  if (value.trim() === '') issues.push({ field, message: `${label}を入力してください。` });
}

export function maxLength(
  issues: FieldIssue[],
  field: string,
  label: string,
  value: string,
  max: number,
): void {
  if (value.trim().length > max) {
    issues.push({ field, message: `${label}は ${max} 文字以内で入力してください。` });
  }
}

/** 必須の文字の項目。 */
export function requiredText(
  issues: FieldIssue[],
  field: string,
  label: string,
  value: string,
  max: number,
): void {
  const before = issues.length;
  required(issues, field, label, value);
  if (issues.length === before) maxLength(issues, field, label, value, max);
}

/** 半角英数字とハイフンのコード（必須）。 */
export function requiredCode(
  issues: FieldIssue[],
  field: string,
  label: string,
  value: string,
  max: number,
): void {
  const before = issues.length;
  requiredText(issues, field, label, value, max);
  if (issues.length === before && !/^[0-9A-Za-z-]+$/.test(value.trim())) {
    issues.push({ field, message: `${label}は半角英数字とハイフンで入力してください。` });
  }
}

/**
 * 整数の項目（空欄可）。画面の入力は文字で、API が整数を求める項目だけを、桁数を確かめてから整数にする。
 * 形の誤りは issues に足し、null を返す。
 */
export function optionalInteger(
  issues: FieldIssue[],
  field: string,
  label: string,
  value: string,
  maxDigits: number,
): number | null {
  const text = value.trim();
  if (text === '') return null;
  if (!new RegExp(`^\\d{1,${maxDigits}}$`).test(text)) {
    issues.push({ field, message: `${label}は ${maxDigits} 桁以内の整数で入力してください。` });
    return null;
  }
  return Number.parseInt(text, 10);
}

/** 欄ごとの誤りを、表示用（Result の errors の形）にする。 */
export function issuesToErrors(issues: readonly FieldIssue[]): readonly ResultError[] {
  return issues.map((i) => ({
    kind: 'invalid_input' as const,
    field: i.field,
    message: i.message,
    details: {},
  }));
}

/** errors を、画面に欄がある誤り（shown が true）と、それ以外（メッセージ欄へ）に分ける。 */
export function partitionErrors(
  errors: readonly ResultError[],
  shown: (field: string) => boolean,
): { readonly fieldErrors: readonly ResultError[]; readonly general: readonly ResultError[] } {
  return {
    fieldErrors: errors.filter((e) => e.field !== '' && shown(e.field)),
    general: errors.filter((e) => e.field === '' || !shown(e.field)),
  };
}
