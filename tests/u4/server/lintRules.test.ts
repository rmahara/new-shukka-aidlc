import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// u4 の禁止の規則（T14・NFR8.29・NFR8.37）を、わざと破るコードで確かめる。メモリ上の文字列を検査する。
const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'parse-error');
}

const server = (code: string) => ruleIds(code, 'src/server/plan/probe.ts');
const web = (code: string) => ruleIds(code, 'src/web/plan/probe.tsx');

describe('src/server/plan/ の禁止（10 進の値を number に変えない。T14）', () => {
  it.each([
    ['Number(...)', "export const a = Number('1');"],
    ['new Number(...)', "export const a = new Number('1');"],
    ['parseFloat(...)', "export const a = parseFloat('1');"],
    ['parseInt(...)', "export const a = parseInt('1', 10);"],
    ['Number.parseFloat(...)', "export const a = Number.parseFloat('1');"],
    ['単項の +', 'export const f = (x: string) => +x;'],
    ['.toNumber()', 'export const f = (x: { toNumber(): number }) => x.toNumber();'],
  ])('%s は失敗する', async (_name, code) => {
    expect(await server(code)).toContain('no-restricted-syntax');
  });

  it('整数の検査（Number.isInteger）と、二項の + は使える', async () => {
    expect(
      await server('export const f = (x: number, y: number) => Number.isInteger(x) && x + y > 0;'),
    ).toEqual([]);
  });

  it('SQL を、テンプレートリテラルで組み立てるコードは失敗する（値の連結）', async () => {
    const ids = await server(
      'export const q = (n: string) => `SELECT * FROM plans WHERE contract_code = ${n}`;',
    );
    expect(ids).toContain('no-restricted-syntax');
  });

  it('SQL の固定の文字列と、プレースホルダーは使える', async () => {
    expect(await server("export const q = 'SELECT * FROM plans WHERE contract_code = ?';")).toEqual(
      [],
    );
  });
});

describe('src/web/plan/ の禁止（HTML をそのまま差し込まない。NFR8.29）', () => {
  it('dangerouslySetInnerHTML は失敗する', async () => {
    const code =
      'export const A = (p: { html: string }) => <div dangerouslySetInnerHTML={{ __html: p.html }} />;\n';
    expect(await web(code)).toContain('no-restricted-syntax');
  });

  it('通常の出力は使える', async () => {
    expect(await web('export const A = (p: { text: string }) => <p>{p.text}</p>;\n')).toEqual([]);
  });

  it('SQL を、テンプレートリテラルで組み立てるコードは、画面でも失敗する', async () => {
    expect(await web('export const q = `SELECT 1`;')).toContain('no-restricted-syntax');
  });
});
