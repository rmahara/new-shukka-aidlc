import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';

let db: Db;

beforeEach(() => {
  db = openDatabase(':memory:');
  ensureSchema(db);
});

function tables(): string[] {
  return (
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as {
      name: string;
    }[]
  ).map((row) => row.name);
}

function insertBin(n: number, symbol: string, category = 4, places = 0): void {
  db.prepare(
    'INSERT INTO bins (bin_number, category, material_name, bin_symbol, decimal_places, is_in_use) VALUES (?, ?, ?, ?, ?, 1)',
  ).run(n, category, 'テスト材料', symbol, places);
}

describe('表の作成（NFR7.15）', () => {
  it('u3 の 6 つの表ができる', () => {
    expect(tables()).toEqual(
      expect.arrayContaining([
        'bins',
        'company_settings',
        'contracts',
        'mix_bin_lines',
        'mixes',
        'report_criteria',
      ]),
    );
  });

  it('2 回実行しても壊れない（冪等）', () => {
    insertBin(1, 'S1');
    expect(() => ensureSchema(db)).not.toThrow();
    expect(tables().filter((name) => name === 'bins')).toHaveLength(1);
    expect((db.prepare('SELECT COUNT(*) AS n FROM bins').get() as { n: number }).n).toBe(1);
  });

  it('外部キーが有効で、mix_bin_lines の索引がある', () => {
    expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as {
      name: string;
    }[];
    expect(indexes.map((i) => i.name)).toContain('idx_mix_bin_lines_bin_number');
  });

  it('外部キーが無効な接続でも、ensureSchema が有効にする', () => {
    const raw = openDatabase(':memory:');
    raw.pragma('foreign_keys = OFF');
    ensureSchema(raw);
    expect(raw.pragma('foreign_keys', { simple: true })).toBe(1);
  });
});

describe('一意の制約（大文字小文字を同一視。NFR2.2）', () => {
  it('契約コードは、大文字小文字だけが違っても重複として拒否される', () => {
    const insert = db.prepare('INSERT INTO contracts (contract_code) VALUES (?)');
    insert.run('C0001');
    expect(() => insert.run('c0001')).toThrow(/UNIQUE|PRIMARY/);
  });

  it('配合番号は、大文字小文字だけが違っても重複として拒否される', () => {
    const insert = db.prepare(
      'INSERT INTO mixes (mix_number, mix_name, volume_surcharge) VALUES (?, ?, ?)',
    );
    insert.run('M001', 'テスト配合', '1.015');
    expect(() => insert.run('m001', 'テスト配合', '1.015')).toThrow(/UNIQUE|PRIMARY/);
  });

  it('ビン記号は、大文字小文字だけが違っても重複として拒否される', () => {
    insertBin(1, 'S1');
    expect(() => insertBin(2, 's1')).toThrow(/UNIQUE/);
  });

  it('ビン番号の重複は拒否される', () => {
    insertBin(1, 'S1');
    expect(() => insertBin(1, 'S2')).toThrow(/UNIQUE|PRIMARY/);
  });
});

describe('CHECK の制約', () => {
  it('ビン番号 0 と 14 を拒否する', () => {
    expect(() => insertBin(0, 'A')).toThrow(/CHECK/);
    expect(() => insertBin(14, 'B')).toThrow(/CHECK/);
    expect(() => insertBin(13, 'C')).not.toThrow();
  });

  it('区分 0 と 7 を拒否する', () => {
    expect(() => insertBin(1, 'A', 0)).toThrow(/CHECK/);
    expect(() => insertBin(2, 'B', 7)).toThrow(/CHECK/);
  });

  it('小数桁 5 を拒否する', () => {
    expect(() => insertBin(1, 'A', 4, 5)).toThrow(/CHECK/);
    expect(() => insertBin(2, 'B', 4, 4)).not.toThrow();
  });

  it('設定の行は、固定の識別子だけ', () => {
    expect(() =>
      db.prepare('INSERT INTO company_settings (setting_key) VALUES (?)').run('other'),
    ).toThrow(/CHECK/);
    expect(() =>
      db.prepare('INSERT INTO report_criteria (setting_key) VALUES (?)').run('other'),
    ).toThrow(/CHECK/);
  });

  it('差の桁 3 を拒否する', () => {
    expect(() =>
      db
        .prepare('INSERT INTO report_criteria (setting_key, difference_digits) VALUES (?, ?)')
        .run('report-criteria', 3),
    ).toThrow(/CHECK/);
  });
});

describe('連鎖の削除と値の往復', () => {
  it('配合を消すと、ビン別の値も消える', () => {
    db.prepare('INSERT INTO mixes (mix_number, mix_name, volume_surcharge) VALUES (?, ?, ?)').run(
      'M001',
      'テスト配合',
      '1.015',
    );
    db.prepare('INSERT INTO mix_bin_lines (mix_number, bin_number, ratio) VALUES (?, ?, ?)').run(
      'm001',
      3,
      '40',
    );
    db.prepare('DELETE FROM mixes WHERE mix_number = ?').run('M001');
    expect((db.prepare('SELECT COUNT(*) AS n FROM mix_bin_lines').get() as { n: number }).n).toBe(
      0,
    );
  });

  it('存在しない配合のビン別の値は入れられない（外部キー）', () => {
    expect(() =>
      db.prepare('INSERT INTO mix_bin_lines (mix_number, bin_number) VALUES (?, ?)').run('M999', 1),
    ).toThrow(/FOREIGN KEY/);
  });

  it('10 進の値は、保存して読み直しても、文字が同じ', () => {
    const values = ['1234567890123456789012345678', '0.50', '100.3', '337.2', '0.0000000000000001'];
    db.prepare('INSERT INTO mixes (mix_number, mix_name, volume_surcharge) VALUES (?, ?, ?)').run(
      'M001',
      'テスト配合',
      '1.015',
    );
    const insert = db.prepare(
      'INSERT INTO mix_bin_lines (mix_number, bin_number, ratio, unit_quantity, table_unit_quantity) VALUES (?, ?, ?, ?, ?)',
    );
    values.forEach((value, index) => insert.run('M001', index + 1, value, value, value));
    const rows = db
      .prepare(
        'SELECT ratio, unit_quantity, table_unit_quantity FROM mix_bin_lines ORDER BY bin_number',
      )
      .all() as { ratio: string; unit_quantity: string; table_unit_quantity: string }[];
    expect(rows.map((r) => r.ratio)).toEqual(values);
    expect(rows.map((r) => r.unit_quantity)).toEqual(values);
    expect(rows.map((r) => r.table_unit_quantity)).toEqual(values);
  });
});
