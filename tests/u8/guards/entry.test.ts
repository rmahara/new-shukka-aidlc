import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { smallExample, writeLegacyDb } from '../support/legacyDb.ts';
import { makeTmpDir } from '../support/tmpRepo.ts';
import type { TmpDir } from '../support/tmpRepo.ts';

// 入口（main.ts）を、実際の子プロセスで動かす。終了コードと、標準出力・標準エラーを確かめる。

const REPO = process.cwd();
const IMPORT_MAIN = 'tools/import-legacy/main.ts';
const RECONCILE_MAIN = 'tools/reconcile/main.ts';

function node(args: string[], env: Record<string, string> = {}) {
  const result = spawnSync(process.execPath, args, {
    cwd: REPO,
    encoding: 'utf8',
    env: {
      ...process.env,
      SHUKKA_LEGACY_DB: '',
      SHUKKA_IMPORT_TARGET: '',
      SHUKKA_TRUTH: '',
      ...env,
    },
    timeout: 60_000,
  });
  return { code: result.status, stdout: result.stdout, stderr: result.stderr };
}

let dir: TmpDir;
beforeAll(() => {
  dir = makeTmpDir('u8-entry-');
  writeLegacyDb(join(dir.root, 'legacy.db'), smallExample());
});
afterAll(() => dir.cleanup());

describe('入口: 取り込み（tools/import-legacy/main.ts）', () => {
  it('引数なしなら、使い方を出して終了コード 2', () => {
    const r = node([IMPORT_MAIN]);
    expect(r.code).toBe(2);
    expect(r.stdout).toContain('使い方: node tools/import-legacy/main.ts');
  });

  it('--help なら、使い方を出して終了コード 0', () => {
    const r = node([IMPORT_MAIN, '--help']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('--confirmed-fictional');
  });

  it('--confirmed-fictional がなければ、確認の文を出し、何も書かず終了コード 2', () => {
    const target = join(dir.root, 'noconfirm.db');
    const r = node([IMPORT_MAIN, '--legacy', join(dir.root, 'legacy.db'), '--target', target]);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain('この道具は、実在しない架空のデータだけを取り込みます。');
    expect(existsSync(target)).toBe(false);
  });

  it('正しい引数なら、取り込んで終了コード 0。引数より環境変数が弱い（環境変数だけでも動く）', () => {
    const target = join(dir.root, 'ok.db');
    const r = node([IMPORT_MAIN, '--confirmed-fictional'], {
      SHUKKA_LEGACY_DB: join(dir.root, 'legacy.db'),
      SHUKKA_IMPORT_TARGET: target,
    });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('取り込みが完了しました。');
    expect(existsSync(target)).toBe(true);
  });
});

describe('入口: 突き合わせ（tools/reconcile/main.ts）', () => {
  it('引数なしなら、使い方を出して終了コード 2', () => {
    const r = node([RECONCILE_MAIN]);
    expect(r.code).toBe(2);
    expect(r.stdout).toContain('使い方: node tools/reconcile/main.ts');
  });

  it('--help なら、終了コードの表を出して終了コード 0', () => {
    const r = node([RECONCILE_MAIN, '--help']);
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('5 一部だけ比べた');
  });

  it('取り込み先も正解データもないパスなら、終了コード 2', () => {
    const r = node([
      RECONCILE_MAIN,
      '--target',
      join(dir.root, 'none.db'),
      '--truth',
      join(dir.root, 'none.json'),
    ]);
    expect(r.code).toBe(2);
  });
});
