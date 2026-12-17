import type { Db } from '../db/database.ts';
import { runWriteTransaction } from '../db/database.ts';
import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';

export type StoreErrorCode = 'duplicate' | 'constraint' | 'unknown';

export const STORE_ERROR_MESSAGE = 'データの保存に失敗しました';

/**
 * 保存の例外を包んだもの。`code` と固定の文だけを持つ。元の例外の message（入力の値を含みうる）は、
 * 引き継がず、cause にも持たせない（NFR8.30・NFR8.33）。
 */
export class StoreError extends Error {
  readonly code: StoreErrorCode;
  readonly sqliteCode: string;

  constructor(code: StoreErrorCode, sqliteCode: string) {
    super(STORE_ERROR_MESSAGE);
    this.name = 'StoreError';
    this.code = code;
    this.sqliteCode = sqliteCode;
  }
}

const DUPLICATE_CODES: ReadonlySet<string> = new Set([
  'SQLITE_CONSTRAINT_UNIQUE',
  'SQLITE_CONSTRAINT_PRIMARYKEY',
]);

/** SQLite の例外を StoreError にする。一意の制約なら duplicate の印を付ける（NFR2.2）。 */
export function mapStoreError(error: unknown): StoreError {
  if (error instanceof StoreError) return error;
  const raw = (error as { code?: unknown } | null)?.code;
  const sqliteCode = typeof raw === 'string' && /^[A-Z_]+$/.test(raw) ? raw : 'UNKNOWN';
  if (DUPLICATE_CODES.has(sqliteCode)) return new StoreError('duplicate', sqliteCode);
  if (sqliteCode.startsWith('SQLITE_CONSTRAINT')) return new StoreError('constraint', sqliteCode);
  return new StoreError('unknown', sqliteCode);
}

/**
 * 書き込みの型（reliability-design §1）: 1 つの取引の中で、確認 → 保存。失敗の Result は、
 * 例外ではなく return で返す（保存の前なので、何も変わらずに取引が終わる）。
 * 例外は、取引を取り消し、StoreError に包んで投げ直す。一意の制約に当たったときだけ duplicate にする。
 */
export function writeTransaction<T>(
  db: Db,
  work: () => Result<T>,
  duplicateMessage = '同じ値がすでに登録されています。',
): Result<T> {
  try {
    return runWriteTransaction(db, work);
  } catch (error: unknown) {
    const wrapped = mapStoreError(error);
    if (wrapped.code === 'duplicate') return fail('duplicate', duplicateMessage);
    throw wrapped;
  }
}
