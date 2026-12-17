import type { BackwardResult, BinSpec, ColumnPlacement } from '../../calc/index.ts';
import type { ReportRow, SlipSheet } from '../../shared/report.ts';
import type { Bin, ReportCriteria } from '../master/index.ts';
import { roundFixed } from './decimal.ts';
import { ReportStageError } from './errors.ts';
import { buildColumns, buildHeader } from './header.ts';
import { DEFAULT_LAYOUT } from './layout.ts';
import type { PageLayout } from './layout.ts';
import { paginateSlip } from './paginate.ts';
import type { Pagination } from './paginate.ts';
import { blocksOf } from './rowBlocks.ts';
import { buildRows } from './rows.ts';
import type { BatchValues, Presenter, RowData } from './rows.ts';
import {
  backwardInput,
  batchBinNumbers,
  binTotals,
  candidateBins,
  forwardInput,
  instructionValues,
  judgeInput,
  mixTableValues,
  specsOf,
} from './slipInputs.ts';
import type { SlipContext } from './slipInputs.ts';
import type { U2Gateway } from './u2Gateway.ts';
import { slipWarnings } from './warnings.ts';

// 1 伝票の組み立て（BR62〜BR64）。u2 を 1 ＋ B ＋ 2 回だけ呼ぶ（列の割り当て 1・順算 B〔バッチごと〕・判定 1・逆算 1）。
// ReportCalcProblem を投げうる（外側の繰り返しが伝票ごとに集める。BR60.4）。DB は読まない。

export interface SheetEnv {
  readonly calc: U2Gateway;
  readonly bins: ReadonlyMap<number, Bin>;
  readonly criteria: ReportCriteria;
  readonly printCriteria: boolean;
  readonly layout?: PageLayout;
}

/** ページの番号（pageNo・pageInSlip）を振る前の、1 伝票の帳票。 */
export interface BuiltSlip {
  readonly sheet: Omit<SlipSheet, 'pages'>;
  readonly pagination: Pagination;
  readonly warnings: readonly string[];
}

function presenterOf(calc: U2Gateway): Presenter {
  return {
    format: (value, digits, field) => calc.format(value, digits, field),
    round: (value, digits, field) => roundFixed(value, digits, field),
  };
}

function byBin<T extends { readonly binNumber: number }>(items: readonly T[]): Map<number, T> {
  return new Map(items.map((item) => [item.binNumber, item]));
}

/** バッチごとの順算（B 回）と、逆算の結果を、帳票の組み立て用の形に直す。 */
function batchValues(
  ctx: SlipContext,
  env: SheetEnv,
  specs: readonly BinSpec[],
  instruction: ReadonlyMap<number, string | null>,
  surcharge: string | null,
  backward: BackwardResult,
): BatchValues[] {
  return ctx.batches.map((entry, index) => {
    const back = backward.perBatch.find((p) => p.batchIndex === index);
    // 逆算の結果にバッチがなければ、空の値にせず、想定外の失敗にする（固定の文・値なし）。
    if (back === undefined) throw new ReportStageError('backward');
    return {
      batchNo: entry.batch.batchNo,
      volume: entry.batch.batchVolume,
      forward: byBin(env.calc.forward(forwardInput(specs, instruction, entry, surcharge)).perBin),
      backward: byBin(back.perBin),
      lines: new Map(entry.lines.map((line) => [line.binNumber, line])),
    };
  });
}

function rowsOf(
  ctx: SlipContext,
  env: SheetEnv,
  placements: readonly ColumnPlacement[],
): { rows: ReportRow[]; data: RowData } {
  const { calc, bins, criteria } = env;
  const surcharge = ctx.mix?.mix.volumeSurcharge ?? null;
  const specs = specsOf(placements, bins);
  const tableValues = mixTableValues(ctx.mix);
  const instruction = instructionValues(ctx, tableValues);
  const totals = binTotals(specs, ctx.batches);
  const backward = calc.backward(backwardInput(specs, ctx.batches, surcharge));
  const judged = calc.judge(judgeInput(specs, totals, ctx.slip, surcharge, criteria));
  const data: RowData = {
    columns: buildColumns(placements, bins),
    planValues: tableValues,
    instructions: instruction,
    batches: batchValues(ctx, env, specs, instruction, surcharge, backward),
    totals,
    judgeBins: byBin(judged.perBin),
    judgeAggregates: new Map(judged.aggregates.map((r) => [r.category, r])),
    backMix: new Map(backward.backwardMixValues.map((r) => [r.binNumber, r.backwardMixValue])),
    criteria,
    printCriteria: env.printCriteria,
    surchargeText: surcharge === null ? null : calc.format(surcharge, 3, 'volumeSurcharge'),
  };
  return { rows: buildRows(data, presenterOf(calc)), data };
}

export function buildSlipSheet(ctx: SlipContext, env: SheetEnv): BuiltSlip {
  const { placements } = env.calc.columns(candidateBins(ctx, env.bins));
  const { rows, data } = rowsOf(ctx, env, placements);
  return {
    sheet: {
      shipDate: ctx.slip.shipDate,
      shipNo: ctx.slip.shipNo,
      branchNo: ctx.slip.branchNo,
      slipNo: ctx.slip.slipNo,
      header: buildHeader(ctx, env.calc),
      columns: data.columns,
      batchTimes: ctx.batches.map((b) => b.batch.weighTime),
      rows,
    },
    pagination: paginateSlip(blocksOf(rows.map((r) => r.kind)), env.layout ?? DEFAULT_LAYOUT),
    warnings: slipWarnings({
      slip: ctx.slip,
      batchBins: batchBinNumbers(ctx.batches),
      placed: new Set(placements.map((p) => p.binNumber)),
      bins: env.bins,
    }),
  };
}
