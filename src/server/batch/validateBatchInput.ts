import { isPositiveDecimal, toFixedDecimalText } from '../db/decimalCodec.ts';
import {
  checkDecimal,
  maxLengthMessage,
  requiredMessage,
  toValidated,
  trimmed,
} from '../master/index.ts';
import type { Issue, Validated } from '../master/index.ts';
import { isValidShipDate } from '../plan/index.ts';
import { MAX_NUMBER_TEXT_LENGTH } from './limits.ts';
import type { BatchCreateInput, BatchUpdateInput, SlipKey } from './types.ts';
import { MAX_BATCH_NO, MAX_DAILY_BATCH_COUNT } from './types.ts';

// バッチ単位の入力の検査（BR50.2）。前後の空白を除き、誤りは欄ごとにすべて集める。メッセージは旧システムの文に合わせる。
// 誤りの文に、入力された値を入れない（観測の設計 §2）。

const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const VOLUME_INTEGER_DIGITS = 2;
const VOLUME_FRACTION_DIGITS = 2;

export const INVALID_DATE_MESSAGE =
  '出荷日は 2000〜2099 年の実在する日付（yyyy-MM-dd）で入力してください。';
export const INVALID_TIME_MESSAGE = '計量時刻は HH:mm の形（例: 08:30）で入力してください。';
export const POSITIVE_VOLUME_MESSAGE = '練量は 0 より大きい値を入力してください。';

export interface BatchFields {
  readonly dailyBatchCount: number;
  readonly weighTime: string;
  readonly batchVolume: string;
}

export interface BatchCreateFields extends BatchFields {
  readonly slip: SlipKey;
  readonly batchNo: number;
}

function checkRangedInteger(
  issues: Issue[],
  field: string,
  label: string,
  value: number | undefined,
  max: number,
): number {
  if (value === undefined || !Number.isInteger(value) || value < 1) {
    issues.push({ field, message: `${label}は 1 以上を入力してください。` });
    return 0;
  }
  if (value > max) {
    issues.push({ field, message: `${label}は 1〜${max} の整数で入力してください。` });
    return 0;
  }
  return value;
}

function checkSlipKey(issues: Issue[], input: BatchCreateInput): SlipKey {
  const shipDate = trimmed(input.shipDate);
  if (shipDate === '') issues.push({ field: 'shipDate', message: requiredMessage('出荷日') });
  else if (!isValidShipDate(shipDate)) {
    issues.push({ field: 'shipDate', message: INVALID_DATE_MESSAGE });
  }
  const pick = (field: string, label: string, value: number | undefined, max: number): number => {
    if (value === undefined) {
      issues.push({ field, message: requiredMessage(label) });
      return 0;
    }
    if (!Number.isInteger(value) || value < 1 || value > max) {
      issues.push({ field, message: `${label}は 1〜${max} の整数で指定してください。` });
      return 0;
    }
    return value;
  };
  return {
    shipDate,
    shipNo: pick('shipNo', '出荷No', input.shipNo, 999),
    branchNo: pick('branchNo', '枝番', input.branchNo, 99),
    slipNo: pick('slipNo', '伝票No', input.slipNo, 999),
  };
}

function checkWeighTime(issues: Issue[], raw: string | undefined): string {
  const value = trimmed(raw);
  if (value === '') issues.push({ field: 'weighTime', message: requiredMessage('計量時刻') });
  else if (!TIME_PATTERN.test(value)) {
    issues.push({ field: 'weighTime', message: INVALID_TIME_MESSAGE });
  }
  return value;
}

function checkVolume(issues: Issue[], raw: string | undefined): string {
  const text = trimmed(raw);
  if (text.length > MAX_NUMBER_TEXT_LENGTH) {
    issues.push({
      field: 'batchVolume',
      message: maxLengthMessage('練量', MAX_NUMBER_TEXT_LENGTH),
    });
    return '';
  }
  const before = issues.length;
  const normalized = checkDecimal(issues, 'batchVolume', '練量', text, {
    integerDigits: VOLUME_INTEGER_DIGITS,
    fractionDigits: VOLUME_FRACTION_DIGITS,
    required: true,
  });
  if (normalized === null || issues.length > before) return '';
  if (!isPositiveDecimal(normalized)) {
    issues.push({ field: 'batchVolume', message: POSITIVE_VOLUME_MESSAGE });
    return '';
  }
  return toFixedDecimalText(normalized, VOLUME_FRACTION_DIGITS) ?? '';
}

/** 修正で変えられる 3 項目（BR52.5）。 */
function checkEditable(issues: Issue[], input: BatchUpdateInput): BatchFields {
  return {
    dailyBatchCount: checkRangedInteger(
      issues,
      'dailyBatchCount',
      '当日累計バッチ数',
      input.dailyBatchCount,
      MAX_DAILY_BATCH_COUNT,
    ),
    weighTime: checkWeighTime(issues, input.weighTime),
    batchVolume: checkVolume(issues, input.batchVolume),
  };
}

export function validateCreateFields(input: BatchCreateInput): Validated<BatchCreateFields> {
  const issues: Issue[] = [];
  const slip = checkSlipKey(issues, input);
  const batchNo = checkRangedInteger(issues, 'batchNo', 'バッチ数', input.batchNo, MAX_BATCH_NO);
  const fields = checkEditable(issues, input);
  return toValidated(issues, { slip, batchNo, ...fields });
}

/** 修正の検査。伝票・バッチ数は検査しない（宛先の値だけを使う。BR52.5）。 */
export function validateUpdateFields(input: BatchUpdateInput): Validated<BatchFields> {
  const issues: Issue[] = [];
  return toValidated(issues, checkEditable(issues, input));
}
