import { createHash } from 'node:crypto';
import { chmodSync, existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { runImportCli } from '../../../tools/import-legacy/run.ts';
import { TEMP_PREFIX } from '../../../tools/common/workspace.ts';
import { makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { smallExample } from '../support/legacyDb.ts';
import { capture } from '../support/runTool.ts';

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

function argv(f: Fixture, extra: string[] = ['--confirmed-fictional']): string[] {
  return ['--legacy', f.legacyPath, '--target', f.targetPath, ...extra];
}

function fingerprint(path: string): string {
  const s = statSync(path);
  const hash = createHash('sha256').update(readFileSync(path)).digest('hex');
  return [hash, String(s.size), String(s.mtimeMs)].join('|');
}

function leftovers(f: Fixture): string[] {
  const dir = join(f.context.root, 'local-data');
  return existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith(TEMP_PREFIX)) : [];
}

describe('取り込みの守り', () => {
  it('--confirmed-fictional がなければ、何も読まず・何も書かず、終了コード 2', async () => {
    fixture = makeFixture();
    let reads = 0;
    const run = await capture(() =>
      runImportCli(
        argv(fixture!, []),
        {},
        {
          context: fixture!.context,
          hooks: { onRead: () => (reads += 1) },
        },
      ),
    );
    expect(run.code).toBe(2);
    expect(run.stderr).toContain('--confirmed-fictional');
    expect(reads).toBe(0);
    expect(existsSync(fixture.targetPath)).toBe(false);
    expect(leftovers(fixture)).toEqual([]);
  });

  it.each(['-wal', '-journal'])(
    '旧 DB の横の %s があれば、コピーもせず、終了コード 2',
    async (suffix) => {
      fixture = makeFixture();
      writeFileSync(fixture.legacyPath + suffix, 'x');
      const run = await capture(() =>
        runImportCli(argv(fixture!), {}, { context: fixture!.context }),
      );
      expect(run.code).toBe(2);
      expect(existsSync(join(fixture.context.root, 'local-data'))).toBe(false);
      expect(existsSync(fixture.targetPath)).toBe(false);
    },
  );

  it('取り込みの前後で、旧 DB のハッシュ・大きさ・変更時刻が同じ', async () => {
    fixture = makeFixture();
    const before = fingerprint(fixture.legacyPath);
    const run = await capture(() =>
      runImportCli(argv(fixture!), {}, { context: fixture!.context }),
    );
    expect(run.code).toBe(0);
    expect(fingerprint(fixture.legacyPath)).toBe(before);
  });

  it('旧 DB が読み取り専用の属性でも、成功する（コピーを読む）', async () => {
    fixture = makeFixture();
    chmodSync(fixture.legacyPath, 0o444);
    const run = await capture(() =>
      runImportCli(argv(fixture!), {}, { context: fixture!.context }),
    );
    chmodSync(fixture.legacyPath, 0o666);
    expect(run.code).toBe(0);
    expect(leftovers(fixture)).toEqual([]);
  });

  it('終了後に、一時のフォルダが残らない（成功・失敗・取消のどれでも）', async () => {
    fixture = makeFixture();
    await capture(() => runImportCli(argv(fixture!), {}, { context: fixture!.context }));
    expect(leftovers(fixture)).toEqual([]);
    const broken = smallExample();
    broken.M_BIN[0]!['BIN_KIGO'] = null;
    const f2 = makeFixture(broken);
    try {
      const run = await capture(() => runImportCli(argv(f2), {}, { context: f2.context }));
      expect(run.code).toBe(3);
      expect(leftovers(f2)).toEqual([]);
    } finally {
      f2.cleanup();
    }
  });

  it('旧 DB と取り込み先が同じ・旧 DB がない・取り込み先が空でない、は終了コード 2', async () => {
    fixture = makeFixture();
    const same = [
      '--legacy',
      fixture.legacyPath,
      '--target',
      fixture.legacyPath,
      '--confirmed-fictional',
    ];
    expect((await capture(() => runImportCli(same, {}, { context: fixture!.context }))).code).toBe(
      2,
    );
    const missing = [
      '--legacy',
      join(fixture.dir, 'none.db'),
      '--target',
      fixture.targetPath,
      '--confirmed-fictional',
    ];
    expect(
      (await capture(() => runImportCli(missing, {}, { context: fixture!.context }))).code,
    ).toBe(2);
    expect(existsSync(fixture.targetPath)).toBe(false);
  });

  it('根の外の置き場所では、無視の確認はしていない旨の固定の 1 行が出る', async () => {
    fixture = makeFixture();
    const run = await capture(() =>
      runImportCli(argv(fixture!), {}, { context: fixture!.context }),
    );
    expect(run.code).toBe(0);
    expect(run.stderr).toContain('無視の確認はしていない');
  });
});
