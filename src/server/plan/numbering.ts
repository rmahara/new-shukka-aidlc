import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { PlanStore } from './planStore.ts';
import { MAX_BRANCH_NO, MAX_SHIP_NO } from './types.ts';

export interface Numbers {
  readonly shipNo: number;
  readonly branchNo: number;
}

/**
 * 出荷No・枝番の採番（BR31.1・BR31.2）。取引の中で呼ぶ。番号の表は持たず、`MIN`・`MAX` を読むだけなので、
 * 失敗しても番号は動かない。欠番は埋めない（途中の枝番を削除しても、最小値・最大値の規則のまま）。
 * - 同じ出荷日・同じ契約の予定がある: 出荷No ＝ その最小値、枝番 ＝ その出荷No の枝番の最大値 + 1。
 * - ない: 出荷No ＝ その出荷日の最大値 + 1（なければ 1）、枝番 ＝ 1。
 */
export function assignNumbers(
  store: PlanStore,
  shipDate: string,
  contractCode: string,
): Result<Numbers> {
  const existingShipNo = store.contractShipNo(shipDate, contractCode);
  if (existingShipNo !== null) {
    const branchNo = (store.maxBranchNo(shipDate, existingShipNo) ?? 0) + 1;
    if (branchNo > MAX_BRANCH_NO) {
      return fail(
        'conflict',
        `出荷日 ${shipDate} の出荷No ${String(existingShipNo).padStart(3, '0')} の枝番は ${MAX_BRANCH_NO} まで使っているため、この契約の予定を追加できません。`,
      );
    }
    return ok({ shipNo: existingShipNo, branchNo });
  }
  const shipNo = (store.maxShipNo(shipDate) ?? 0) + 1;
  if (shipNo > MAX_SHIP_NO) {
    return fail(
      'conflict',
      `出荷日 ${shipDate} の出荷No は ${MAX_SHIP_NO} まで使っているため、新しい契約の予定を追加できません。`,
    );
  }
  return ok({ shipNo, branchNo: 1 });
}
