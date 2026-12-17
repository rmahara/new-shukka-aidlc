// u4（出荷予定）の値の型。entities.md のとおり。
// 予定数量・指示値は 10 進の文字（number にしない）。出荷No・枝番は整数だが、計算には使わない（番号の採番だけ）。

export interface PlanKey {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
}

/** 出荷予定（ShippingPlanEntry）。 */
export interface Plan extends PlanKey {
  readonly contractCode: string;
  readonly mixNumber: string;
  /** 小数 2 桁にそろえた文字（`12.50`）。 */
  readonly plannedQuantity: string;
  /** HH:mm。 */
  readonly startTime: string;
  readonly remarks: string;
}

/** 出荷指示配合値（InstructionMixValue）の 1 行。 */
export interface InstructionValue {
  readonly binNumber: number;
  readonly instructionValue: string;
}

export interface PlanWithValues {
  readonly plan: Plan;
  readonly values: readonly InstructionValue[];
}

/** 一覧の行。契約の施工者名・現場名・配合の呼び方を足したもの（BR35.1）。空のときは空の文字。 */
export interface PlanListRow extends Plan {
  readonly contractorName: string;
  readonly siteName: string;
  readonly mixName: string;
}

export interface PlanList {
  /** 表示している出荷日。予定が 1 件もなければ null。 */
  readonly shipDate: string | null;
  readonly plans: readonly PlanListRow[];
}

/** 登録の本文。 */
export interface PlanCreateInput {
  readonly shipDate?: string | undefined;
  readonly contractCode?: string | undefined;
  readonly mixNumber?: string | undefined;
  readonly plannedQuantity?: string | undefined;
  readonly startTime?: string | undefined;
  readonly remarks?: string | undefined;
}

/** 修正の本文（変えられる 3 項目だけ。BR33.1）。 */
export interface PlanUpdateInput {
  readonly plannedQuantity?: string | undefined;
  readonly startTime?: string | undefined;
  readonly remarks?: string | undefined;
}

export const MAX_SHIP_NO = 999;
export const MAX_BRANCH_NO = 99;
