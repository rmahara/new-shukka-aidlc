import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { SlipStore } from './slipStore.ts';
import { MAX_DAILY_SLIP_COUNT, MAX_SLIP_NO } from './types.ts';
import type { PlanKey } from './types.ts';

export interface SlipNumbers {
  readonly slipNo: number;
  readonly dailySlipCount: number;
}

/**
 * 伝票No・当日伝票累計台数の採番（BR41.1・BR41.2）。取引の中で呼ぶ。番号の表は持たず、`MAX` を読むだけなので、
 * 失敗しても番号は動かない。欠番は埋めない（最大を削除すれば、次の登録で同じ番号が再び振られる。BR41.3）。
 * - 伝票No ＝ その予定の最大値 + 1（なければ 1）。999 を超えれば conflict。
 * - 当日伝票累計台数 ＝ その出荷日の最大値 + 1（予定をまたいで通す。なければ 1）。9999 を超えれば conflict。
 */
export function assignSlipNumbers(store: SlipStore, plan: PlanKey): Result<SlipNumbers> {
  const slipNo = (store.maxSlipNo(plan) ?? 0) + 1;
  if (slipNo > MAX_SLIP_NO) {
    return fail(
      'conflict',
      `この出荷予定は、伝票No を ${MAX_SLIP_NO} まで使っているため、伝票を追加できません。`,
    );
  }
  const dailySlipCount = (store.maxDailyCount(plan.shipDate) ?? 0) + 1;
  if (dailySlipCount > MAX_DAILY_SLIP_COUNT) {
    return fail(
      'conflict',
      `出荷日 ${plan.shipDate} は、当日伝票累計台数を ${MAX_DAILY_SLIP_COUNT} まで使っているため、伝票を追加できません。`,
    );
  }
  return ok({ slipNo, dailySlipCount });
}
