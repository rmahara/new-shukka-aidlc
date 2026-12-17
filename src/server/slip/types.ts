// u5（出荷実績＝伝票）の値の型。entities.md のとおり。
// 製造量は 10 進の文字（number にしない）。番号は整数だが、計算には使わない（採番の +1 だけ）。

import type { PlanKey } from '../plan/index.ts';

export type { PlanKey };

export interface SlipKey {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}

/** 伝票（Slip）。 */
export interface Slip extends SlipKey {
  readonly contractCode: string;
  readonly mixNumber: string;
  /** 当日伝票累計台数（その出荷日の通し番号）。 */
  readonly dailySlipCount: number;
  readonly vehicleNumber: string;
  /** 小数 2 桁にそろえた文字（`4.00`）。 */
  readonly quantity: string;
  /** HH:mm。 */
  readonly departureTime: string;
}

/** 一覧の行。契約の施工者名・現場名・配合の呼び方を足したもの。空のときは空の文字。 */
export interface SlipListRow extends Slip {
  readonly contractorName: string;
  readonly siteName: string;
  readonly mixName: string;
}

export interface SlipList {
  /** 表示している出荷日。 */
  readonly shipDate: string;
  readonly slips: readonly SlipListRow[];
}

/** 登録の本文。契約・配合は受けない（予定から写す。BR40.3）。 */
export interface SlipCreateInput {
  readonly shipDate?: string | undefined;
  readonly shipNo?: number | undefined;
  readonly branchNo?: number | undefined;
  readonly vehicleNumber?: string | undefined;
  readonly quantity?: string | undefined;
  readonly departureTime?: string | undefined;
}

/** 修正の本文（変えられる 3 項目だけ。BR42.1）。 */
export interface SlipUpdateInput {
  readonly vehicleNumber?: string | undefined;
  readonly quantity?: string | undefined;
  readonly departureTime?: string | undefined;
}

/** 登録の結果。振った番号を返す。 */
export interface SlipCreated extends SlipKey {
  readonly dailySlipCount: number;
}

/** findSlips の範囲（両端を含む。空は絞らない）。出荷No の端は `001`・`001-01`・`001-01-02` の形。 */
export interface SlipRange {
  readonly fromDate?: string | undefined;
  readonly toDate?: string | undefined;
  readonly fromShipNo?: string | undefined;
  readonly toShipNo?: string | undefined;
}

export const MAX_SLIP_NO = 999;
export const MAX_DAILY_SLIP_COUNT = 9999;
