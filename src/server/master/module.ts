import type { Db } from '../db/database.ts';
import { BinService } from './binService.ts';
import { BinStore } from './binStore.ts';
import { ContractService } from './contractService.ts';
import { ContractStore } from './contractStore.ts';
import type { DeletionGuardPort } from './deletionGuard.ts';
import { MixService } from './mixService.ts';
import { MixStore } from './mixStore.ts';
import { MasterReference } from './reference.ts';
import { ReflectService } from './reflectService.ts';
import { SettingsService } from './settingsService.ts';
import { SettingsStore } from './settingsStore.ts';

/** u3 の部品一式。ストアの文は、ここで 1 回だけ作り、使い回す（準備した文。NFR9.2）。 */
export interface MasterModule {
  readonly contracts: ContractService;
  readonly mixes: MixService;
  readonly bins: BinService;
  readonly reflect: ReflectService;
  readonly settings: SettingsService;
  readonly reference: MasterReference;
  readonly guard: DeletionGuardPort;
}

export function createMasterModule(db: Db, guard: DeletionGuardPort): MasterModule {
  const contractStore = new ContractStore(db);
  const mixStore = new MixStore(db);
  const binStore = new BinStore(db);
  const settingsStore = new SettingsStore(db);
  return {
    contracts: new ContractService(db, contractStore, guard),
    mixes: new MixService(db, mixStore, binStore, guard),
    bins: new BinService(db, binStore, guard),
    reflect: new ReflectService(binStore, mixStore),
    settings: new SettingsService(db, settingsStore),
    reference: new MasterReference(contractStore, mixStore, binStore, settingsStore),
    guard,
  };
}
