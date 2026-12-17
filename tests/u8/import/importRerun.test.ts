import { existsSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../../../tools/common/errors.ts';
import { TARGET_TABLES } from '../../../tools/import-legacy/mapping.ts';
import { importInto, makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { smallExample, writeLegacyDb } from '../support/legacyDb.ts';

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

function dump(path: string): string {
  const db = new Database(path, { readonly: true });
  try {
    return JSON.stringify(
      TARGET_TABLES.map((t) => db.prepare('SELECT * FROM ' + t + ' ORDER BY rowid').all()),
    );
  } finally {
    db.close();
  }
}

function exitOf(run: () => unknown): number {
  try {
    run();
    return 0;
  } catch (error: unknown) {
    return error instanceof ToolError ? error.exitCode : 4;
  }
}

describe('再実行', () => {
  it('失敗したあと、旧 DB を直して、そのまま再実行できる', () => {
    const broken = smallExample();
    broken.T_YOTEI[0]!['KEIYAKU_CD'] = 'C9999';
    broken.T_JISSEKI[0]!['KEIYAKU_CD'] = 'C9999';
    fixture = makeFixture(broken);
    expect(exitOf(() => importInto(fixture!))).toBe(3);
    expect(existsSync(fixture.targetPath)).toBe(false);
    // 旧 DB を直す（別の見本で置き換える）。
    writeLegacyDb(join(fixture.dir, 'fixed.db'), smallExample());
    expect(
      exitOf(() => importInto(fixture!, {}, { legacyPath: join(fixture!.dir, 'fixed.db') })),
    ).toBe(0);
    expect(existsSync(fixture.targetPath)).toBe(true);
  });

  it('成功したあとの 2 回目は、終了コード 2 で、行数が変わらない', () => {
    fixture = makeFixture();
    importInto(fixture);
    const before = dump(fixture.targetPath);
    expect(exitOf(() => importInto(fixture!))).toBe(2);
    expect(dump(fixture.targetPath)).toBe(before);
  });

  it('取り込み先が空でないとき（1 行でもあれば）は、何も書かず終了コード 2', () => {
    fixture = makeFixture();
    importInto(fixture);
    const db = new Database(fixture.targetPath);
    db.prepare('DELETE FROM batch_lines').run();
    db.close();
    // contracts などが残っているので、まだ空ではない。
    expect(exitOf(() => importInto(fixture!))).toBe(2);
  });

  it('別々の 2 つの取り込み先が、行の集合として同じになる', () => {
    fixture = makeFixture();
    importInto(fixture);
    const second = join(fixture.dir, 'second.db');
    importInto(fixture, {}, { targetPath: second });
    expect(dump(second)).toBe(dump(fixture.targetPath));
  });
});
