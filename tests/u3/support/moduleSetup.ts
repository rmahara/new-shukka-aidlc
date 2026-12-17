import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { createDeletionGuardPort, createMasterModule } from '../../../src/server/master/index.ts';
import type {
  DeletionGuard,
  DeletionGuardPort,
  GuardTargetKind,
  MasterModule,
  UsedByCount,
} from '../../../src/server/master/index.ts';

export interface ModuleSetup {
  readonly db: Db;
  readonly guard: DeletionGuardPort;
  readonly master: MasterModule;
}

/** インメモリの本物の SQLite に、u3 の部品一式を作る（データベースはモックにしない）。 */
export function setupModule(): ModuleSetup {
  const db = openDatabase(':memory:');
  ensureSchema(db);
  const guard = createDeletionGuardPort(db);
  return { db, guard, master: createMasterModule(db, guard) };
}

export interface TestGuardHandle {
  readonly guard: DeletionGuard;
  /** countUsages が呼ばれたときの `db.inTransaction` の値。 */
  readonly inTransaction: boolean[];
  readonly keys: string[];
}

/**
 * テスト用の見張り。`counts` の関数が、キーごとの件数を返す。本物の u4・u6 の代わりに、
 * 本物の口に登録して使う（取引の中で呼ばれることを確かめるため）。
 */
export function testGuard(
  db: Db,
  registrant: string,
  categories: readonly { usedBy: string; priority: number }[],
  counts: (key: string) => readonly UsedByCount[],
): TestGuardHandle {
  const inTransaction: boolean[] = [];
  const keys: string[] = [];
  const guard: DeletionGuard = {
    registrant,
    usedByCategories: categories,
    countUsages: (key) => {
      inTransaction.push(db.inTransaction);
      keys.push(key);
      return counts(key);
    },
  };
  return { guard, inTransaction, keys };
}

export function registerAll(
  port: DeletionGuardPort,
  handle: TestGuardHandle,
  kinds: readonly GuardTargetKind[],
): void {
  for (const kind of kinds) port.register(kind, handle.guard);
}
