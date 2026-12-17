import type Database from 'better-sqlite3';
import type { Db } from '../db/database.ts';
import { mapStoreError } from './storeError.ts';

export type Statement = Database.Statement;

/** `IN (...)` に渡す値の個数の上限（scalability-design）。超える呼び出しは、この数ずつに分ける。 */
export const IN_CHUNK_SIZE = 500;

/** 保存の実行。例外は StoreError に包む（元の message を引き継がない。NFR8.33）。 */
export function runStatement(statement: Statement, ...params: unknown[]): number {
  try {
    return statement.run(...params).changes;
  } catch (error: unknown) {
    throw mapStoreError(error);
  }
}

/**
 * `WHERE <列> IN (?, ?, …)` の文を、個数別に作って使い回す。SQL に入れるのは `?` の個数だけで、
 * 値は連結しない（NFR8.27）。個数が 500 を超えるときは 500 件ずつに分けて読む。
 */
export class InQuery<Row> {
  readonly #db: Db;
  readonly #head: string;
  readonly #tail: string;
  readonly #cache = new Map<number, Statement>();

  constructor(db: Db, head: string, tail: string) {
    this.#db = db;
    this.#head = head;
    this.#tail = tail;
  }

  #statementFor(size: number): Statement {
    const cached = this.#cache.get(size);
    if (cached !== undefined) return cached;
    const marks = new Array<string>(size).fill('?').join(', ');
    const statement = this.#db.prepare(this.#head + marks + this.#tail);
    this.#cache.set(size, statement);
    return statement;
  }

  all(values: readonly (string | number)[]): Row[] {
    const rows: Row[] = [];
    for (let start = 0; start < values.length; start += IN_CHUNK_SIZE) {
      const chunk = values.slice(start, start + IN_CHUNK_SIZE);
      rows.push(...(this.#statementFor(chunk.length).all(...chunk) as Row[]));
    }
    return rows;
  }
}
