import Decimal from 'decimal.js';
import { dataError } from '../common/errors.ts';
import type { Problem } from '../common/errors.ts';
import { slipKeyId } from './truthSchema.ts';
import type { Truth, TruthUnitSlip } from './truthSchema.ts';

// 正解データの検算（NFR7.57(3)）。手で控えた値の誤記を見つける。不一致は ToolError（データの失敗。値を持たない）。

/** 控えるべき伝票の数の下限（小数桁・複数ページ・不合格・バッチ 0/1/複数を含む選び方を、利用者が満たす）。 */
export const MIN_SLIPS = 6;

const NUMERIC_LIKE = /^[0-9.,+\-%\s]+$/;
const STRICT_NUMBER = /^-?[0-9]+(\.[0-9]+)?%?$/;

function fail(column: string, table = 'truth'): Problem {
  return { table, column, reason: 'mismatch' };
}

function failShape(column: string): Problem {
  return { table: 'truth', column, reason: 'shape' };
}

function throwIf(problems: readonly Problem[]): void {
  if (problems.length > 0)
    throw dataError(problems.slice(0, 50), Math.max(0, problems.length - 50));
}

function countProblems(truth: Truth): Problem[] {
  const rows = truth.unitWeighing.reduce((sum, s) => sum + s.rows.length, 0);
  const out: Problem[] = [];
  if (truth.declared.deliveryNotes !== truth.deliveryNotes.length) {
    out.push(fail('declared.deliveryNotes'));
  }
  if (truth.declared.unitWeighingSlips !== truth.unitWeighing.length) {
    out.push(fail('declared.unitWeighingSlips'));
  }
  if (truth.declared.unitWeighingRows !== rows) out.push(fail('declared.unitWeighingRows'));
  return out;
}

/** 数に見える値は、固定桁の書式（符号・小数点だけ。桁区切りなし）に合うこと。 */
function badFormat(value: string): boolean {
  return /[0-9]/.test(value) && NUMERIC_LIKE.test(value) && !STRICT_NUMBER.test(value);
}

function formatProblems(truth: Truth): Problem[] {
  const out: Problem[] = [];
  for (const note of truth.deliveryNotes) {
    if (Object.values(note.items).some(badFormat)) out.push(failShape('deliveryNotes.items'));
  }
  for (const slip of truth.unitWeighing) {
    if (slip.rows.some((r) => r.cells.some(badFormat))) out.push(failShape('unitWeighing.cells'));
  }
  return out;
}

function columnSum(slip: TruthUnitSlip, kind: string, column: number): Decimal | null {
  let sum = new Decimal(0);
  for (const row of slip.rows.filter((r) => r.kind === kind)) {
    const cell = row.cells[column] ?? '';
    if (cell === '') continue;
    if (!STRICT_NUMBER.test(cell)) return null;
    sum = sum.plus(new Decimal(cell));
  }
  return sum;
}

function sumProblems(slip: TruthUnitSlip): Problem[] {
  const out: Problem[] = [];
  for (const check of slip.sumChecks ?? []) {
    const total = slip.rows.find((r) => r.kind === check.totalKind);
    if (total === undefined) {
      out.push(fail('unitWeighing.sumChecks'));
      continue;
    }
    total.cells.forEach((cell, column) => {
      if (cell === '') return;
      const sum = columnSum(slip, check.rowKind, column);
      const same = sum !== null && STRICT_NUMBER.test(cell) && sum.equals(new Decimal(cell));
      if (!same) out.push(fail('unitWeighing.sumChecks'));
    });
  }
  return out;
}

/** 読み込み時の検算（DB に頼らない）: 件数・書式・合計。 */
export function checkTruth(truth: Truth): void {
  throwIf([
    ...countProblems(truth),
    ...formatProblems(truth),
    ...truth.unitWeighing.flatMap(sumProblems),
  ]);
}

function slipIds(truth: Truth): Set<string> {
  return new Set([
    ...truth.deliveryNotes.map((n) => slipKeyId(n.key)),
    ...truth.unitWeighing.map((s) => slipKeyId(s.key)),
  ]);
}

export interface Coverage {
  /** 正解データに含まれる伝票の数。 */
  readonly slips: number;
  /** DB のビン（使用中）の小数桁のうち、控えの伝票に含まれないもの。 */
  readonly uncoveredDecimalPlaces: readonly number[];
}

/**
 * 6 伝票以上（DB の伝票が 6 に満たないときは全件）。小数桁 0〜4 の網羅は、要約の表示（失敗にしない）。
 */
export function checkCoverage(
  truth: Truth,
  slipsInDb: number,
  dbDecimalPlaces: readonly number[],
): Coverage {
  const slips = slipIds(truth).size;
  // 控えが 0 伝票のときは、ここでは止めず、比べた値が 0 件として、run が終了コード 1 にする（0 や 5 にしない）。
  if (slips > 0 && slips < Math.min(MIN_SLIPS, slipsInDb)) throwIf([fail('slips')]);
  const covered = new Set(truth.unitWeighing.flatMap((s) => s.decimalPlaces ?? []));
  const uncovered = [...new Set(dbDecimalPlaces)].filter((p) => !covered.has(p)).sort();
  return { slips, uncoveredDecimalPlaces: uncovered };
}

function noteSignature(truth: Truth): Map<string, string> {
  return new Map(truth.deliveryNotes.map((n) => [slipKeyId(n.key), JSON.stringify(n.items)]));
}

function unitSignature(truth: Truth): Map<string, string> {
  return new Map(truth.unitWeighing.map((s) => [slipKeyId(s.key), JSON.stringify(s.rows)]));
}

function differing(a: Map<string, string>, b: Map<string, string>): number {
  let n = 0;
  for (const [key, value] of b) if (a.get(key) !== value) n += 1;
  return n;
}

/** 同じ伝票を別に控えた 2 つ目（日を置いた控え）が、文字で一致すること。 */
export function checkRecheck(main: Truth, recheck: Truth): void {
  const problems: Problem[] = [];
  if (differing(noteSignature(main), noteSignature(recheck)) > 0) {
    problems.push(fail('deliveryNotes', 'truth-recheck'));
  }
  if (differing(unitSignature(main), unitSignature(recheck)) > 0) {
    problems.push(fail('unitWeighing', 'truth-recheck'));
  }
  throwIf(problems);
}
