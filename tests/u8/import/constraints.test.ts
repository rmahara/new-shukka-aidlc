import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { collationOf, loadConstraints } from '../../../tools/import-legacy/constraints.ts';
import { TARGET_TABLES } from '../../../tools/import-legacy/mapping.ts';

function load() {
  const db = openDatabase(':memory:');
  ensureSchema(db);
  const all = loadConstraints(db, TARGET_TABLES);
  db.close();
  return all;
}

describe('constraints: 取り込み先の表から作る制約の一覧', () => {
  it('11 の表すべてに、主キーがある', () => {
    const all = load();
    expect(all).toHaveLength(11);
    expect(all.every((t) => t.primary.columns.length > 0)).toBe(true);
    expect(all.find((t) => t.table === 'batch_lines')?.primary.columns).toHaveLength(6);
  });

  it('網羅の見張り: UNIQUE は 4・外部キーは 9（schema.ts の制約が増減したら、このテストが失敗して見直しを促す）', () => {
    const all = load();
    const uniques = all.flatMap((t) => t.uniques.map((u) => t.table + ':' + u.columns.join('+')));
    expect(uniques.sort()).toEqual([
      'batches:ship_date+daily_batch_count',
      'bins:bin_symbol',
      'plans:ship_date+contract_code+mix_number',
      'slips:ship_date+daily_slip_count',
    ]);
    const fks = all.flatMap((t) => t.foreignKeys.map((f) => t.table + '>' + f.parentTable));
    expect(fks.sort()).toEqual([
      'batch_lines>batches',
      'batch_lines>bins',
      'batches>slips',
      'instruction_values>bins',
      'instruction_values>plans',
      'mix_bin_lines>mixes',
      'plans>contracts',
      'plans>mixes',
      'slips>plans',
    ]);
  });

  it('照合: 契約コード・配合番号・ビン記号は NOCASE、日付・番号は BINARY', () => {
    const all = load();
    expect(collationOf(all, 'contracts', 'contract_code')).toBe('NOCASE');
    expect(collationOf(all, 'mixes', 'mix_number')).toBe('NOCASE');
    expect(collationOf(all, 'bins', 'bin_symbol')).toBe('NOCASE');
    expect(collationOf(all, 'plans', 'ship_date')).toBe('BINARY');
    expect(collationOf(all, 'bins', 'bin_number')).toBe('BINARY');
  });

  it('INTEGER PRIMARY KEY（索引のない主キー）も、一覧に入る', () => {
    const bins = load().find((t) => t.table === 'bins');
    expect(bins?.primary.columns).toEqual(['bin_number']);
  });

  it('外部キーの列の組が、親の主キーの列の組と対応している', () => {
    const batchLines = load().find((t) => t.table === 'batch_lines');
    const fk = batchLines?.foreignKeys.find((f) => f.parentTable === 'batches');
    expect(fk?.columns).toEqual(fk?.parentColumns);
  });
});
