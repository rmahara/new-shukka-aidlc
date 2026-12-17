import type { Db } from '../../../src/server/db/database.ts';
import type { PlanUsageGuard } from '../../../src/server/plan/index.ts';

export interface TestPlanGuardHandle {
  readonly guard: PlanUsageGuard;
  /** countUsages・countMany が呼ばれたときの `db.inTransaction` の値。 */
  readonly inTransaction: boolean[];
  readonly calls: string[];
}

/**
 * u5 の代わりのテスト用の見張り。`records(planKey)` が、キーごとの伝票の件数を返す。
 * 本物の口に登録して使う（取引の中で呼ばれることを確かめるため）。
 */
export function testPlanGuard(
  db: Db,
  records: (planKey: string) => number,
  registrant = 'u5',
): TestPlanGuardHandle {
  const inTransaction: boolean[] = [];
  const calls: string[] = [];
  const guard: PlanUsageGuard = {
    registrant,
    countUsages: (planKey) => {
      inTransaction.push(db.inTransaction);
      calls.push(planKey);
      return [{ usedBy: '出荷実績', count: records(planKey) }];
    },
    countMany: (planKeys) => {
      inTransaction.push(db.inTransaction);
      calls.push(...planKeys);
      return [{ usedBy: '出荷実績', count: planKeys.reduce((s, k) => s + records(k), 0) }];
    },
  };
  return { guard, inTransaction, calls };
}
