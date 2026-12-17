import { fail } from '../../shared/result.ts';
import type { Result, ResultError } from '../../shared/result.ts';
import { issuesToErrors } from './fieldChecks.ts';
import type { Issue } from './fieldChecks.ts';

export const NOT_FOUND_TARGET_MESSAGE =
  '対象が見つかりません。ほかの利用者が削除した可能性があります。一覧を読み込み直してください。';
export const REFLECT_REQUIRED_MESSAGE = '配合表単位量に反映してから登録してください。';
export const SAVED_MESSAGE = '登録しました。';

/** 欄ごとの誤りをすべて集めた invalid_input（BR10.3）。 */
export function invalidInput(issues: readonly Issue[]): Result<never> {
  return { ok: false, value: null, errors: issuesToErrors(issues), warnings: [] };
}

export function invalidFromErrors(errors: readonly ResultError[]): Result<never> {
  return { ok: false, value: null, errors, warnings: [] };
}

export function notFound(): Result<never> {
  return fail('not_found', NOT_FOUND_TARGET_MESSAGE);
}

/** 重複（BR10.2）。field に項目名、details に既存の値（保存済みの綴り）。 */
export function duplicate(
  field: string,
  message: string,
  existing: string | number,
): Result<never> {
  return fail('duplicate', message, { field, details: { existing } });
}
