// u2（出荷の計算）の値の型。entities.md のとおり。
// 10 進の値は、文字列（10 進の文字）と null（空欄）。整数の項目（桁・区分・ビン番号・台数）は number で、計算には使わない。

/** 10 進の文字。書式は `-?(0|[1-9][0-9]*)(\.[0-9]+)?`、有効数字 28 桁以内、40 文字以内。 */
export type DecimalText = string;

/** 失敗の理由 1 件。message は固定の文で、入力の値を含めない。 */
export interface Problem {
  readonly field: string;
  readonly message: string;
}

/** 計算の結果の入れ物。失敗のときは数値を返さない（BR20.4）。 */
export type CalculationOutcome<T> =
  | { readonly ok: true; readonly value: T; readonly problems: readonly [] }
  | { readonly ok: false; readonly problems: readonly Problem[] };

/** ビン 1 つの定義。category は 1〜6（1 セメント・2 混和材・3 水・4 細骨材・5 粗骨材・6 混和剤）。 */
export interface BinSpec {
  readonly binNumber: number;
  readonly category: number;
  readonly decimalPlaces: number;
}

// --- 配合表単位量への反映（BR21） ---

export interface ReflectBin extends BinSpec {
  readonly ratio: DecimalText | null;
  readonly unitQuantity: DecimalText | null;
}
export interface ReflectInput {
  readonly bins: readonly ReflectBin[];
}
export interface ReflectResult {
  readonly tableUnitQuantities: readonly {
    readonly binNumber: number;
    readonly tableUnitQuantity: DecimalText | null;
  }[];
}

// --- 列の割り当て（BR22） ---

export interface ColumnBin {
  readonly binNumber: number;
  readonly category: number;
  readonly usedInMix: boolean;
}
export interface ColumnPlacement {
  readonly binNumber: number;
  readonly category: number;
  readonly slot: number;
}
export interface ColumnAssignment {
  readonly placements: readonly ColumnPlacement[];
  readonly unplaced: readonly { readonly binNumber: number; readonly reason: string }[];
}

// --- 順算（BR23） ---

export interface ForwardBin extends BinSpec {
  readonly instructionValue: DecimalText | null;
  readonly surfaceWaterRate: DecimalText | null;
}
export interface ForwardInput {
  readonly bins: readonly ForwardBin[];
  readonly volumeSurcharge: DecimalText | null;
  readonly batchVolume: DecimalText | null;
}
export interface ForwardResult {
  readonly binNumber: number;
  readonly volumeGuaranteed: DecimalText | null;
  readonly rounded: DecimalText | null;
  readonly surfaceWaterCorrection: DecimalText | null;
  readonly surfaceWaterCorrected: DecimalText | null;
  readonly capacityChanged: DecimalText | null;
  readonly settingValue: DecimalText | null;
  readonly settingUnitQuantity: DecimalText | null;
}
export interface ForwardOutput {
  readonly perBin: readonly ForwardResult[];
}

// --- 判定（BR24） ---

export interface JudgeBin extends BinSpec {
  readonly settingTotal: DecimalText | null;
  readonly measuredTotal: DecimalText | null;
}
export interface JudgeCriteria {
  /** キーは区分（1〜6）。未指定・null は 0 として扱う。 */
  readonly thresholds: Readonly<Partial<Record<number, DecimalText | null>>>;
  readonly differenceDigits: number;
}
export interface JudgeInput {
  readonly bins: readonly JudgeBin[];
  readonly quantity: DecimalText | null;
  readonly volumeSurcharge: DecimalText | null;
  readonly criteria: JudgeCriteria;
}
export interface JudgeBinResult {
  readonly binNumber: number;
  readonly category: number;
  readonly a: DecimalText | null;
  readonly b: DecimalText | null;
  readonly differencePercent: DecimalText | null;
  /** 差が空欄のとき null（判定なし）。 */
  readonly passed: boolean | null;
}
export interface JudgeAggregateResult {
  readonly category: 4 | 5;
  readonly a: DecimalText | null;
  readonly b: DecimalText | null;
  readonly differencePercent: DecimalText | null;
  readonly passed: boolean | null;
}
export interface JudgeResult {
  readonly perBin: readonly JudgeBinResult[];
  readonly aggregates: readonly JudgeAggregateResult[];
}

// --- 逆算（BR25） ---

export interface BackwardMeasured {
  readonly binNumber: number;
  readonly value: DecimalText | null;
  readonly surfaceWaterRate: DecimalText | null;
}
export interface BackwardBatch {
  readonly batchVolume: DecimalText | null;
  readonly measured: readonly BackwardMeasured[];
}
export interface BackwardInput {
  readonly bins: readonly BinSpec[];
  readonly batches: readonly BackwardBatch[];
  readonly volumeSurcharge: DecimalText | null;
}
export interface BackwardBinResult {
  readonly binNumber: number;
  /** q */
  readonly capacityChanged: DecimalText | null;
  /** r */
  readonly surfaceWaterCorrection: DecimalText | null;
  /** s */
  readonly surfaceWaterCorrected: DecimalText | null;
  /** t */
  readonly rounded: DecimalText | null;
  /** u */
  readonly volumeGuaranteed: DecimalText | null;
  /** v */
  readonly roundedGuaranteed: DecimalText | null;
}
export interface BackwardResult {
  /** batchIndex は、入力の batches の位置（0 から数える）。 */
  readonly perBatch: readonly {
    readonly batchIndex: number;
    readonly perBin: readonly BackwardBinResult[];
  }[];
  readonly backwardMixValues: readonly {
    readonly binNumber: number;
    readonly backwardMixValue: DecimalText | null;
  }[];
}

// --- 納入書の計算項目（BR26） ---

export interface DeliverySlip {
  readonly slipKey: string;
  readonly quantity: DecimalText | null;
  /** `HH:mm`。空欄（null）は可。 */
  readonly departureTime: string | null;
  readonly runningCount: number;
}
export interface MixTableValue {
  readonly binNumber: number;
  readonly category: number;
  readonly tableUnitQuantity: DecimalText;
  readonly decimalPlaces: number;
}
export interface DeliveryNoteInput {
  readonly targetSlipKey: string;
  readonly slips: readonly DeliverySlip[];
  readonly mixName: string | null;
  readonly mixTableValues: readonly MixTableValue[];
}
export interface DeliveryNoteItems {
  /** 小数 2 桁の固定桁（BR26.1）。対象の伝票がなければ null。 */
  readonly cumulativeQuantity: DecimalText | null;
  readonly concreteTypeSymbol: string;
  readonly cementTypeSymbol: string;
  /** 小数 1 桁の固定桁（BR26.3）。 */
  readonly waterCementRatio: DecimalText | null;
  readonly waterBinderRatio: DecimalText | null;
  readonly mixTable: readonly {
    readonly binNumber: number;
    readonly category: number;
    readonly slot: number;
    readonly tableUnitQuantity: DecimalText;
    readonly displayText: string;
  }[];
}
