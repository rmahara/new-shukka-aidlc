import { ok } from '../../shared/result.ts';
import type { Result, ResultError } from '../../shared/result.ts';
import { checkDate, checkNumber } from '../frame/inputChecks.ts';
import type { CriteriaValue, UnitWeighingQuery } from './api.ts';

// 画面で行う入力の検査（使いやすさのため。最終の判断はサーバー）。文は、サーバー（BR61.1）と同じにする
// （tests/u7/web/reportChecks.test.ts が、サーバーの文と比べる）。

export const SHIP_NO_FORM_MESSAGE =
  '出荷No は 001、001-01、001-01-02 の形（出荷No、出荷No-枝番、出荷No-枝番-伝票No）で入力してください。';
export const SHIP_NO_RANGE_MESSAGE =
  '出荷No は 001、001-01、001-01-02 の形（出荷No 1〜999、枝番 1〜99、伝票No 1〜999）で入力してください。';
export const SHIP_DATE_ORDER_MESSAGE = '出荷日の開始が終了より後になっています。';
export const SHIP_NO_ORDER_MESSAGE = '出荷No の開始が終了より後になっています。';
export const NO_SLIPS_MESSAGE = '条件に合う出荷実績がありません。';
export const REPORT_FAILED_MESSAGE = '帳票を作れませんでした';
export const NOTE_FAILED_MESSAGE = '納入書を作れませんでした';
export const NO_TARGET_MESSAGE =
  '納入書を出す伝票が指定されていません。出荷実績の画面で伝票を選んで「納入書」を押してください。';
export const LOAD_FAILED_MESSAGE = '読み込めませんでした';
export const MANY_PAGES_NOTE = 'ページ数が多いため、印刷の準備に時間がかかります。';
export const WARNING_INTRO =
  '動荷重に値があるのに帳票に出していないビンがあります。そのビンの値は、計・〔A〕〔B〕・判定にも入れていません。';

const SHIP_NO_PATTERN = /^(\d{3})(?:-(\d{2,3})(?:-(\d{2,3}))?)?$/;
const MAX_SHIP_NO = 999;
const MAX_BRANCH_NO = 99;
const MAX_SLIP_NO = 999;

function invalid(field: string, message: string): ResultError {
  return { kind: 'invalid_input', field, message, details: {} };
}

/** 数字だけの文字の値（4 桁を超えれば、上限を超える大きな値）。 */
function digitsValue(text: string): number {
  const trimmed = text.replace(/^0+/, '');
  return trimmed.length > 4 ? Number.MAX_SAFE_INTEGER : trimmed === '' ? 0 : Number(trimmed);
}

/** 出荷No の端の検査。誤りの文を返す（正しければ null）。 */
export function shipNoProblem(text: string): string | null {
  if (text === '') return null;
  const match = SHIP_NO_PATTERN.exec(text);
  if (match === null) return SHIP_NO_FORM_MESSAGE;
  const limits = [MAX_SHIP_NO, MAX_BRANCH_NO, MAX_SLIP_NO];
  for (let i = 1; i <= 3; i += 1) {
    const part = match[i];
    if (part === undefined) continue;
    const value = digitsValue(part);
    if (value < 1 || value > (limits[i - 1] ?? 0)) return SHIP_NO_RANGE_MESSAGE;
  }
  return null;
}

/** 短い方の長さまでの文字で比べる（サーバーと同じ）。 */
function shipNoReversed(from: string, to: string): boolean {
  if (from === '' || to === '') return false;
  const length = Math.min(from.length, to.length);
  return from.slice(0, length) > to.slice(0, length);
}

export interface ConditionInput {
  readonly shipDateFrom: string;
  readonly shipDateTo: string;
  readonly shipNoFrom: string;
  readonly shipNoTo: string;
  readonly printCriteria: boolean;
}

export function checkCondition(input: ConditionInput): Result<UnitWeighingQuery> {
  const errors: ResultError[] = [];
  const from = checkDate('shipDateFrom', input.shipDateFrom.trim(), '出荷日（開始）');
  const to = checkDate('shipDateTo', input.shipDateTo.trim(), '出荷日（終了）');
  errors.push(...from.errors, ...to.errors);
  const noFrom = input.shipNoFrom.trim();
  const noTo = input.shipNoTo.trim();
  const noFromProblem = shipNoProblem(noFrom);
  const noToProblem = shipNoProblem(noTo);
  if (noFromProblem !== null) errors.push(invalid('shipNoFrom', noFromProblem));
  if (noToProblem !== null) errors.push(invalid('shipNoTo', noToProblem));
  if (from.ok && to.ok && input.shipDateFrom.trim() > input.shipDateTo.trim()) {
    errors.push(invalid('shipDateFrom', SHIP_DATE_ORDER_MESSAGE));
  }
  if (noFromProblem === null && noToProblem === null && shipNoReversed(noFrom, noTo)) {
    errors.push(invalid('shipNoFrom', SHIP_NO_ORDER_MESSAGE));
  }
  if (errors.length > 0) return { ok: false, value: null, errors, warnings: [] };
  return ok({
    shipDateFrom: input.shipDateFrom.trim(),
    shipDateTo: input.shipDateTo.trim(),
    shipNoFrom: noFrom,
    shipNoTo: noTo,
    printCriteria: input.printCriteria,
  });
}

export const CRITERIA_FIELDS = [
  ['cementThreshold', 'セメントの基準'],
  ['admixtureThreshold', '混和材の基準'],
  ['waterThreshold', '水の基準'],
  ['fineAggregateThreshold', '細骨材の基準'],
  ['coarseAggregateThreshold', '粗骨材の基準'],
  ['chemicalThreshold', '混和剤の基準'],
] as const;

export type CriteriaText = { [K in (typeof CRITERIA_FIELDS)[number][0]]: string } & {
  readonly differenceDigits: string;
};

/** 管理者だけが保存する基準・差の桁の検査（u3 の検査と同じ範囲: 整数部 3 桁・小数部 2 桁、差の桁は 0〜2）。 */
export function checkCriteria(text: CriteriaText): Result<CriteriaValue> {
  const errors: ResultError[] = [];
  const values: Record<string, string> = {};
  for (const [field, label] of CRITERIA_FIELDS) {
    const checked = checkNumber(field, text[field].trim(), {
      label,
      maxIntegerDigits: 3,
      maxDecimalDigits: 2,
    });
    if (checked.ok && checked.value !== null) values[field] = checked.value;
    else errors.push(...checked.errors);
  }
  const digits = text.differenceDigits.trim();
  if (!/^[0-2]$/.test(digits)) {
    errors.push(invalid('differenceDigits', '差の桁は 0〜2 の整数で入力してください'));
  }
  if (errors.length > 0) return { ok: false, value: null, errors, warnings: [] };
  return ok({
    cementThreshold: values['cementThreshold'] ?? '0',
    admixtureThreshold: values['admixtureThreshold'] ?? '0',
    waterThreshold: values['waterThreshold'] ?? '0',
    fineAggregateThreshold: values['fineAggregateThreshold'] ?? '0',
    coarseAggregateThreshold: values['coarseAggregateThreshold'] ?? '0',
    chemicalThreshold: values['chemicalThreshold'] ?? '0',
    differenceDigits: digits === '1' ? 1 : digits === '2' ? 2 : 0,
  });
}
