// u6 の画面が、API（C8 の /api/batches）とやり取りする値の型。数量は 10 進の文字（number にしない）。

export interface SlipKey {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}

export interface BatchKey extends SlipKey {
  readonly batchNo: number;
}

export interface BatchRow extends BatchKey {
  readonly dailyBatchCount: number;
  readonly weighTime: string;
  readonly batchVolume: string;
  readonly vehicleNumber: string;
  readonly mixNumber: string;
  readonly siteName: string;
}

export interface SlipChoice extends SlipKey {
  readonly label: string;
  readonly mixNumber: string;
  readonly mixName: string;
  readonly quantity: string;
  readonly nextBatchNo: number | null;
}

export interface BinInfo {
  readonly binNumber: number;
  readonly binSymbol: string;
  readonly materialName: string;
  readonly category: number;
  readonly decimalPlaces: number;
}

export interface BatchListValue {
  readonly shipDate: string;
  readonly dates: readonly string[];
  readonly batches: readonly BatchRow[];
  readonly slips: readonly SlipChoice[];
  readonly nextDailyBatchCount: number | null;
  readonly bins: readonly BinInfo[];
}

export interface BatchValue extends BatchKey {
  readonly dailyBatchCount: number;
  readonly weighTime: string;
  readonly batchVolume: string;
}

export interface BatchLineValue {
  readonly binNumber: number;
  readonly settingValue: string;
  readonly measuredValue: string;
  readonly surfaceWaterRate: string | null;
}

export interface BatchDetailValue {
  readonly batch: BatchValue;
  readonly lines: readonly BatchLineValue[];
  readonly bins: readonly BinInfo[];
}

/** 入力欄の値（すべて文字）。slipId は伝票の選択（`出荷No-枝番-伝票No`）。 */
export interface BatchForm {
  readonly slipId: string;
  readonly batchNo: string;
  readonly dailyBatchCount: string;
  readonly weighTime: string;
  readonly batchVolume: string;
}

/** 1 ビンの入力（文字）。 */
export interface LineForm {
  readonly settingValue: string;
  readonly measuredValue: string;
  readonly surfaceWaterRate: string;
}

/** ビン番号ごとの入力。 */
export type LineForms = Readonly<Record<number, LineForm>>;

export interface LineBody {
  readonly binNumber: number;
  readonly settingValue: string;
  readonly measuredValue: string;
  readonly surfaceWaterRate: string;
}

export interface BatchCreateBody extends SlipKey {
  readonly batchNo: number;
  readonly dailyBatchCount: number;
  readonly weighTime: string;
  readonly batchVolume: string;
  readonly lines: readonly LineBody[];
}

export interface BatchUpdateBody {
  readonly dailyBatchCount: number;
  readonly weighTime: string;
  readonly batchVolume: string;
  readonly lines: readonly LineBody[];
}
