import { fail, ok } from '../../shared/result.ts';
import type { Result, ResultError } from '../../shared/result.ts';
import { FORMULA_LINES } from './labels.ts';
import type { ReportPage, SlipSheet, UnitWeighingReport } from '../../shared/report.ts';
import type { BatchWithLines } from '../batch/index.ts';
import type { Contract, MixWithLines } from '../master/index.ts';
import type { PlanWithValues } from '../plan/index.ts';
import type { Slip } from '../slip/index.ts';
import { slipKeyLog, slipLabel } from './display.ts';
import { ReportCalcProblem } from './errors.ts';
import { MAX_FAILED_SLIPS, MAX_PAGES, PAGES_LIMIT_MESSAGE } from './limits.ts';
import { buildSlipSheet } from './slipSheet.ts';
import type { BuiltSlip, SheetEnv } from './slipSheet.ts';
import type { SlipContext } from './slipInputs.ts';
import type { ReportMeasureParts, ReportSource, UnitWeighingCondition } from './types.ts';

// 単位量計量印字記録の組み立て（BR60.4・BR61.2・BR64.1）。DB は読まない。

function key(s: { shipDate: string; shipNo: number; branchNo: number; slipNo: number }): string {
  return slipKeyLog(s);
}

function groupBatches(batches: readonly BatchWithLines[]): Map<string, BatchWithLines[]> {
  const grouped = new Map<string, BatchWithLines[]>();
  for (const entry of batches) {
    const k = key(entry.batch);
    grouped.set(k, [...(grouped.get(k) ?? []), entry]);
  }
  for (const list of grouped.values()) list.sort((a, b) => a.batch.batchNo - b.batch.batchNo);
  return grouped;
}

function contextsOf(source: ReportSource): SlipContext[] {
  const batches = groupBatches(source.batches);
  const plans = new Map<string, PlanWithValues>(
    source.plans.map((p) => [`${p.plan.shipDate}|${p.plan.shipNo}|${p.plan.branchNo}`, p]),
  );
  const mixes = new Map<string, MixWithLines>(
    source.mixes.map((m) => [m.mix.mixNumber.toLowerCase(), m]),
  );
  const contracts = new Map<string, Contract>(
    source.contracts.map((c) => [c.contractCode.toLowerCase(), c]),
  );
  return source.slips.map((slip: Slip) => ({
    slip,
    plan: plans.get(`${slip.shipDate}|${slip.shipNo}|${slip.branchNo}`),
    mix: mixes.get(slip.mixNumber.toLowerCase()),
    contract: contracts.get(slip.contractCode.toLowerCase()),
    batches: batches.get(key(slip)) ?? [],
  }));
}

interface Failure {
  readonly label: string;
  readonly fields: readonly string[];
}

function failureResult(failures: readonly Failure[]): Result<never> {
  const shown = failures.slice(0, MAX_FAILED_SLIPS);
  const errors: ResultError[] = shown.map((f) => ({
    kind: 'invalid_input',
    field: '',
    message: `${f.label} の帳票を作れませんでした。`,
    details: { problems: f.fields },
  }));
  const omitted = failures.length - shown.length;
  if (omitted > 0) {
    errors.push({
      kind: 'invalid_input',
      field: '',
      message: `ほかに ${omitted} 件の伝票も作れませんでした。`,
      details: { omitted },
    });
  }
  return { ok: false, value: null, errors, warnings: [] };
}

function numberPages(sheet: BuiltSlip, firstPageNo: number): { pages: ReportPage[]; next: number } {
  const pages = sheet.pagination.pages.map((p, index) => ({
    pageNo: firstPageNo + index,
    pageInSlip: index + 1,
    rowFrom: p.rowFrom,
    rowTo: p.rowTo,
    rowScale: sheet.pagination.rowScale,
    showFormula: p.showFormula,
  }));
  return { pages, next: firstPageNo + pages.length };
}

export interface UnitWeighingBuild {
  readonly result: Result<UnitWeighingReport>;
  readonly parts: ReportMeasureParts;
}

export function buildUnitWeighing(
  source: ReportSource,
  condition: UnitWeighingCondition,
  env: Omit<SheetEnv, 'bins' | 'criteria' | 'printCriteria'>,
): UnitWeighingBuild {
  const bins = new Map(source.bins.map((b) => [b.binNumber, b]));
  const built: { ctx: SlipContext; value: BuiltSlip }[] = [];
  const failures: Failure[] = [];
  for (const ctx of contextsOf(source)) {
    try {
      const value = buildSlipSheet(ctx, {
        ...env,
        bins,
        criteria: source.criteria,
        printCriteria: condition.printCriteria,
      });
      built.push({ ctx, value });
    } catch (error: unknown) {
      if (!(error instanceof ReportCalcProblem)) throw error;
      failures.push({
        label: slipLabel(ctx.slip),
        fields: [...new Set(error.problems.map((p) => p.field))],
      });
    }
  }
  const base = { slipCount: source.slips.length, printCriteria: condition.printCriteria };
  if (failures.length > 0) {
    return {
      result: failureResult(failures),
      parts: {
        ...base,
        pageCount: null,
        warningCount: 0,
        failedSlips: failures.slice(0, MAX_FAILED_SLIPS).map((f) => f.label),
        failedFields: [...new Set(failures.flatMap((f) => f.fields))],
        omittedSlips: Math.max(0, failures.length - MAX_FAILED_SLIPS),
      },
    };
  }
  return assemble(built, source, condition, base);
}

function assemble(
  built: readonly { ctx: SlipContext; value: BuiltSlip }[],
  source: ReportSource,
  condition: UnitWeighingCondition,
  base: { slipCount: number; printCriteria: boolean },
): UnitWeighingBuild {
  const slips: SlipSheet[] = [];
  const warnings: string[] = [];
  let next = 1;
  for (const { value } of built) {
    const numbered = numberPages(value, next);
    next = numbered.next;
    slips.push({ ...value.sheet, pages: numbered.pages });
    warnings.push(...value.warnings);
  }
  const pageCount = next - 1;
  const parts: ReportMeasureParts = {
    ...base,
    pageCount,
    warningCount: warnings.length,
    failedSlips: [],
    failedFields: [],
    omittedSlips: 0,
  };
  if (pageCount > MAX_PAGES) {
    return {
      result: fail('invalid_input', PAGES_LIMIT_MESSAGE, { field: 'shipDateFrom' }),
      parts: { ...parts, pageCount: null, warningCount: 0 },
    };
  }
  return {
    result: ok({
      shipDateFrom: condition.shipDateFrom,
      shipDateTo: condition.shipDateTo,
      shipNoFrom: condition.shipNoFrom,
      shipNoTo: condition.shipNoTo,
      printCriteria: condition.printCriteria,
      differenceDigits: source.criteria.differenceDigits,
      companyName: source.company.companyName,
      formulaLines: FORMULA_LINES,
      slips,
      slipCount: slips.length,
      pageCount,
      warnings,
    }),
    parts,
  };
}
