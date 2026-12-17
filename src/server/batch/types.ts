// u6（動荷重＝バッチ）の値の型。entities.md のとおり。
// 数量は 10 進の文字（number にしない）。番号は整数だが、計算には使わない。

import type { SlipKey } from '../slip/index.ts';

export type { SlipKey };

export interface BatchKey extends SlipKey {
  /** バッチ数（その伝票の中の番号）。 */
  readonly batchNo: number;
}

/** バッチ（Batch）。 */
export interface Batch extends BatchKey {
  /** 当日累計バッチ数（その出荷日の通し番号）。 */
  readonly dailyBatchCount: number;
  /** HH:mm。 */
  readonly weighTime: string;
  /** 小数 2 桁にそろえた文字（`2.00`）。 */
  readonly batchVolume: string;
}

/** バッチのビン別の明細（BatchLine）。値は保存した 10 進の文字のまま。 */
export interface BatchLine {
  readonly binNumber: number;
  readonly settingValue: string;
  readonly measuredValue: string;
  /** 骨材の行だけ。なければ null。 */
  readonly surfaceWaterRate: string | null;
}

/** C6 の結果の 1 件。 */
export interface BatchWithLines {
  readonly batch: Batch;
  readonly lines: readonly BatchLine[];
}

/** 画面の入力の 1 行（値はすべて文字）。 */
export interface BatchLineInput {
  readonly binNumber?: number | undefined;
  readonly settingValue?: string | undefined;
  readonly measuredValue?: string | undefined;
  readonly surfaceWaterRate?: string | undefined;
}

/** 登録の本文。 */
export interface BatchCreateInput {
  readonly shipDate?: string | undefined;
  readonly shipNo?: number | undefined;
  readonly branchNo?: number | undefined;
  readonly slipNo?: number | undefined;
  readonly batchNo?: number | undefined;
  readonly dailyBatchCount?: number | undefined;
  readonly weighTime?: string | undefined;
  readonly batchVolume?: string | undefined;
  readonly lines?: readonly BatchLineInput[] | undefined;
}

/** 修正の本文（変えられる項目だけ。BR52.5）。 */
export interface BatchUpdateInput {
  readonly dailyBatchCount?: number | undefined;
  readonly weighTime?: string | undefined;
  readonly batchVolume?: string | undefined;
  readonly lines?: readonly BatchLineInput[] | undefined;
}

/** ビンの情報（u3 から読んだもの）。 */
export interface BinInfo {
  readonly binNumber: number;
  readonly binSymbol: string;
  readonly materialName: string;
  readonly category: number;
  readonly decimalPlaces: number;
}

/** 画面の一覧の行。伝票の車番・配合番号と契約の現場名を足したもの。 */
export interface BatchListRow extends Batch {
  readonly vehicleNumber: string;
  readonly mixNumber: string;
  readonly siteName: string;
}

/** 伝票の選択肢（表示している出荷日の伝票）。 */
export interface SlipChoice extends SlipKey {
  readonly label: string;
  readonly mixNumber: string;
  readonly mixName: string;
  readonly quantity: string;
  /** バッチ数の初期値。99 を超えるときは null。 */
  readonly nextBatchNo: number | null;
}

export interface BatchScreenList {
  readonly shipDate: string;
  readonly dates: readonly string[];
  readonly batches: readonly BatchListRow[];
  readonly slips: readonly SlipChoice[];
  /** 当日累計バッチ数の初期値。999 を超えるときは null。 */
  readonly nextDailyBatchCount: number | null;
  /** 使用中のビン（新規入力の明細の元）。 */
  readonly bins: readonly BinInfo[];
}

export interface BatchDetail {
  readonly batch: Batch;
  readonly lines: readonly BatchLine[];
  /** 使用中のビンと、このバッチに登録済みのビン（ビン番号順）。 */
  readonly bins: readonly BinInfo[];
}

export const MAX_BATCH_NO = 99;
export const MAX_DAILY_BATCH_COUNT = 999;
