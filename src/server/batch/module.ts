import type { Db } from '../db/database.ts';
import type { DeletionGuard, MasterModule } from '../master/index.ts';
import { localToday } from '../plan/index.ts';
import type { Today } from '../plan/index.ts';
import type { SlipModule, SlipUsageGuard } from '../slip/index.ts';
import { BatchService } from './batchService.ts';
import type { BatchHooks } from './batchService.ts';
import { BatchStore } from './batchStore.ts';
import { createBinGuard, createSlipUsageGuard } from './guards.ts';
import { LineStore } from './lineStore.ts';
import { BatchReference } from './reference.ts';
import { BatchScreenReader } from './screenReader.ts';

export interface BatchModuleHooks extends BatchHooks {
  /** 「今日」の差し替え（T44）。 */
  readonly today?: Today;
}

/** u6 の部品一式。ストアの文は、ここで 1 回だけ作り、使い回す（準備した文）。 */
export interface BatchModule {
  readonly batches: BatchService;
  /** C6。u7 が使う。 */
  readonly reference: BatchReference;
  readonly screen: BatchScreenReader;
  /** u3 の口（`Bin`）に登録する見張り。 */
  readonly binGuard: DeletionGuard;
  /** u5 の口に登録する見張り。 */
  readonly slipGuard: SlipUsageGuard;
}

/** `hooks` は、テスト用の差し込み。本番は渡さない。 */
export function createBatchModule(
  db: Db,
  master: MasterModule,
  slip: SlipModule,
  hooks: BatchModuleHooks = {},
): BatchModule {
  const batches = new BatchStore(db);
  const lines = new LineStore(db);
  const { today = localToday, ...batchHooks } = hooks;
  return {
    batches: new BatchService(db, batches, lines, slip.reference, master.reference, batchHooks),
    reference: new BatchReference(batches, lines),
    screen: new BatchScreenReader(batches, lines, slip.reference, master.reference, today),
    binGuard: createBinGuard(lines),
    slipGuard: createSlipUsageGuard(batches),
  };
}
