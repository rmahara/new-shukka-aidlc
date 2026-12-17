import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// 禁止の規則（T15・T19、NFR1.3・NFR8.22・NFR8.23）を、わざと破るコードで確かめる。
// メモリ上の文字列を検査する（ファイルは作らない）。
const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'parse-error');
}

const calc = (code: string) => ruleIds(code, 'src/calc/probe.ts');

describe('src/calc/ の禁止（number への変換）', () => {
  it.each([
    ['Number(...)', "export const a = Number('1');"],
    ['new Number(...)', "export const a = new Number('1');"],
    ['parseFloat(...)', "export const a = parseFloat('1');"],
    ['parseInt(...)', "export const a = parseInt('1', 10);"],
    ['Number.parseFloat(...)', "export const a = Number.parseFloat('1');"],
    ['Number.parseInt(...)', "export const a = Number.parseInt('1', 10);"],
    ['単項の +', 'export const f = (x: string) => +x;'],
    ['.toNumber()', 'export const f = (x: { toNumber(): number }) => x.toNumber();'],
  ])('%s は失敗する', async (_name, code) => {
    expect(await calc(code)).toContain('no-restricted-syntax');
  });

  it('整数の検査（Number.isInteger）と、二項の + は使える', async () => {
    const ids = await calc(
      'export const f = (x: number, y: number) => Number.isInteger(x) && x + y > 0;',
    );
    expect(ids).toEqual([]);
  });

  it('全体の SQL のテンプレートの禁止が、src/calc/ でも効く', async () => {
    expect(await calc('export const q = `SELECT 1`;')).toContain('no-restricted-syntax');
  });
});

describe('src/calc/ の禁止（Math・process・eval・入出力・依存の向き）', () => {
  it('Math の使用', async () => {
    expect(await calc('export const a = Math.round(1.5);')).toContain('no-restricted-globals');
  });

  it('process の使用', async () => {
    expect(await calc('export const a = process.env.X;')).toContain('no-restricted-globals');
  });

  it('eval と new Function', async () => {
    expect(await calc("export const a = eval('1');")).toContain('no-eval');
    expect(await calc("export const a = new Function('return 1');")).toContain('no-new-func');
  });

  it('console', async () => {
    expect(await calc("console.log('x');")).toContain('no-console');
  });

  it.each([
    ["import { readFileSync } from 'node:fs';"],
    ["import { join } from 'path';"],
    ["import { app } from '../server/app.ts';"],
    ["import { x } from '../web/frame/x.ts';"],
    ["import { ok } from '../shared/result.ts';"],
  ])('禁止の import: %s', async (code) => {
    expect(await calc(`${code}\nexport const a = 1;`)).toContain('no-restricted-imports');
  });

  it('decimal.js と、src/calc/ の中の import は使える', async () => {
    const ids = await calc(
      "import Decimal from 'decimal.js';\nimport { roundTo } from './round.ts';\nexport const a = [Decimal, roundTo];",
    );
    expect(ids).not.toContain('no-restricted-imports');
  });
});

describe('src/calc/ の外から、入口以外を読まない', () => {
  it('src/server/ から src/calc/forward.ts を読むと失敗する', async () => {
    const ids = await ruleIds(
      "import { computeForward } from '../calc/forward.ts';\nexport const a = computeForward;",
      'src/server/probe.ts',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('src/web/ からも同じ（tsx）', async () => {
    const ids = await ruleIds(
      "import { judge } from '../../calc/judge.ts';\nexport const a = judge;",
      'src/web/screens/probe.tsx',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('入口（src/calc/index.ts）は読める', async () => {
    const ids = await ruleIds(
      "import { judge } from '../calc/index.ts';\nexport const a = judge;",
      'src/server/probe.ts',
    );
    expect(ids).not.toContain('no-restricted-imports');
  });

  it('tests/u2/ は、内部のファイルを読んでよい', async () => {
    const ids = await ruleIds(
      "import { roundTo } from '../../src/calc/round.ts';\nexport const a = roundTo;",
      'tests/u2/probe.test.ts',
    );
    expect(ids).not.toContain('no-restricted-imports');
  });
});
