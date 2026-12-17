import type { Db } from '../db/database.ts';
import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { mapStoreError, writeTransaction } from '../master/index.ts';

export const UNKNOWN_DUPLICATE_MESSAGE = 'すでに登録されています。表示を読み直してください。';
export const FOREIGN_KEY_MESSAGE =
  '登録する伝票またはビンがありません（ほかの利用者が削除したかもしれません）。';

const FOREIGN_KEY_CODE = 'SQLITE_CONSTRAINT_FOREIGNKEY';

/**
 * 書き込みの取引の小さな包み（scalability-design §3）。u3 の writeTransaction が、一意・主キー違反を
 * duplicate（field なし）で返すので、そのまま返す（u5 と違い conflict にしない。BR51.4）。
 * 外部キー違反だけを conflict にする。CHECK・NOT NULL の違反とそのほかの失敗は、変換せず投げ直す（unexpected）。
 */
export function batchWriteTransaction<T>(db: Db, work: () => Result<T>): Result<T> {
  try {
    return writeTransaction(db, work, UNKNOWN_DUPLICATE_MESSAGE);
  } catch (error: unknown) {
    const wrapped = mapStoreError(error);
    if (wrapped.sqliteCode === FOREIGN_KEY_CODE) return fail('conflict', FOREIGN_KEY_MESSAGE);
    throw wrapped;
  }
}
