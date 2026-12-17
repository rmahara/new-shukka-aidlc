import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { runReconcileCli } from '../../../tools/reconcile/run.ts';
import { importInto, makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { completeSmallTruth, smallTruth, writeTruth } from '../support/handTruth.ts';
import { capture } from '../support/runTool.ts';

// 何も比べずに合格を返さない（N1）・狭い控えで「全件」にならない（N2）・パスワード・宛先・dist（N3）。

let small: Fixture;
let empty: Fixture;

beforeAll(() => {
  small = makeFixture();
  importInto(small);
  // 11 の表はあるが、行が 0 件の取り込み先。
  empty = makeFixture();
  const db = openDatabase(empty.targetPath);
  ensureSchema(db);
  db.close();
}, 90_000);

afterAll(() => {
  small.cleanup();
  empty.cleanup();
});

afterEach(() => {
  vi.restoreAllMocks();
});

function run(fixture: Fixture, truthPath: string, extra: string[] = []) {
  const argv = ['--target', fixture.targetPath, '--truth', truthPath, ...extra];
  return capture(() => runReconcileCli(argv, {}, { context: fixture.context }));
}

describe('N1: 比べた値が 0 件なら、合格にしない（--allow-partial でも 5 にしない）', () => {
  it('取り込み先に伝票が 0 件（正解データには伝票がある）なら、終了コード 1。先頭は未達の行', async () => {
    const path = writeTruth(empty.dir, completeSmallTruth(), 'a.json');
    const result = await run(empty, path);
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 0 / 0');
    expect(result.stdout).toContain('比べた値: 0（一致 0）');
    expect((await run(empty, path, ['--allow-partial'])).code).toBe(1);
  });

  it('取り込み先も正解データも伝票が 0 件でも、全件を比べたことにならず、終了コード 1', async () => {
    const none = {
      version: 1,
      source: 'legacy-manual',
      declared: { deliveryNotes: 0, unitWeighingSlips: 0, unitWeighingRows: 0 },
      deliveryNotes: [],
      unitWeighing: [],
    };
    const path = writeTruth(empty.dir, none, 'a2.json');
    const result = await run(empty, path);
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 0 / 0');
    expect((await run(empty, path, ['--allow-partial'])).code).toBe(1);
  });

  it('取り込み先に伝票があるのに、正解データが空（伝票 0 件）なら、終了コード 1', async () => {
    const none = {
      version: 1,
      source: 'legacy-manual',
      declared: { deliveryNotes: 0, unitWeighingSlips: 0, unitWeighingRows: 0 },
      deliveryNotes: [],
      unitWeighing: [],
    };
    const path = writeTruth(small.dir, none, 'b.json');
    const result = await run(small, path);
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 0 / 1');
    expect((await run(small, path, ['--allow-partial'])).code).toBe(1);
  });

  it('伝票は全部あるが、行・項目が空（rows: []・items: {}）なら、1 つも比べないので、終了コード 1', async () => {
    const key = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1 };
    const hollow = {
      version: 1,
      source: 'legacy-manual',
      declared: { deliveryNotes: 1, unitWeighingSlips: 1, unitWeighingRows: 0 },
      deliveryNotes: [{ key, items: {} }],
      unitWeighing: [{ key, rows: [] }],
    };
    const path = writeTruth(small.dir, hollow, 'c.json');
    const result = await run(small, path);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('比べた値: 0（一致 0）');
    expect((await run(small, path, ['--allow-partial'])).code).toBe(1);
  });
});

