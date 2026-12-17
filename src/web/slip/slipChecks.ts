import { maxLength, required } from '../master/clientChecks.ts';
import type { FieldIssue } from '../master/clientChecks.ts';
import type { PlanRow } from '../plan/types.ts';
import type { SlipForm, SlipKey, SlipRow } from './types.ts';

// 画面で、送る前にその場で出す、欄ごとの誤り（BR40.2）。最終の判断はサーバー側。文は旧システムに合わせる。

export const EMPTY_FORM: SlipForm = {
  planId: '',
  vehicleNumber: '',
  quantity: '',
  departureTime: '',
};

export const NO_PLAN_MESSAGE =
  'この出荷日の出荷予定がありません。先に「出荷予定」の画面で予定を登録してください。';
export const NO_SLIP_MESSAGE = '出荷実績がありません。予定を選んで登録してください。';
export const PICK_SLIP_MESSAGE = '納入書を出す伝票を一覧から選んでください。';

const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const QUANTITY_PATTERN = /^[0-9]{1,2}(\.[0-9]{1,2})?$/;

export function formFromRow(row: SlipRow): SlipForm {
  return {
    planId: planIdOf(row),
    vehicleNumber: row.vehicleNumber,
    quantity: row.quantity,
    departureTime: row.departureTime,
  };
}

export function planIdOf(plan: { readonly shipNo: number; readonly branchNo: number }): string {
  return `${plan.shipNo}-${plan.branchNo}`;
}

export function findPlan(plans: readonly PlanRow[], planId: string): PlanRow | undefined {
  return plans.find((p) => planIdOf(p) === planId);
}

export function keyOf(row: SlipKey): SlipKey {
  return {
    shipDate: row.shipDate,
    shipNo: row.shipNo,
    branchNo: row.branchNo,
    slipNo: row.slipNo,
  };
}

export function sameKey(a: SlipKey, b: SlipKey): boolean {
  return (
    a.shipDate === b.shipDate &&
    a.shipNo === b.shipNo &&
    a.branchNo === b.branchNo &&
    a.slipNo === b.slipNo
  );
}

/** 出荷No 3 桁・枝番 2 桁の表記（例 `001-01`）。 */
export function numbersText(key: { readonly shipNo: number; readonly branchNo: number }): string {
  return `${String(key.shipNo).padStart(3, '0')}-${String(key.branchNo).padStart(2, '0')}`;
}

/** 画面の部品の識別（テストの印・React の key）。 */
export function rowId(key: SlipKey): string {
  return `${key.shipDate}-${key.shipNo}-${key.branchNo}-${key.slipNo}`;
}

/** 予定の選択肢・読み取りの表示に使う文（出荷No-枝番、契約、施工者・現場、配合）。 */
export function planLabel(plan: PlanRow): string {
  return `${numbersText(plan)} ${plan.contractCode} ${plan.contractorName} ${plan.siteName} ${plan.mixName}`
    .replace(/\s+/g, ' ')
    .trim();
}

function isAllZero(text: string): boolean {
  return /^0+(\.0+)?$/.test(text);
}

function checkQuantity(issues: FieldIssue[], raw: string): void {
  const text = raw.trim();
  if (text === '') {
    issues.push({ field: 'quantity', message: '製造量を入力してください。' });
  } else if (!QUANTITY_PATTERN.test(text)) {
    issues.push({
      field: 'quantity',
      message: '製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。',
    });
  } else if (isAllZero(text)) {
    issues.push({ field: 'quantity', message: '製造量は 0 より大きい値を入力してください。' });
  }
}

function checkTime(issues: FieldIssue[], raw: string): void {
  const text = raw.trim();
  if (text === '') issues.push({ field: 'departureTime', message: '発時刻を入力してください。' });
  else if (!TIME_PATTERN.test(text)) {
    issues.push({
      field: 'departureTime',
      message: '発時刻は HH:mm（00:00〜23:59）で入力してください。',
    });
  }
}

/** 送る前の、欄ごとの誤り。修正（選択中）では、予定は検査しない（BR42.1）。 */
export function checkSlip(form: SlipForm, isUpdate: boolean): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  if (!isUpdate && form.planId === '') {
    issues.push({ field: 'planId', message: '出荷予定を選択してください。' });
  }
  required(issues, 'vehicleNumber', '車番', form.vehicleNumber);
  maxLength(issues, 'vehicleNumber', '車番', form.vehicleNumber, 10);
  checkQuantity(issues, form.quantity);
  checkTime(issues, form.departureTime);
  return issues;
}
