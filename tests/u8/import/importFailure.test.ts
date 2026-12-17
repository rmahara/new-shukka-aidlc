import { existsSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { runImportCli } from '../../../tools/import-legacy/run.ts';
import { makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { clone, smallExample } from '../support/legacyDb.ts';
import type { LegacyData, WriteOptions } from '../support/legacyDb.ts';
import { capture } from '../support/runTool.ts';

const MARKER = 'ZZ-MARKER';

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

/** 各ケースの値（名前・車番・備考）に、目印の文字列を入れる。 */
function marked(data: LegacyData): LegacyData {
  const d = clone(data);
  d.M_KEIYAKU[0]!['SEKOSHA_MEI'] = MARKER;
  d.M_KEIYAKU[0]!['GENBA_MEI'] = MARKER;
  d.M_BIN[1]!['ZAIRYO_MEI'] = MARKER;
  d.M_HAIGO[0]!['YOBIKATA'] = MARKER;
  d.T_JISSEKI[0]!['SHA_BAN'] = MARKER;
  d.T_YOTEI[0]!['BIKO'] = MARKER;
  return d;
}

interface Case {
  readonly name: string;
  readonly mutate: (d: LegacyData) => void;
  readonly write?: WriteOptions;
  readonly expected: string;
}

const CASES: readonly Case[] = [
  {
    name: '孤児（予定の契約が存在しない）',
    mutate: (d) => {
      d.T_YOTEI[0]!['KEIYAKU_CD'] = 'C9999';
      d.T_JISSEKI[0]!['KEIYAKU_CD'] = 'C9999';
    },
    expected: '[orphan] plans.contract_code',
  },
  {
    name: '主キーの重複（C0001 と c0001）',
    mutate: (d) => {
      d.M_KEIYAKU.push({ ...d.M_KEIYAKU[0]!, KEIYAKU_CD: 'c0001' });
    },
    expected: '[duplicate] contracts',
  },
  {
    name: 'UNIQUE の重複（ビン記号の大文字小文字違い）',
    mutate: (d) => {
      d.M_BIN[1]!['BIN_KIGO'] = 'c1';
    },
    expected: '[unique] bins',
  },
  {
    name: 'バッチ単位の値のずれ',
    mutate: (d) => {
      d.T_DOKAJU[1]!['KEIRYO_JIKOKU'] = '08:51';
    },
    expected: '[mismatch] batches.batch_values',
  },
  {
    name: '必須の欠け（ビン記号）',
    mutate: (d) => {
      d.M_BIN[0]!['BIN_KIGO'] = null;
    },
    expected: '[null] bins.bin_symbol',
  },
  {
    name: '不正な小数',
    mutate: (d) => {
      d.T_DOKAJU[0]!['SETTEI_CHI'] = 'abc';
    },
    expected: '[shape] batch_lines.setting_value',
  },
  {
    name: '範囲外（ビン番号）',
    mutate: (d) => {
      d.M_BIN[0]!['KEIRYO_KETA'] = 9;
    },
    expected: '[range] bins.decimal_places',
  },
  {
    name: '数として保存された 10 進',
    mutate: () => undefined,
    write: { numericColumn: { table: 'T_YOTEI', column: 'YOTEI_SURYO' } },
    expected: '[type] plans.planned_quantity',
  },
  {
    name: '表が足りない',
    mutate: () => undefined,
    write: { omitTable: 'T_DOKAJU' },
    expected: '[shape] T_DOKAJU',
  },
  {
    name: '列が足りない',
    mutate: () => undefined,
    write: { omitColumn: { table: 'M_BIN', column: 'BIN_KIGO' } },
    expected: '[shape] M_BIN.BIN_KIGO',
  },
];

describe('取り込みの失敗: 何も書かれず・終了コード 3・理由とキーが出て・値が出ない', () => {
  it.each(CASES)('$name', async (c) => {
    const data = marked(smallExample());
    c.mutate(data);
    fixture = makeFixture(data, c.write);
    const argv = [
      '--legacy',
      fixture.legacyPath,
      '--target',
      fixture.targetPath,
      '--confirmed-fictional',
    ];
    const run = await capture(() => runImportCli(argv, {}, { context: fixture!.context }));
    expect(run.code).toBe(3);
    expect(run.stderr).toContain(c.expected);
    expect(run.all).not.toContain(MARKER);
    expect(existsSync(fixture.targetPath)).toBe(false);
  });

  it('件数の不一致（--expect-sample-counts）も、取り消されて終了コード 3', async () => {
    fixture = makeFixture(marked(smallExample()));
    const argv = [
      '--legacy',
      fixture.legacyPath,
      '--target',
      fixture.targetPath,
      '--confirmed-fictional',
      '--expect-sample-counts',
    ];
    const run = await capture(() => runImportCli(argv, {}, { context: fixture!.context }));
    expect(run.code).toBe(3);
    expect(run.stderr).toContain('[mismatch] M_BIN');
    expect(run.all).not.toContain(MARKER);
    expect(existsSync(fixture.targetPath)).toBe(false);
  });

  it('旧 DB が SQLite のファイルでないときも、値を出さずに終了コード 3', async () => {
    fixture = makeFixture(smallExample());
    const { writeFileSync } = await import('node:fs');
    writeFileSync(fixture.legacyPath, MARKER + ' not a database');
    const argv = [
      '--legacy',
      fixture.legacyPath,
      '--target',
      fixture.targetPath,
      '--confirmed-fictional',
    ];
    const run = await capture(() => runImportCli(argv, {}, { context: fixture!.context }));
    expect(run.code).toBe(3);
    expect(run.all).not.toContain(MARKER);
  });
});
