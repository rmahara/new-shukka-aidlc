import { isPositiveDecimal, toFixedDecimalText } from '../db/decimalCodec.ts';
import { checkDecimal, checkText, requiredMessage, toValidated, trimmed } from '../master/index.ts';
import type { Issue, Validated } from '../master/index.ts';
import { isValidShipDate } from '../plan/index.ts';
import type { PlanKey, SlipCreateInput, SlipUpdateInput } from './types.ts';

// 入力の検査（BR40.2）。前後の空白を除き、誤りは欄ごとにすべて集める。メッセージは旧システムの文に合わせる。
// 予定が登録済みかどうか（BR40.3）は、取引の中で、サービスが確かめる。

export const VEHICLE_MAX_LENGTH = 10;
const QUANTITY_INTEGER_DIGITS = 2;
const QUANTITY_FRACTION_DIGITS = 2;
const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;

export const INVALID_DATE_MESSAGE =
  '出荷日は 2000〜2099 年の実在する日付（yyyy-MM-dd）で入力してください。';
export const INVALID_TIME_MESSAGE = '発時刻は HH:mm（00:00〜23:59）で入力してください。';
export const POSITIVE_QUANTITY_MESSAGE = '製造量は 0 より大きい値を入力してください。';

export interface SlipFields {
  readonly vehicleNumber: string;
  readonly quantity: string;
  readonly departureTime: string;
}

export interface SlipCreateFields extends SlipFields {
  readonly plan: PlanKey;
}

function checkShipDate(issues: Issue[], raw: string | undefined): string {
  const value = trimmed(raw);
  if (value === '') issues.push({ field: 'shipDate', message: requiredMessage('出荷日') });
  else if (!isValidShipDate(value)) {
    issues.push({ field: 'shipDate', message: INVALID_DATE_MESSAGE });
  }
  return value;
}

function checkNumber(
  issues: Issue[],
  field: string,
  label: string,
  value: number | undefined,
  max: number,
): number {
  if (value === undefined) {
    issues.push({ field, message: requiredMessage(label) });
    return 0;
  }
  if (!Number.isInteger(value) || value < 1 || value > max) {
    issues.push({ field, message: `${label}は 1〜${max} の整数で指定してください。` });
    return 0;
  }
  return value;
}

function checkQuantity(issues: Issue[], raw: string | undefined): string {
  const before = issues.length;
  const normalized = checkDecimal(issues, 'quantity', '製造量', raw, {
    integerDigits: QUANTITY_INTEGER_DIGITS,
    fractionDigits: QUANTITY_FRACTION_DIGITS,
    required: true,
  });
  if (normalized === null || issues.length > before) return '';
  if (!isPositiveDecimal(normalized)) {
    issues.push({ field: 'quantity', message: POSITIVE_QUANTITY_MESSAGE });
    return '';
  }
  return toFixedDecimalText(normalized, QUANTITY_FRACTION_DIGITS) ?? '';
}

function checkDepartureTime(issues: Issue[], raw: string | undefined): string {
  const value = trimmed(raw);
  if (value === '') issues.push({ field: 'departureTime', message: requiredMessage('発時刻') });
  else if (!TIME_PATTERN.test(value)) {
    issues.push({ field: 'departureTime', message: INVALID_TIME_MESSAGE });
  }
  return value;
}

/** 修正で変えられる 3 項目（BR42.1）。 */
function checkEditable(issues: Issue[], input: SlipUpdateInput): SlipFields {
  return {
    vehicleNumber: checkText(
      issues,
      'vehicleNumber',
      '車番',
      input.vehicleNumber,
      VEHICLE_MAX_LENGTH,
      true,
    ),
    quantity: checkQuantity(issues, input.quantity),
    departureTime: checkDepartureTime(issues, input.departureTime),
  };
}

export function validateCreateInput(input: SlipCreateInput): Validated<SlipCreateFields> {
  const issues: Issue[] = [];
  const shipDate = checkShipDate(issues, input.shipDate);
  const shipNo = checkNumber(issues, 'shipNo', '出荷No', input.shipNo, 999);
  const branchNo = checkNumber(issues, 'branchNo', '枝番', input.branchNo, 99);
  const fields = checkEditable(issues, input);
  return toValidated(issues, { plan: { shipDate, shipNo, branchNo }, ...fields });
}

/** 修正の検査。予定・番号は検査しない（宛先の値だけを使う。BR42.1）。 */
export function validateUpdateInput(input: SlipUpdateInput): Validated<SlipFields> {
  const issues: Issue[] = [];
  return toValidated(issues, checkEditable(issues, input));
}
