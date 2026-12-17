// u4 の画面が、API（C8 の /api/plans）とやり取りする値の型。数量は 10 進の文字（number にしない）。

export interface PlanKey {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
}

export interface PlanRow extends PlanKey {
  readonly contractCode: string;
  readonly mixNumber: string;
  readonly plannedQuantity: string;
  readonly startTime: string;
  readonly remarks: string;
  readonly contractorName: string;
  readonly siteName: string;
  readonly mixName: string;
}

export interface PlanListValue {
  /** 表示している出荷日。予定が 1 件もなければ null。 */
  readonly shipDate: string | null;
  readonly plans: readonly PlanRow[];
}

/** 入力欄の値（すべて文字）。 */
export interface PlanForm {
  readonly shipDate: string;
  readonly contractCode: string;
  readonly mixNumber: string;
  readonly plannedQuantity: string;
  readonly startTime: string;
  readonly remarks: string;
}

/** 修正で送る本文（変えられる 3 項目だけ）。 */
export interface PlanUpdateBody {
  readonly plannedQuantity: string;
  readonly startTime: string;
  readonly remarks: string;
}
