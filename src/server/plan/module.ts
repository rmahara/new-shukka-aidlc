import type { Db } from '../db/database.ts';
import type { DeletionGuard, GuardTargetKind, MasterModule } from '../master/index.ts';
import { createPlanGuards } from './guards.ts';
import { PlanService } from './planService.ts';
import type { PlanHooks } from './planService.ts';
import { PlanStore } from './planStore.ts';
import { PlanReference } from './reference.ts';
import { localToday } from './today.ts';
import type { Today } from './today.ts';
import type { PlanUsagePort } from './usagePort.ts';

export interface PlanModuleHooks extends PlanHooks {
  /** 「今日」の差し替え（T31）。 */
  readonly today?: Today;
}

/** u4 の部品一式。ストアの文は、ここで 1 回だけ作り、使い回す（準備した文）。 */
export interface PlanModule {
  readonly plans: PlanService;
  readonly reference: PlanReference;
  readonly port: PlanUsagePort;
  /** u3 の削除の見張りの口に登録する見張り（種類ごと）。 */
  readonly guards: Readonly<Record<GuardTargetKind, DeletionGuard>>;
}

/** `hooks` は、テスト用の差し込み。本番は渡さない。 */
export function createPlanModule(
  db: Db,
  master: MasterModule,
  planPort: PlanUsagePort,
  hooks: PlanModuleHooks = {},
): PlanModule {
  const store = new PlanStore(db);
  const { today = localToday, ...planHooks } = hooks;
  return {
    plans: new PlanService(db, store, master.reference, planPort, planHooks),
    reference: new PlanReference(store, master.reference, today),
    port: planPort,
    guards: createPlanGuards(store, planPort),
  };
}
