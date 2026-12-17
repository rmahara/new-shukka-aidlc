import type {
  BackwardBinResult,
  ForwardResult,
  JudgeAggregateResult,
  JudgeBinResult,
} from '../../calc/index.ts';
import type { ReportColumn, ReportRow } from '../../shared/report.ts';
import type { BatchLine } from '../batch/index.ts';
import type { ReportCriteria } from '../master/index.ts';
import { formatCriterion, formatDifference } from './display.ts';
import { VERDICT_FAILED, VERDICT_PASSED } from './labels.ts';
import { ROW_SPECS } from './rowSpecs.ts';
import type { RowSpec } from './rowSpecs.ts';
import { isAggregate } from './slipInputs.ts';
import type { BinTotals } from './slipInputs.ts';

// 24 種の行の組み立て（BR63.1〜BR63.4）。値は、u2 が返した文字を、行ごとの桁の決まり（rowSpecs）で表示用の文字にする。
// 数値は計算しない。空欄は空の文字、-0 は 0。

/** 表示用の文字にする道具（u2 の formatDecimal と、u7 の表示用の丸め）。 */
export interface Presenter {
  format(value: string, digits: number, field: string): string;
  round(value: string, digits: number, field: string): string;
}

export interface BatchValues {
  readonly batchNo: number;
  readonly volume: string;
  readonly forward: ReadonlyMap<number, ForwardResult>;
  readonly backward: ReadonlyMap<number, BackwardBinResult>;
  readonly lines: ReadonlyMap<number, BatchLine>;
}

export interface RowData {
  readonly columns: readonly ReportColumn[];
  /** 配合表単位量（配合のビン）。 */
  readonly planValues: ReadonlyMap<number, string>;
  readonly instructions: ReadonlyMap<number, string | null>;
  readonly batches: readonly BatchValues[];
  readonly totals: ReadonlyMap<number, BinTotals>;
  readonly judgeBins: ReadonlyMap<number, JudgeBinResult>;
  readonly judgeAggregates: ReadonlyMap<number, JudgeAggregateResult>;
  readonly backMix: ReadonlyMap<number, string | null>;
  readonly criteria: ReportCriteria;
  readonly printCriteria: boolean;
  /** 容積割増の表示用の文字（配合がなければ null）。見出しの e・u に入れる。 */
  readonly surchargeText: string | null;
}

interface Cell {
  readonly text: string;
  readonly failed: boolean;
}

const EMPTY: Cell = { text: '', failed: false };

function thresholdOf(criteria: ReportCriteria, category: number): string {
  const byCategory = [
    criteria.cementThreshold,
    criteria.admixtureThreshold,
    criteria.waterThreshold,
    criteria.fineAggregateThreshold,
    criteria.coarseAggregateThreshold,
    criteria.chemicalThreshold,
  ];
  return byCategory[category - 1] ?? '0';
}

function digitsOf(spec: RowSpec, column: ReportColumn): number {
  if (spec.digits === 'keta') return column.decimalPlaces;
  if (spec.digits === 'keta1') return column.decimalPlaces + 1;
  return spec.digits;
}

function present(spec: RowSpec, column: ReportColumn, raw: string | null, p: Presenter): string {
  if (raw === null || raw === '') return '';
  if (spec.tool === 'asIs') return raw;
  const digits = digitsOf(spec, column);
  return spec.tool === 'format'
    ? p.format(raw, digits, spec.kind)
    : p.round(raw, digits, spec.kind);
}

/** 行の元の値（u2 の結果・読み出した値）。丸め直す前の文字。 */
function rawValue(
  kind: RowSpec['kind'],
  column: ReportColumn,
  data: RowData,
  batch: BatchValues | undefined,
): string | null {
  const bin = column.binNumber;
  const forward = batch?.forward.get(bin);
  const backward = batch?.backward.get(bin);
  switch (kind) {
    case 'planValue':
      return data.planValues.get(bin) ?? null;
    case 'instructionValue':
      return data.instructions.get(bin) ?? null;
    case 'volumeGuaranteed':
      return forward?.volumeGuaranteed ?? null;
    case 'rounded':
      return forward?.rounded ?? null;
    case 'surfaceWaterRate':
      return isAggregate(column.category)
        ? (batch?.lines.get(bin)?.surfaceWaterRate ?? null)
        : null;
    case 'surfaceWaterCorrectionValue':
      return forward?.surfaceWaterCorrection ?? null;
    case 'surfaceWaterCorrected':
      return forward?.surfaceWaterCorrected ?? null;
    case 'capacityChanged':
      return forward?.capacityChanged ?? null;
    case 'settingValue':
      return forward?.settingValue ?? null;
    case 'settingUnitQuantity':
      return forward?.settingUnitQuantity ?? null;
    case 'measuredValue':
      return batch?.lines.get(bin)?.measuredValue ?? null;
    case 'measuredTotal':
      return data.totals.get(bin)?.measured ?? null;
    case 'backCapacityChanged':
      return backward?.capacityChanged ?? null;
    case 'backSurfaceWaterCorrectionValue':
      return backward?.surfaceWaterCorrection ?? null;
    case 'backSurfaceWaterCorrected':
      return backward?.surfaceWaterCorrected ?? null;
    case 'backRounded':
      return backward?.rounded ?? null;
    case 'backVolumeGuaranteed':
      return backward?.volumeGuaranteed ?? null;
    case 'backRoundedGuaranteed':
      return backward?.roundedGuaranteed ?? null;
    case 'backMixValue':
      return data.backMix.get(bin) ?? null;
    default:
      return null;
  }
}

