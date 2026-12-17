import type { Db } from '../../../src/server/db/database.ts';

export interface Executed {
  readonly sql: string;
  readonly params: unknown[];
}

/**
 * db.prepare を包み、実行した文とその値を記録する。包んだあとに作ったストア（準備した文）だけが対象。
 * 記録した文は、`planOf` で、同じ値のまま EXPLAIN QUERY PLAN にかけられる。
 */
export function recordExecutions(db: Db): Executed[] {
  const log: Executed[] = [];
  const original = db.prepare.bind(db);
  (db as { prepare: unknown }).prepare = (sql: string) => {
    const statement = original(sql);
    for (const method of ['all', 'get', 'run'] as const) {
      const fn = statement[method].bind(statement) as (...a: unknown[]) => unknown;
      (statement as unknown as Record<string, unknown>)[method] = (...args: unknown[]) => {
        log.push({ sql, params: args });
        return fn(...args);
      };
    }
    return statement;
  };
  return log;
}

/** 実行計画の各行の説明。 */
export function planOf(db: Db, executed: Executed): string[] {
  const rows = db.prepare('EXPLAIN QUERY PLAN ' + executed.sql).all(...executed.params) as {
    detail: string;
  }[];
  return rows.map((r) => r.detail);
}

/** 全件の走査（索引を使わない SCAN）が含まれるか。`SCAN ... USING COVERING INDEX` は許す。 */
export function hasFullScan(details: readonly string[]): boolean {
  // VALUES の行の並び（渡したキー自身）の走査は、表の走査ではない。
  return details.some((d) => /^SCAN\b/.test(d) && !/USING (COVERING )?INDEX|VALUES CLAUSE/.test(d));
}
