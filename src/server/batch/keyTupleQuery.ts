import type { Db } from '../db/database.ts';
import { IN_CHUNK_SIZE } from '../master/index.ts';
import type { Statement } from '../master/index.ts';
import type { SlipKey } from './types.ts';

/**
 * 行値の `IN (VALUES (?,?,?,?), …)` の文を、キーの件数別に作って使い回す（performance-design §3）。
 * u5 の同名の入れ物を、4 列にして複製したもの（u4・u5 は変えない）。SQL に入れるのは `?` の並びだけで、
 * 値は連結しない。500 件ずつに分けて読む。渡すキーは一意（呼ぶ側が重複を除く）。
 */
export class KeyTupleQuery<Row> {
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
    const marks = new Array<string>(size).fill('(?, ?, ?, ?)').join(', ');
    const statement = this.#db.prepare(this.#head + marks + this.#tail);
    this.#cache.set(size, statement);
    return statement;
  }

  all(keys: readonly SlipKey[]): Row[] {
    const rows: Row[] = [];
    for (let start = 0; start < keys.length; start += IN_CHUNK_SIZE) {
      const chunk = keys.slice(start, start + IN_CHUNK_SIZE);
      const params = chunk.flatMap((k) => [k.shipDate, k.shipNo, k.branchNo, k.slipNo]);
      rows.push(...(this.#statementFor(chunk.length).all(...params) as Row[]));
    }
    return rows;
  }
}
