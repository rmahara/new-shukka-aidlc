import type { DeletionGuard, GuardTargetKind } from '../master/index.ts';
import { formatPlanKey } from './planKey.ts';
import type { PlanStore } from './planStore.ts';
import { USED_BY } from './usageCounts.ts';
import type { UsedByCount } from './usageCounts.ts';
import type { PlanUsagePort } from './usagePort.ts';

const PLAN_PRIORITY = 2;
const RECORD_PRIORITY = 3;

const CATEGORIES = [
  { usedBy: USED_BY.shippingRecord, priority: RECORD_PRIORITY },
  { usedBy: USED_BY.shippingPlan, priority: PLAN_PRIORITY },
] as const;

/**
 * 契約・配合の見張り（BR34.2）。予定の件数（1 回）→ 予定のキーの集め（1 回）→ 口の `usageMany`（500 件ずつ）で、
 * 伝票の件数を足す。予定ごとに数えない（N+1 にしない）。予定が 0 件なら、キーを集めない。
 */
function planUsageGuard(
  count: (key: string) => number,
  keysOf: (key: string) => ReturnType<PlanStore['keysByContract']>,
  port: PlanUsagePort,
): DeletionGuard {
  return {
    registrant: 'u4',
    usedByCategories: CATEGORIES,
    countUsages: (key): readonly UsedByCount[] => {
      const plans = count(key);
      if (plans === 0) return [];
      const records = port.usageMany(keysOf(key).map(formatPlanKey));
      return [...records, { usedBy: USED_BY.shippingPlan, count: plans }];
    },
  };
}

/** ビンの見張り: 指示値の行でそのビンを使う件数を「出荷予定」として数える（1 回。索引）。 */
function binGuard(store: PlanStore): DeletionGuard {
  return {
    registrant: 'u4',
    usedByCategories: CATEGORIES,
    countUsages: (key) => [{ usedBy: USED_BY.shippingPlan, count: store.countByBin(key) }],
  };
}

/** u3 の口に登録する、種類ごとの見張り（読むだけ。同期。同じ接続）。 */
export function createPlanGuards(
  store: PlanStore,
  port: PlanUsagePort,
): Readonly<Record<GuardTargetKind, DeletionGuard>> {
  return {
    Contract: planUsageGuard(
      (k) => store.countByContract(k),
      (k) => store.keysByContract(k),
      port,
    ),
    Mix: planUsageGuard(
      (k) => store.countByMix(k),
      (k) => store.keysByMix(k),
      port,
    ),
    Bin: binGuard(store),
  };
}
