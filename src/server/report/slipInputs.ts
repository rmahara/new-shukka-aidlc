import type {
  BackwardInput,
  BinSpec,
  ColumnBin,
  ColumnPlacement,
  ForwardInput,
  JudgeInput,
} from '../../calc/index.ts';
import type { BatchWithLines } from '../batch/index.ts';
import type { Bin, Contract, MixWithLines, ReportCriteria } from '../master/index.ts';
import type { PlanWithValues } from '../plan/index.ts';
import type { Slip } from '../slip/index.ts';
import { sumDecimals } from './decimal.ts';

// 伝票 → u2 の入力（BR62.1・BR63.1〜BR63.3）。u2 に渡すのは、列に入った（placements の）ビンだけ。
// 数値は計算しない。例外は、ビンごとの合計（バッチをまたぐ足し算。丸めない）。

const AGGREGATE_CATEGORIES: readonly number[] = [4, 5];

/** 1 つの伝票の組み立ての材料（読み出した値を、キーで引き直したもの）。 */
export interface SlipContext {
  readonly slip: Slip;
  readonly plan: PlanWithValues | undefined;
  readonly mix: MixWithLines | undefined;
  readonly contract: Contract | undefined;
  /** バッチ数の順。 */
  readonly batches: readonly BatchWithLines[];
}

export function isAggregate(category: number): boolean {
  return AGGREGATE_CATEGORIES.includes(category);
}

/** 区分が 1〜6 か。 */
export function isKnownCategory(category: number): boolean {
  return Number.isInteger(category) && category >= 1 && category <= 6;
}

/** 配合で使うビン（配合表単位量がある行）と、その値。 */
export function mixTableValues(mix: MixWithLines | undefined): Map<number, string> {
  const values = new Map<number, string>();
  for (const line of mix?.lines ?? []) {
    if (line.tableUnitQuantity !== null) values.set(line.binNumber, line.tableUnitQuantity);
  }
  return values;
}

/** 動荷重のビン番号（その伝票のバッチの明細にあるビン番号）。小さい順・重複なし。 */
export function batchBinNumbers(batches: readonly BatchWithLines[]): number[] {
  const numbers = new Set<number>();
  for (const batch of batches) for (const line of batch.lines) numbers.add(line.binNumber);
  return [...numbers].sort((a, b) => a - b);
}

/** 列の割り当てに渡す候補: 配合のビン ∪ 動荷重のビンのうち、ビンマスタにあり、使用中で、区分が 1〜6 のもの。 */
export function candidateBins(ctx: SlipContext, bins: ReadonlyMap<number, Bin>): ColumnBin[] {
  const inMix = new Set(mixTableValues(ctx.mix).keys());
  const all = new Set([...inMix, ...batchBinNumbers(ctx.batches)]);
  const candidates: ColumnBin[] = [];
  for (const binNumber of [...all].sort((a, b) => a - b)) {
    const bin = bins.get(binNumber);
    if (bin === undefined || !bin.isInUse || !isKnownCategory(bin.category)) continue;
    candidates.push({ binNumber, category: bin.category, usedInMix: inMix.has(binNumber) });
  }
  return candidates;
}

/** 出荷指示配合値: 予定の指示値があればそれ、なければ配合表単位量。配合の行がないビンは空欄。 */
export function instructionValues(
  ctx: SlipContext,
  tableValues: ReadonlyMap<number, string>,
): Map<number, string | null> {
  const planned = new Map((ctx.plan?.values ?? []).map((v) => [v.binNumber, v.instructionValue]));
  const result = new Map<number, string | null>();
  for (const [binNumber, table] of tableValues)
    result.set(binNumber, planned.get(binNumber) ?? table);
  return result;
}

export function specsOf(
  placements: readonly ColumnPlacement[],
  bins: ReadonlyMap<number, Bin>,
): BinSpec[] {
  return placements.map((p) => ({
    binNumber: p.binNumber,
    category: p.category,
    decimalPlaces: bins.get(p.binNumber)?.decimalPlaces ?? 0,
  }));
}

/** 順算の入力（1 バッチ）。表面水率は、骨材のビンで、そのバッチの明細にあればその値。 */
export function forwardInput(
  specs: readonly BinSpec[],
  instruction: ReadonlyMap<number, string | null>,
  batch: BatchWithLines,
  surcharge: string | null,
): ForwardInput {
  const lines = new Map(batch.lines.map((l) => [l.binNumber, l]));
  return {
    bins: specs.map((spec) => ({
      ...spec,
      instructionValue: instruction.get(spec.binNumber) ?? null,
      surfaceWaterRate: isAggregate(spec.category)
        ? (lines.get(spec.binNumber)?.surfaceWaterRate ?? null)
        : null,
    })),
    volumeSurcharge: surcharge,
    batchVolume: batch.batch.batchVolume,
  };
}

export interface BinTotals {
  readonly setting: string | null;
  readonly measured: string | null;
}

/** ビンごとの、全バッチの設定値・計量値の合計（10 進の足し算。丸めない。明細がなければ null）。 */
export function binTotals(
  specs: readonly BinSpec[],
  batches: readonly BatchWithLines[],
): Map<number, BinTotals> {
  const totals = new Map<number, BinTotals>();
  for (const spec of specs) {
    const lines = batches.flatMap((b) => b.lines.filter((l) => l.binNumber === spec.binNumber));
    const field = `bins[${spec.binNumber}]`;
    totals.set(spec.binNumber, {
      setting: sumDecimals(
        lines.map((l) => l.settingValue),
        `${field}.settingTotal`,
      ),
      measured: sumDecimals(
        lines.map((l) => l.measuredValue),
        `${field}.measuredTotal`,
      ),
    });
  }
  return totals;
}

/** 判定の入力。基準は、区分ごと（1 セメント・2 混和材・3 水・4 細骨材・5 粗骨材・6 混和剤）。 */
export function judgeInput(
  specs: readonly BinSpec[],
  totals: ReadonlyMap<number, BinTotals>,
  slip: Slip,
  surcharge: string | null,
  criteria: ReportCriteria,
): JudgeInput {
  return {
    bins: specs.map((spec) => ({
      ...spec,
      settingTotal: totals.get(spec.binNumber)?.setting ?? null,
      measuredTotal: totals.get(spec.binNumber)?.measured ?? null,
    })),
    quantity: slip.quantity,
    volumeSurcharge: surcharge,
    criteria: {
      thresholds: {
        1: criteria.cementThreshold,
        2: criteria.admixtureThreshold,
        3: criteria.waterThreshold,
        4: criteria.fineAggregateThreshold,
        5: criteria.coarseAggregateThreshold,
        6: criteria.chemicalThreshold,
      },
      differenceDigits: criteria.differenceDigits,
    },
  };
}

/** 逆算の入力。バッチ数の順。列に入らなかったビンの明細は渡さない。 */
export function backwardInput(
  specs: readonly BinSpec[],
  batches: readonly BatchWithLines[],
  surcharge: string | null,
): BackwardInput {
  const placed = new Map(specs.map((s) => [s.binNumber, s]));
  return {
    bins: specs,
    batches: batches.map((batch) => ({
      batchVolume: batch.batch.batchVolume,
      measured: batch.lines
        .filter((l) => placed.has(l.binNumber))
        .map((l) => ({
          binNumber: l.binNumber,
          value: l.measuredValue,
          surfaceWaterRate: isAggregate(placed.get(l.binNumber)?.category ?? 0)
            ? l.surfaceWaterRate
            : null,
        })),
    })),
    volumeSurcharge: surcharge,
  };
}
