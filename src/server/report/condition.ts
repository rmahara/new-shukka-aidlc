import { digitsToInt, isValidShipDate } from '../plan/index.ts';
import { MAX_QUERY_VALUE_LENGTH } from './limits.ts';
import type { UnitWeighingCondition } from './types.ts';

// 単位量計量印字記録の query の検査（BR61.1。純粋な関数）。欄ごとの誤りをすべて集め、入力の値は文に入れない。
// 画面（src/web/report/reportChecks.ts）は、同じ文を持つ（突き合わせのテストあり）。

export interface FieldIssue {
  readonly field: string;
  readonly message: string;
}

export type ParsedCondition =
  | { readonly ok: true; readonly value: UnitWeighingCondition }
  | { readonly ok: false; readonly issues: readonly FieldIssue[] };

export const SHIP_NO_FORM_MESSAGE =
  '出荷No は 001、001-01、001-01-02 の形（出荷No、出荷No-枝番、出荷No-枝番-伝票No）で入力してください。';
export const SHIP_NO_RANGE_MESSAGE =
  '出荷No は 001、001-01、001-01-02 の形（出荷No 1〜999、枝番 1〜99、伝票No 1〜999）で入力してください。';
export const SHIP_DATE_ORDER_MESSAGE = '出荷日の開始が終了より後になっています。';
export const SHIP_NO_ORDER_MESSAGE = '出荷No の開始が終了より後になっています。';
export const PRINT_CRITERIA_MESSAGE =
  '「合否判定基準を印字する」は true か false で指定してください。';
export const QUERY_SHAPE_MESSAGE =
  '指定の形が正しくありません。同じ項目を 2 回以上指定できません。';
export const QUERY_LENGTH_MESSAGE = `入力が長すぎます（${MAX_QUERY_VALUE_LENGTH} 文字まで）。`;

export function shipDateMessage(label: string): string {
  return `${label}は yyyy-MM-dd の形（2000〜2099 年）で入力してください`;
}

const SHIP_NO_PATTERN = /^(\d{3})(?:-(\d{2,3})(?:-(\d{2,3}))?)?$/;
const DATE_LABELS = { shipDateFrom: '出荷日（開始）', shipDateTo: '出荷日（終了）' } as const;

type Raw =
  | { readonly kind: 'ok'; readonly text: string }
  | { readonly kind: 'bad'; readonly message: string };

/** 項目を、自分の項目として読む（`__proto__` などを読まない）。文字 1 つだけを受け付ける。 */
function rawOf(query: unknown, name: string): Raw | null {
  if (typeof query !== 'object' || query === null || !Object.hasOwn(query, name)) return null;
  const value = (query as Record<string, unknown>)[name];
  if (value === undefined) return null;
  if (typeof value !== 'string') return { kind: 'bad', message: QUERY_SHAPE_MESSAGE };
  if (value.length > MAX_QUERY_VALUE_LENGTH) return { kind: 'bad', message: QUERY_LENGTH_MESSAGE };
  return { kind: 'ok', text: value.trim() };
}

/** 出荷No の端の検査。範囲外の番号は、形の誤りと別の文にする。誤りなら文を返す。 */
function shipNoIssue(text: string): string | null {
  const match = SHIP_NO_PATTERN.exec(text);
  if (match === null) return SHIP_NO_FORM_MESSAGE;
  const parts = [
    { digits: match[1], max: 999 },
    { digits: match[2], max: 99 },
    { digits: match[3], max: 999 },
  ];
  for (const { digits, max } of parts) {
    if (digits === undefined) continue;
    const value = digitsToInt(digits);
    if (value === null || value < 1 || value > max) return SHIP_NO_RANGE_MESSAGE;
  }
  return null;
}

/** 短い方の長さまでの文字で、文字コード順に比べる（`002-01` と `002` は誤りにしない）。 */
function shipNoReversed(from: string, to: string): boolean {
  const length = Math.min(from.length, to.length);
  return from.slice(0, length) > to.slice(0, length);
}

function dateIssues(
  query: unknown,
  name: 'shipDateFrom' | 'shipDateTo',
  issues: FieldIssue[],
): string | null {
  const raw = rawOf(query, name);
  if (raw?.kind === 'bad') {
    issues.push({ field: name, message: raw.message });
    return null;
  }
  const text = raw?.text ?? '';
  if (!isValidShipDate(text)) {
    issues.push({ field: name, message: shipDateMessage(DATE_LABELS[name]) });
    return null;
  }
  return text;
}

function shipNoIssues(
  query: unknown,
  name: 'shipNoFrom' | 'shipNoTo',
  issues: FieldIssue[],
): string | null {
  const raw = rawOf(query, name);
  if (raw === null) return '';
  if (raw.kind === 'bad') {
    issues.push({ field: name, message: raw.message });
    return null;
  }
  if (raw.text === '') return '';
  const message = shipNoIssue(raw.text);
  if (message !== null) {
    issues.push({ field: name, message });
    return null;
  }
  return raw.text;
}

function printCriteriaOf(query: unknown, issues: FieldIssue[]): boolean | null {
  const raw = rawOf(query, 'printCriteria');
  if (raw === null) return true;
  if (raw.kind === 'ok' && (raw.text === 'true' || raw.text === 'false')) {
    return raw.text === 'true';
  }
  issues.push({
    field: 'printCriteria',
    message: raw.kind === 'bad' ? raw.message : PRINT_CRITERIA_MESSAGE,
  });
  return null;
}

/** 5 項目だけを読む（知らない項目は無視する。基準・差の桁の項目も無視される）。 */
export function parseUnitWeighingQuery(query: unknown): ParsedCondition {
  const issues: FieldIssue[] = [];
  const shipDateFrom = dateIssues(query, 'shipDateFrom', issues);
  const shipDateTo = dateIssues(query, 'shipDateTo', issues);
  const shipNoFrom = shipNoIssues(query, 'shipNoFrom', issues);
  const shipNoTo = shipNoIssues(query, 'shipNoTo', issues);
  const printCriteria = printCriteriaOf(query, issues);
  if (shipDateFrom !== null && shipDateTo !== null && shipDateFrom > shipDateTo) {
    issues.push({ field: 'shipDateFrom', message: SHIP_DATE_ORDER_MESSAGE });
  }
  if (
    shipNoFrom !== null &&
    shipNoTo !== null &&
    shipNoFrom !== '' &&
    shipNoTo !== '' &&
    shipNoReversed(shipNoFrom, shipNoTo)
  ) {
    issues.push({ field: 'shipNoFrom', message: SHIP_NO_ORDER_MESSAGE });
  }
  if (
    issues.length > 0 ||
    shipDateFrom === null ||
    shipDateTo === null ||
    shipNoFrom === null ||
    shipNoTo === null ||
    printCriteria === null
  ) {
    return { ok: false, issues };
  }
  return { ok: true, value: { shipDateFrom, shipDateTo, shipNoFrom, shipNoTo, printCriteria } };
}
