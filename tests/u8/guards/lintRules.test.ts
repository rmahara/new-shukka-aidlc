import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// u8 の禁止の規則を、わざと破るコードで確かめる（NFR1.3 の 10 進の扱い・NFR8.72 の出力・依存の向き）。
// メモリ上の文字列を検査する（ファイルは作らない）。
const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'parse-error');
}

const tool = (code: string) => ruleIds(code, 'tools/common/probe.ts');

describe('tools/ の禁止（10 進の領域で number に変換しない）', () => {
  it.each([
    ['Number(...)', "export const a = Number('1');"],
    ['new Number(...)', "export const a = new Number('1');"],
    ['parseFloat(...)', "export const a = parseFloat('1');"],
    ['parseInt(...)', "export const a = parseInt('1', 10);"],
    ['Number.parseFloat(...)', "export const a = Number.parseFloat('1');"],
    ['単項の +', 'export const f = (x: string) => +x;'],
    ['.toNumber()', 'export const f = (x: { toNumber(): number }) => x.toNumber();'],
  ])('%s は失敗する', async (_name, code) => {
    expect(await tool(code)).toContain('no-restricted-syntax');
  });

  it('tests/u8/ でも、同じ禁止が効く', async () => {
    expect(await ruleIds("export const a = Number('1');", 'tests/u8/probe.test.ts')).toContain(
      'no-restricted-syntax',
    );
  });

  it('二項の +・Number.isInteger は使える', async () => {
    expect(
      await tool('export const f = (x: number, y: number) => Number.isInteger(x) && x + y > 0;'),
    ).toEqual([]);
  });

  it('テンプレートリテラルの SQL は失敗する', async () => {
    expect(await tool('export const q = `SELECT 1`;')).toContain('no-restricted-syntax');
  });
});

describe('tools/ の禁止（eval・console）', () => {
  it('eval と new Function は失敗する', async () => {
    expect(await tool("export const a = eval('1');")).toContain('no-eval');
    expect(await tool("export const a = new Function('return 1');")).toContain('no-new-func');
  });

  it('console は、output.ts 以外で失敗する', async () => {
    expect(await tool("console.log('x');")).toContain('no-console');
    expect(await ruleIds("console.error('x');", 'tools/reconcile/probe.ts')).toContain(
      'no-console',
    );
  });

  it('console は、tools/common/output.ts では使える', async () => {
    expect(await ruleIds("console.log('x');", 'tools/common/output.ts')).not.toContain(
      'no-console',
    );
  });
});

describe('src/ から tools/ を読み込まない（依存の向き）', () => {
  it('src/server/ から tools/ を読み込むと失敗する', async () => {
    const ids = await ruleIds(
      "import { printNotice } from '../../tools/common/output.ts';\nexport const a = printNotice;",
      'src/server/probe.ts',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('src/calc/ から tools/ を読み込むと失敗する', async () => {
    const ids = await ruleIds(
      "import { printNotice } from '../../tools/common/output.ts';\nexport const a = printNotice;",
      'src/calc/probe.ts',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('これまでの規則（src/calc/ の入口以外を読み込まない）も、まだ効いている（T15）', async () => {
    const ids = await ruleIds(
      "import { x } from '../calc/round.ts';\nexport const a = x;",
      'src/server/probe.ts',
    );
    expect(ids).toContain('no-restricted-imports');
  });

  it('src/ の中どうしの読み込みは、失敗しない', async () => {
    const ids = await ruleIds(
      "import { fail } from '../shared/result.ts';\nexport const a = fail;",
      'src/server/probe.ts',
    );
    expect(ids).not.toContain('no-restricted-imports');
  });
});