/** 骨材の列の結合: 区分ごとの最初の列に、計の値を入れる。 */
function firstColumnOfCategory(columns: readonly ReportColumn[]): Map<number, number> {
  const firsts = new Map<number, number>();
  columns.forEach((c, index) => {
    if (isAggregate(c.category) && !firsts.has(c.category)) firsts.set(c.category, index);
  });
  return firsts;
}

interface Judged {
  readonly a: string | null;
  readonly b: string | null;
  readonly difference: string | null;
  readonly passed: boolean | null;
}

function judgedOf(
  column: ReportColumn,
  index: number,
  data: RowData,
  firsts: Map<number, number>,
): Judged | null {
  if (!isAggregate(column.category)) {
    const r = data.judgeBins.get(column.binNumber);
    return {
      a: r?.a ?? null,
      b: r?.b ?? null,
      difference: r?.differencePercent ?? null,
      passed: r?.passed ?? null,
    };
  }
  if (firsts.get(column.category) !== index) return null;
  const r = data.judgeAggregates.get(column.category);
  return {
    a: r?.a ?? null,
    b: r?.b ?? null,
    difference: r?.differencePercent ?? null,
    passed: r?.passed ?? null,
  };
}

function mergedCell(
  spec: RowSpec,
  column: ReportColumn,
  judged: Judged | null,
  data: RowData,
  p: Presenter,
): Cell {
  if (judged === null) return EMPTY;
  const aggregate = isAggregate(column.category);
  const digits = column.decimalPlaces + 1;
  const quantity = (raw: string | null): string => {
    if (raw === null || raw === '') return '';
    return aggregate ? p.round(raw, digits, spec.kind) : raw; // 計は u2 が丸めない値で返す
  };
  switch (spec.kind) {
    case 'targetUnitQuantity':
      return { text: quantity(judged.a), failed: false };
    case 'averageUnitQuantity':
      return { text: quantity(judged.b), failed: false };
    case 'difference':
      return { text: formatDifference(judged.difference), failed: false };
    case 'criterion':
      return judged.passed === null
        ? EMPTY
        : { text: formatCriterion(thresholdOf(data.criteria, column.category)), failed: false };
    default:
      if (judged.passed === null) return EMPTY;
      return judged.passed
        ? { text: VERDICT_PASSED, failed: false }
        : { text: VERDICT_FAILED, failed: true };
  }
}

function labelOf(spec: RowSpec, data: RowData, show: boolean): string {
  if (!show) return '';
  if (!spec.surcharge || data.surchargeText === null) return spec.label;
  return `${spec.label}（${data.surchargeText}）`;
}

function buildRow(
  spec: RowSpec,
  data: RowData,
  p: Presenter,
  firsts: Map<number, number>,
  batch: BatchValues | undefined,
  showLabel: boolean,
): ReportRow {
  const cells: Cell[] = data.columns.map((column, index) =>
    spec.merged
      ? mergedCell(spec, column, judgedOf(column, index, data, firsts), data, p)
      : { text: present(spec, column, rawValue(spec.kind, column, data, batch), p), failed: false },
  );
  return {
    kind: spec.kind,
    label: labelOf(spec, data, showLabel),
    subLabel:
      spec.neri && batch !== undefined ? `(${p.format(batch.volume, 2, 'batchVolume')}m3)` : '',
    unit: spec.unit,
    batchNo: batch?.batchNo ?? null,
    cells: cells.map((c) => c.text),
    merged: spec.merged,
    failedCells: spec.kind === 'verdict' ? cells.flatMap((c, i) => (c.failed ? [i] : [])) : [],
  };
}

/** 帳票の印字行（順算 → 判定 → 逆算）。printCriteria が OFF なら、基準の行を作らない。 */
export function buildRows(data: RowData, p: Presenter): ReportRow[] {
  const firsts = firstColumnOfCategory(data.columns);
  const rows: ReportRow[] = [];
  for (const spec of ROW_SPECS) {
    if (spec.kind === 'criterion' && !data.printCriteria) continue;
    if (!spec.batch) {
      rows.push(buildRow(spec, data, p, firsts, undefined, true));
      continue;
    }
    data.batches.forEach((batch, index) =>
      rows.push(buildRow(spec, data, p, firsts, batch, index === 0)),
    );
  }
  return rows;
}