describe('N2: 全件の判定に、項目の網羅（complete: true）を含める', () => {
  it('全伝票を 1 項目ずつ控えただけ（complete なし）なら、0 にならず、「項目は一部のみ」が出る', async () => {
    const result = await run(small, writeTruth(small.dir, smallTruth(), 'd.json'));
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 1 / 1');
    expect(result.stdout).toContain('項目は一部のみ（1 伝票）');
    expect(
      (await run(small, writeTruth(small.dir, smallTruth(), 'd2.json'), ['--allow-partial'])).code,
    ).toBe(5);
  });

  it('complete: true で、全項目が一致すれば、終了コード 0', async () => {
    const result = await run(small, writeTruth(small.dir, completeSmallTruth(), 'e.json'));
    expect(result.code).toBe(0);
    expect(result.stdout.split('\n')[0]).toBe('全件を比べた（1 / 1）');
  });

  it('1 つの伝票に、complete の控えと、complete でない控えがあれば、その伝票は一部のみ', async () => {
    const complete = completeSmallTruth();
    const part = smallTruth();
    const mixed = {
      ...complete,
      declared: { ...part.declared, deliveryNotes: 1 },
      unitWeighing: part.unitWeighing,
    };
    const result = await run(small, writeTruth(small.dir, mixed, 'f.json'));
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('項目は一部のみ（1 伝票）');
  });
});

/** ログインの要求から、使われたパスワードを集め、宛先を記録する（fetch を包む。本物の要求は、そのまま通す）。 */
function watchFetch() {
  const urls: string[] = [];
  const passwords: string[] = [];
  const real = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation((input, init) => {
    urls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const body = init?.body;
    if (typeof body === 'string' && body.includes('"password"')) {
      passwords.push((JSON.parse(body) as { password: string }).password);
    }
    return real(input, init);
  });
  return { urls, passwords };
}

describe('N3: パスワード・宛先・dist', () => {
  it('使ったパスワード（乱数）が、突き合わせの全出力（標準出力・標準エラー・要約）に出ない', async () => {
    const watch = watchFetch();
    const result = await run(small, writeTruth(small.dir, completeSmallTruth(), 'g.json'));
    expect(result.code).toBe(0);
    expect(watch.passwords).toHaveLength(1);
    expect(watch.passwords[0]!.length).toBeGreaterThanOrEqual(32);
    expect(result.all).not.toContain(watch.passwords[0]!);
  });

  it('差があって失敗する実行でも、パスワードが出力に出ない', async () => {
    const watch = watchFetch();
    const truth = completeSmallTruth();
    const note = truth.deliveryNotes[0]!;
    const wrong = {
      ...truth,
      deliveryNotes: [{ ...note, items: { ...note.items, volumeText: '9' } }],
    };
    const result = await run(small, writeTruth(small.dir, wrong, 'h.json'));
    expect(result.code).toBe(1);
    expect(result.all).not.toContain(watch.passwords[0]!);
  });

  it('突き合わせが通信する先は、すべて 127.0.0.1（ほかの宛先へ要求しない）', async () => {
    const watch = watchFetch();
    await run(small, writeTruth(small.dir, completeSmallTruth(), 'i.json'));
    expect(watch.urls.length).toBeGreaterThan(2);
    expect(watch.urls.every((u) => u.startsWith('http://127.0.0.1:'))).toBe(true);
  });

  // `vite build` を、ここで走らせると、重く不安定なので、ビルドの入力と、すでにあるビルド結果を確かめる。
  it('ビルドの入力（vite.config.ts・tsconfig.web.json）に tools/ が含まれない', () => {
    const root = process.cwd();
    expect(readFileSync(join(root, 'vite.config.ts'), 'utf8')).not.toMatch(/tools/);
    const web = JSON.parse(readFileSync(join(root, 'tsconfig.web.json'), 'utf8')) as {
      include: string[];
    };
    expect(web.include.length).toBeGreaterThan(0);
    expect(web.include.some((p) => p.startsWith('tools'))).toBe(false);
  });

  it('ビルド結果（dist/web）が、あれば、tools/ の名前を含まない', () => {
    const dist = join(process.cwd(), 'dist', 'web');
    if (!existsSync(dist)) return;
    const found = listFiles(dist).filter((p) => /tools[\\/]/.test(readFileSync(p, 'utf8')));
    expect(found).toEqual([]);
  });
});

function listFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? listFiles(path) : [path];
  });
}
