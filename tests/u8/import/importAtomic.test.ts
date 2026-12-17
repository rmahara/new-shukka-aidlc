import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { ToolError } from '../../../tools/common/errors.ts';
import { TARGET_TABLES } from '../../../tools/import-legacy/mapping.ts';
import { makeFixture, importInto } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { smallExample } from '../support/legacyDb.ts';

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

function failureOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error: unknown) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('失敗するはずの取り込みが成功した');
}

function totalRows(path: string): number {
  const db = new Database(path, { readonly: true });
  try {
    return TARGET_TABLES.reduce(
      (sum, t) => sum + (db.prepare('SELECT COUNT(*) AS n FROM ' + t).get() as { n: number }).n,
      0,
    );
  } finally {
    db.close();
  }
}

describe('取り込みは 1 つの取引（取り消し）', () => {
  it('最後の表の途中で失敗させると、道具が作ったファイルが残らない', () => {
    fixture = makeFixture();
    const error = failureOf(() =>
      importInto(fixture!, {
        beforeRow: (table, index) => {
          if (table === 'T_DOKAJU' && index === 5) throw new Error('boom');
        },
      }),
    );
    expect(error.exitCode).toBe(4);
    expect(existsSync(fixture.targetPath)).toBe(false);
    expect(existsSync(fixture.targetPath + '-wal')).toBe(false);
  });

  it('もとからあった空の取り込み先は、消さず、全表が空のまま', () => {
    fixture = makeFixture();
    const db = openDatabase(fixture.targetPath);
    ensureSchema(db);
    db.close();
    const error = failureOf(() =>
      importInto(fixture!, {
        beforeRow: (table, index) => {
          if (table === 'T_DOKAJU' && index === 5) throw new Error('boom');
        },
      }),
    );
    expect(error.exitCode).toBe(4);
    expect(existsSync(fixture.targetPath)).toBe(true);
    expect(totalRows(fixture.targetPath)).toBe(0);
  });

  it('事前の検査を外した状態で、書き込み中の主キーの重複は、終了コード 3・duplicate', () => {
    const data = smallExample();
    data.M_KEIYAKU.push({ ...data.M_KEIYAKU[0]!, KEIYAKU_CD: 'c0001' });
    fixture = makeFixture(data);
    const error = failureOf(() => importInto(fixture!, { skipPreValidation: true }));
    expect(error.exitCode).toBe(3);
    expect(error.problems[0]).toMatchObject({ table: 'contracts', reason: 'duplicate' });
    expect(existsSync(fixture.targetPath)).toBe(false);
  });

  it('事前の検査を外した状態で、孤児（外部キー）は、終了コード 3・orphan。何も残らない', () => {
    const data = smallExample();
    data.T_YOTEI[0]!['KEIYAKU_CD'] = 'C9999';
    data.T_JISSEKI[0]!['KEIYAKU_CD'] = 'C9999';
    fixture = makeFixture(data);
    const error = failureOf(() => importInto(fixture!, { skipPreValidation: true }));
    expect(error.exitCode).toBe(3);
    expect(error.problems[0]).toMatchObject({ table: 'plans', reason: 'orphan' });
    expect(existsSync(fixture.targetPath)).toBe(false);
  });

  it('想定外の書き込みの失敗（SQLITE_FULL）は、終了コード 4', () => {
    fixture = makeFixture();
    const error = failureOf(() =>
      importInto(fixture!, {
        beforeRow: () => {
          throw Object.assign(new Error('disk'), { code: 'SQLITE_FULL' });
        },
      }),
    );
    expect(error.exitCode).toBe(4);
    expect(error.problems).toEqual([]);
  });
});
