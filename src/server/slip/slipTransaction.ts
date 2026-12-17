import { runWriteTransaction } from '../db/database.ts';
import type { Db } from '../db/database.ts';
import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { mapStoreError } from '../master/index.ts';

export const NUMBERING_CONFLICT_MESSAGE =
  '伝票No・当日伝票累計台数を振れませんでした。もう一度登録してください。';
export const PLAN_MISSING_MESSAGE =
  '選んだ出荷予定がありません（ほかの利用者が削除したかもしれません）。';

const FOREIGN_KEY_CODE = 'SQLITE_CONSTRAINT_FOREIGNKEY';

/**
 * 書き込みの取引の小さな包み（scalability-design §3）。u3 の writeTransaction と違い、
 * 一意・主キー違反（duplicate）も外部キー違反も、取引の外の 1 か所で conflict にする。
 * CHECK・NOT NULL の違反とそのほかの失敗は、変換せず投げ直す（unexpected）。
 */
export function slipWriteTransaction<T>(db: Db, work: () => Result<T>): Result<T> {
  try {
    return runWriteTransaction(db, work);
  } catch (error: unknown) {
    const wrapped = mapStoreError(error);
    if (wrapped.code === 'duplicate') return fail('conflict', NUMBERING_CONFLICT_MESSAGE);
    if (wrapped.sqliteCode === FOREIGN_KEY_CODE) return fail('conflict', PLAN_MISSING_MESSAGE);
    throw wrapped;
  }
}
