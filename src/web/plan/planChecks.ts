import { maxLength, required } from '../master/clientChecks.ts';
import type { FieldIssue } from '../master/clientChecks.ts';
import type { PlanForm, PlanKey, PlanRow } from './types.ts';

// 画面で、送る前にその場で出す、欄ごとの誤り（BR30.2）。最終の判断はサーバー側。文は旧システムに合わせる。

export const EMPTY_FORM: PlanForm = {
  shipDate: '',
  contractCode: '',
  mixNumber: '',
  plannedQuantity: '',
  startTime: '',
  remarks: '',
};

const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const QUANTITY_PATTERN = /^[0-9]{1,3}(\.[0-9]{1,2})?$/;
const DATE_PATTERN = /^(20[0-9]{2})-([0-9]{2})-([0-9]{2})$/;
const DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** 新規入力の状態（出荷日の初期値は、表示している日）。 */
export function emptyForm(shipDate: string | null): PlanForm {
  return { ...EMPTY_FORM, shipDate: shipDate ?? '' };
}

export function formFromRow(row: PlanRow): PlanForm {
  return {
    shipDate: row.shipDate,
    contractCode: row.contractCode,
    mixNumber: row.mixNumber,
    plannedQuantity: row.plannedQuantity,
    startTime: row.startTime,
    remarks: row.remarks,
  };
}

export function keyOf(row: PlanKey): PlanKey {
  return { shipDate: row.shipDate, shipNo: row.shipNo, branchNo: row.branchNo };
}

export function sameKey(a: PlanKey, b: PlanKey): boolean {
  return a.shipDate === b.shipDate && a.shipNo === b.shipNo && a.branchNo === b.branchNo;
}

/** 出荷No 3 桁・枝番 2 桁の表記（例 `001-01`）。 */
export function numbersText(key: PlanKey): string {
  return `${String(key.shipNo).padStart(3, '0')}-${String(key.branchNo).padStart(2, '0')}`;
}

/** 画面の部品の識別（テストの印・React の key）。 */
export function rowId(key: PlanKey): string {
  return `${key.shipDate}-${key.shipNo}-${key.branchNo}`;
}

function isRealDate(text: string): boolean {
  const match = DATE_PATTERN.exec(text);
  if (match === null) return false;
  const month = Number.parseInt(match[2] ?? '', 10);
  const day = Number.parseInt(match[3] ?? '', 10);
  return month >= 1 && month <= 12 && day >= 1 && day <= (DAYS[month - 1] ?? 0);
}

function isAllZero(text: string): boolean {
  return /^0+(\.0+)?$/.test(text);
}

function checkQuantity(issues: FieldIssue[], raw: string): void {
  const text = raw.trim();
  if (text === '') {
    issues.push({ field: 'plannedQuantity', message: '予定数量を入力してください。' });
  } else if (!QUANTITY_PATTERN.test(text)) {
    issues.push({
      field: 'plannedQuantity',
      message: '予定数量は整数 3 桁、小数 2 桁以内の数値で入力してください。',
    });
  } else if (isAllZero(text)) {
    issues.push({
      field: 'plannedQuantity',
      message: '予定数量は 0 より大きい値を入力してください。',
    });
  }
}

function checkTime(issues: FieldIssue[], raw: string): void {
  const text = raw.trim();
  if (text === '') issues.push({ field: 'startTime', message: '開始時刻を入力してください。' });
  else if (!TIME_PATTERN.test(text)) {
    issues.push({
      field: 'startTime',
      message: '開始時刻は HH:mm（00:00〜23:59）で入力してください。',
    });
  }
}

/** 送る前の、欄ごとの誤り。修正（選択中）では、出荷日・契約・配合は検査しない（BR33.1）。 */
export function checkPlan(form: PlanForm, isUpdate: boolean): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  if (!isUpdate) {
    const date = form.shipDate.trim();
    if (date === '') required(issues, 'shipDate', '出荷日', date);
    else if (!isRealDate(date)) {
      issues.push({
        field: 'shipDate',
        message: '出荷日は 2000〜2099 年の実在する日付（yyyy-MM-dd）で入力してください。',
      });
    }
    required(issues, 'contractCode', '契約コード', form.contractCode);
    required(issues, 'mixNumber', '配合番号', form.mixNumber);
  }
  checkQuantity(issues, form.plannedQuantity);
  checkTime(issues, form.startTime);
  maxLength(issues, 'remarks', '備考', form.remarks, 200);
  return issues;
}
