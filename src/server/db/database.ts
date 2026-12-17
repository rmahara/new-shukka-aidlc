import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';

export type Db = Database.Database;

export class DatabaseOpenError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'DatabaseOpenError';
  }
}

/**
 * SQLite を開く。ファイルの場所は呼び出し側が渡す（`DB_PATH`）。
 * 開けない・作れないときは DatabaseOpenError で失敗する（起動を止める。NFR7.5）。
 */
export function openDatabase(path: string): Db {
  try {
    if (path !== ':memory:') {
      mkdirSync(dirname(path), { recursive: true });
    }
    const db = new Database(path);
    db.pragma('foreign_keys = ON');
    if (path !== ':memory:') {
      db.pragma('journal_mode = WAL');
    }
    return db;
  } catch (error: unknown) {
    throw new DatabaseOpenError('データベースを開けません。DB_PATH を確かめてください。', {
      cause: error,
    });
  }
}

/**
 * 書き込みの取引。`BEGIN IMMEDIATE` で始め、1 つの取引の中で行う（T4）。
 * 例外が出たときは、取り消して、例外をそのまま投げ直す。
 */
export function runWriteTransaction<T>(db: Db, work: () => T): T {
  return db.transaction(work).immediate();
}
