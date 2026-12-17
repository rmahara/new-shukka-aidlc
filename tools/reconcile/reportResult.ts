import type { Result } from '../../src/shared/result.ts';
import type { SlipSheet, UnitWeighingReport } from '../../src/shared/report.ts';
import {
  BATCHES_LIMIT_MESSAGE,
  PAGES_LIMIT_MESSAGE,
  SLIPS_LIMIT_MESSAGE,
} from '../../src/server/report/limits.ts';
import { unexpectedError } from '../common/errors.ts';
import type { FetchOutcome } from './ranges.ts';

// u7 の応答（C0 の Result）を、範囲の分割が使う形に変える。失敗の応答を、成功や空の値に置き換えない。

const LIMIT_MESSAGES: readonly string[] = [
  SLIPS_LIMIT_MESSAGE,
  BATCHES_LIMIT_MESSAGE,
  PAGES_LIMIT_MESSAGE,
];

/** 条件に合う件数が上限を超えたときの `invalid_input`（範囲を狭めて再試行する）。 */
function isTooMany(result: Result<unknown>): boolean {
  const first = result.errors[0];
  return first?.kind === 'invalid_input' && LIMIT_MESSAGES.includes(first.message);
}

export function unitWeighingOutcome(
  result: Result<UnitWeighingReport>,
  onWarnings: (lines: readonly string[]) => void,
): FetchOutcome<SlipSheet> {
  if (result.ok && result.value !== null) {
    onWarnings(result.value.warnings);
    return { kind: 'ok', items: result.value.slips };
  }
  if (isTooMany(result)) return { kind: 'too-many' };
  // 上限以外の失敗は、成功に変えずに止める（想定外。値は出さない）。
  throw unexpectedError();
}
