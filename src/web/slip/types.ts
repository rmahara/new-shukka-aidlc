// u5 の画面が、API（C8 の /api/slips）とやり取りする値の型。製造量は 10 進の文字（number にしない）。

export interface SlipKey {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}

export interface SlipRow extends SlipKey {
  readonly contractCode: string;
  readonly mixNumber: string;
  readonly dailySlipCount: number;
  readonly vehicleNumber: string;
  readonly quantity: string;
  readonly departureTime: string;
  readonly contractorName: string;
  readonly siteName: string;
  readonly mixName: string;
}

export interface SlipListValue {
  /** 表示している出荷日。 */
  readonly shipDate: string;
  readonly slips: readonly SlipRow[];
}

/** 登録の結果（振られた番号）。 */
export interface SlipCreated extends SlipKey {
  readonly dailySlipCount: number;
}

/** 入力欄の値（すべて文字）。planId は予定の選択（`出荷No-枝番`。例 `1-1`）。 */
export interface SlipForm {
  readonly planId: string;
  readonly vehicleNumber: string;
  readonly quantity: string;
  readonly departureTime: string;
}

/** 登録で送る本文（予定のキーと 3 項目。契約・配合は送らない）。 */
export interface SlipCreateBody {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly vehicleNumber: string;
  readonly quantity: string;
  readonly departureTime: string;
}

/** 修正で送る本文（変えられる 3 項目だけ）。 */
export interface SlipUpdateBody {
  readonly vehicleNumber: string;
  readonly quantity: string;
  readonly departureTime: string;
}
