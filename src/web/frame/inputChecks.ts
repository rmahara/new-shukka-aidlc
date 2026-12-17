import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';

/**
 * 共通の入力の検査（C10 InputChecks。BR3.9）。画面の中の部品で、外に出す操作ではない。
 * 失敗は invalid_input と欄の名前（field）で返す。検査の最終の判断はサーバー側（これは使いやすさのため）。
 */

const MIN_YEAR = 2000;
const MAX_YEAR = 2099;

function invalid(field: string, message: string): Result<never> {
  return fail('invalid_input', message, { field });
}

export function checkDate(field: string, value: string, label: string = field): Result<string> {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const message = `${label}は yyyy-MM-dd の形（${MIN_YEAR}〜${MAX_YEAR} 年）で入力してください`;
  if (match === null) return invalid(field, message);
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < MIN_YEAR || year > MAX_YEAR) return invalid(field, message);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  const real =
    calendar.getUTCFullYear() === year &&
    calendar.getUTCMonth() === month - 1 &&
    calendar.getUTCDate() === day;
  return real ? ok(value) : invalid(field, message);
}

export function checkTime(field: string, value: string, label: string = field): Result<string> {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  const valid = match !== null && Number(match[1]) <= 23 && Number(match[2]) <= 59;
  return valid ? ok(value) : invalid(field, `${label}は HH:mm の形で入力してください`);
}

export interface CodeOptions {
  readonly maxLength?: number;
  readonly label?: string;
}

/** コード: 半角英数字とハイフン。 */
export function checkCode(field: string, value: string, options: CodeOptions = {}): Result<string> {
  const label = options.label ?? field;
  if (!/^[A-Za-z0-9-]+$/.test(value)) {
    return invalid(field, `${label}は半角英数字とハイフンで入力してください`);
  }
  if (options.maxLength !== undefined && value.length > options.maxLength) {
    return invalid(field, `${label}は ${options.maxLength} 文字以内で入力してください`);
  }
  return ok(value);
}

export interface NumberOptions {
  /** 許す整数部の桁数・小数部の桁数。使う欄の側が渡す。 */
  readonly maxIntegerDigits?: number;
  readonly maxDecimalDigits?: number;
  readonly label?: string;
}

/** 数値: マイナス・全角・指数・カンマを含まない。文字列のまま返す（10 進数を number にしない。T14）。 */
export function checkNumber(
  field: string,
  value: string,
  options: NumberOptions = {},
): Result<string> {
  const label = options.label ?? field;
  const match = /^(\d+)(?:\.(\d+))?$/.exec(value);
  if (match === null) {
    return invalid(field, `${label}は半角の数字（小数点は . ）で入力してください`);
  }
  const integerDigits = match[1]?.length ?? 0;
  const decimalDigits = match[2]?.length ?? 0;
  if (options.maxIntegerDigits !== undefined && integerDigits > options.maxIntegerDigits) {
    return invalid(
      field,
      `${label}の整数部は ${options.maxIntegerDigits} 桁以内で入力してください`,
    );
  }
  if (options.maxDecimalDigits !== undefined && decimalDigits > options.maxDecimalDigits) {
    return invalid(
      field,
      `${label}の小数部は ${options.maxDecimalDigits} 桁以内で入力してください`,
    );
  }
  return ok(value);
}
