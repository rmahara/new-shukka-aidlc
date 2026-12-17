import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

// u3 の禁止の規則（T14・NFR8.29・NFR8.27）を、わざと破るコードで確かめる。
// メモリ上の文字列を検査する（ファイルは作らない）。
const eslint = new ESLint({ cwd: process.cwd() });

async function ruleIds(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? []).map((m) => m.ruleId ?? 'parse-error');
}

const server = (code: string) => ruleIds(code, 'src/server/master/probe.ts');
const codec = (code: string) => ruleIds(code, 'src/server/db/decimalCodec.ts');
const web = (code: string) => ruleIds(code, 'src/web/master/probe.tsx');

describe('src/server/master/・decimalCodec.ts の禁止（10 進の値を number に変えない。T14）', () => {
  it.each([
    ['Number(...)', "export const a = Number('1');"],
    ['new Number(...)', "export const a = new Number('1');"],
    ['parseFloat(...)', "export const a = parseFloat('1');"],
    ['parseInt(...)', "export const a = parseInt('1', 10);"],
    ['Number.parseFloat(...)', "export const a = Number.parseFloat('1');"],
    ['単項の +', 'export const f = (x: string) => +x;'],
    ['.toNumber()', 'export const f = (x: { toNumber(): number }) => x.toNumber();'],
  ])('src/server/master/ で %s は失敗する', async (_name, code) => {
    expect(await server(code)).toContain('no-restricted-syntax');
  });

  it('DecimalCodec でも、同じ禁止が効く', async () => {
    expect(await codec("export const a = Number('1');")).toContain('no-restricted-syntax');
    expect(await codec('export const f = (x: string) => +x;')).toContain('no-restricted-syntax');
  });

  it('整数の検査（Number.isInteger）と、二項の + は使える', async () => {
    const ids = await server(
      'export const f = (x: number, y: number) => Number.isInteger(x) && x + y > 0;',
    );
    expect(ids).toEqual([]);
  });

  it('SQL を、テンプレートリテラルで組み立てるコードは失敗する', async () => {
    const ids = await server(
      'export const q = (n: string) => `SELECT * FROM contracts WHERE contract_code = ${n}`;',
    );
    expect(ids).toContain('no-restricted-syntax');
  });

  it('SQL の文字列と、プレースホルダーは使える', async () => {
    const ids = await server("export const q = 'SELECT * FROM contracts WHERE contract_code = ?';");
    expect(ids).toEqual([]);
  });
});

describe('src/web/master/ の禁止（HTML をそのまま差し込まない。NFR8.29）', () => {
  it('dangerouslySetInnerHTML は失敗する', async () => {
    const code =
      'export const A = (p: { html: string }) => <div dangerouslySetInnerHTML={{ __html: p.html }} />;\n';
    expect(await web(code)).toContain('no-restricted-syntax');
  });

  it('通常の出力は使える。画面では整数の変換（Number.parseInt）は禁止しない', async () => {
    const code =
      "export const A = (p: { text: string }) => <p title={String(Number.parseInt('1', 10))}>{p.text}</p>;\n";
    expect(await web(code)).toEqual([]);
  });

  it('SQL を、テンプレートリテラルで組み立てるコードは、画面でも失敗する', async () => {
    expect(await web('export const q = `SELECT 1`;')).toContain('no-restricted-syntax');
  });
});
