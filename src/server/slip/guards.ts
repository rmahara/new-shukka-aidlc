import { USED_BY } from '../master/index.ts';
import type { UsedByCount } from '../master/index.ts';
import { parsePlanKey } from '../plan/index.ts';
import type { PlanKey, PlanUsageGuard } from '../plan/index.ts';
import type { SlipStore } from './slipStore.ts';

function asCounts(count: number): readonly UsedByCount[] {
  return count > 0 ? [{ usedBy: USED_BY.shippingRecord, count }] : [];
}

/**
 * u4 の予定の使用状況の口に登録する見張り（BR43.2）。伝票がある予定を、u4 が削除させない。
 * 読むだけ・同期・同じ接続。読めないキーは、問い合わせをせず 0 件（例外にしない）。
 * 件数は「出荷実績」。`countMany` は 500 件ずつ 1 回（予定ごとに数えない）。
 */
export function createPlanUsageGuard(store: SlipStore): PlanUsageGuard {
  return {
    registrant: 'u5',
    countUsages: (planKey) => {
      const key = parsePlanKey(planKey);
      return key === null ? [] : asCounts(store.countUsages(key));
    },
    countMany: (planKeys) => {
      const keys = planKeys.map(parsePlanKey).filter((k): k is PlanKey => k !== null);
      return keys.length === 0 ? [] : asCounts(store.countMany(keys));
    },
  };
}
