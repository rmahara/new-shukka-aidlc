import type { Db } from '../db/database.ts';
import type { MasterModule } from '../master/index.ts';
import { localToday } from '../plan/index.ts';
import type { PlanModule, PlanUsageGuard, Today } from '../plan/index.ts';
import { createPlanUsageGuard } from './guards.ts';
import { SlipReference } from './reference.ts';
import { SlipService } from './slipService.ts';
import type { SlipHooks } from './slipService.ts';
import { SlipStore } from './slipStore.ts';
import type { SlipUsagePort } from './usagePort.ts';

export interface SlipModuleHooks extends SlipHooks {
  /** 「今日」の差し替え（T38）。 */
  readonly today?: Today;
}

/** u5 の部品一式。ストアの文は、ここで 1 回だけ作り、使い回す（準備した文）。 */
export interface SlipModule {
  readonly slips: SlipService;
  readonly reference: SlipReference;
  readonly port: SlipUsagePort;
  /** u4 の予定の使用状況の口に登録する見張り。 */
  readonly guard: PlanUsageGuard;
}

/** `hooks` は、テスト用の差し込み。本番は渡さない。 */
export function createSlipModule(
  db: Db,
  master: MasterModule,
  plan: PlanModule,
  slipPort: SlipUsagePort,
  hooks: SlipModuleHooks = {},
): SlipModule {
  const store = new SlipStore(db);
  const { today = localToday, ...slipHooks } = hooks;
  return {
    slips: new SlipService(db, store, plan.reference, slipPort, slipHooks),
    reference: new SlipReference(store, master.reference, today),
    port: slipPort,
    guard: createPlanUsageGuard(store),
  };
}
