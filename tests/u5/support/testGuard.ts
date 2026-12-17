import type { Db } from '../../../src/server/db/database.ts';
import type { SlipUsageGuard } from '../../../src/server/slip/index.ts';

export interface TestSlipGuardHandle {
  readonly guard: SlipUsageGuard;
  /** countUsages が呼ばれたときの `db.inTransaction` の値。 */
  readonly inTransaction: boolean[];
  readonly calls: string[];
}

/**
 * u6 の代わりのテスト用の見張り。`batches(slipKey)` が、キーごとのバッチの件数を返す。
 * 本物の口に登録して使う（取引の中で呼ばれることを確かめるため）。
 */
export function testSlipGuard(
  db: Db,
  batches: (slipKey: string) => number,
  registrant = 'u6',
): TestSlipGuardHandle {
  const inTransaction: boolean[] = [];
  const calls: string[] = [];
  const guard: SlipUsageGuard = {
    registrant,
    countUsages: (slipKey) => {
      inTransaction.push(db.inTransaction);
      calls.push(slipKey);
      return [{ usedBy: '動荷重', count: batches(slipKey) }];
    },
  };
  return { guard, inTransaction, calls };
}
