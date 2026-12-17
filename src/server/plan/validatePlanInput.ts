import { isPositiveDecimal, toFixedDecimalText } from '../db/decimalCodec.ts';
import { checkDecimal, checkText, requiredMessage, toValidated, trimmed } from '../master/index.ts';
import type { Issue, Validated } from '../master/index.ts';
import { isValidShipDate } from './planKey.ts';
import type { PlanCreateInput, PlanUpdateInput } from './types.ts';

// 入力の検査（BR30.2）。前後の空白を除き、誤りは欄ごとにすべて集める。メッセージは旧システムの文に合わせる。
// 契約・配合が登録済みかどうか（BR30.3）は、取引の中で、サービスが確かめる。

export const CODE_MAX_LENGTH = 10;
export const REMARKS_MAX_LENGTH = 200;
const QUANTITY_INTEGER_DIGITS = 3;
const QUANTITY_FRACTION_DIGITS = 2;
const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export const INVALID_DATE_MESSAGE =
  '出荷日は 2000〜2099 年の実在する日付（yyyy-MM-dd）で入力してください。';
export const INVALID_TIME_MESSAGE = '開始時刻は HH:mm（00:00〜23:59）で入力してください。';
export const POSITIVE_QUANTITY_MESSAGE = '予定数量は 0 より大きい値を入力してください。';

export interface PlanFields {
  readonly plannedQuantity: string;
  readonly startTime: string;
  readonly remarks: string;
}

export interface PlanCreateFields extends PlanFields {
  readonly shipDate: string;
  readonly contractCode: string;
  readonly mixNumber: string;
}

function checkShipDate(issues: Issue[], raw: string | undefined): string {
  const value = trimmed(raw);
  if (value === '') issues.push({ field: 'shipDate', message: requiredMessage('出荷日') });
  else if (!isValidShipDate(value))
    issues.push({ field: 'shipDate', message: INVALID_DATE_MESSAGE });
  return value;
}

function checkQuantity(issues: Issue[], raw: string | undefined): string {
  const before = issues.length;
  const normalized = checkDecimal(issues, 'plannedQuantity', '予定数量', raw, {
    integerDigits: QUANTITY_INTEGER_DIGITS,
    fractionDigits: QUANTITY_FRACTION_DIGITS,
    required: true,
  });
  if (normalized === null || issues.length > before) return '';
  if (!isPositiveDecimal(normalized)) {
    issues.push({ field: 'plannedQuantity', message: POSITIVE_QUANTITY_MESSAGE });
    return '';
  }
  return toFixedDecimalText(normalized, QUANTITY_FRACTION_DIGITS) ?? '';
}

function checkStartTime(issues: Issue[], raw: string | undefined): string {
  const value = trimmed(raw);
  if (value === '') issues.push({ field: 'startTime', message: requiredMessage('開始時刻') });
  else if (!TIME_PATTERN.test(value)) {
    issues.push({ field: 'startTime', message: INVALID_TIME_MESSAGE });
  }
  return value;
}

/** 修正で変えられる 3 項目（BR33.1）。 */
function checkEditable(issues: Issue[], input: PlanUpdateInput): PlanFields {
  return {
    plannedQuantity: checkQuantity(issues, input.plannedQuantity),
    startTime: checkStartTime(issues, input.startTime),
    remarks: checkText(issues, 'remarks', '備考', input.remarks, REMARKS_MAX_LENGTH, false),
  };
}

export function validateCreateInput(input: PlanCreateInput): Validated<PlanCreateFields> {
  const issues: Issue[] = [];
  const shipDate = checkShipDate(issues, input.shipDate);
  const contractCode = checkText(
    issues,
    'contractCode',
    '契約コード',
    input.contractCode,
    CODE_MAX_LENGTH,
    true,
  );
  const mixNumber = checkText(
    issues,
    'mixNumber',
    '配合番号',
    input.mixNumber,
    CODE_MAX_LENGTH,
    true,
  );
  const fields = checkEditable(issues, input);
  return toValidated(issues, { shipDate, contractCode, mixNumber, ...fields });
}

/** 修正の検査。出荷日・契約・配合は検査しない（宛先の値だけを使う。BR33.1）。 */
export function validateUpdateInput(input: PlanUpdateInput): Validated<PlanFields> {
  const issues: Issue[] = [];
  return toValidated(issues, checkEditable(issues, input));
}
