import type { Db } from '../../../src/server/db/database.ts';

/**
 * db.prepare を包み、準備した文の実行（all・get・run）の回数を数える（NFR9.3）。
 * 包んだあとに作ったストア（準備した文）だけが数えられる。
 */
export function countExecutions(target: Db): { count: () => number; reset: () => void } {
  let n = 0;
  const original = target.prepare.bind(target);
  (target as { prepare: unknown }).prepare = (sql: string) => {
    const statement = original(sql);
    for (const method of ['all', 'get', 'run'] as const) {
      const fn = statement[method].bind(statement) as (...a: unknown[]) => unknown;
      (statement as unknown as Record<string, unknown>)[method] = (...args: unknown[]) => {
        n += 1;
        return fn(...args);
      };
    }
    return statement;
  };
  return {
    count: () => n,
    reset: () => {
      n = 0;
    },
  };
}
