import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { createSlipTarget, rowCount, setupBatch } from '../support/harness.ts';
import type { BatchSetup } from '../support/harness.ts';

// reliability-design §3・scalability-design §1: 表・制約・索引（NFR1.11・NFR7.34・NFR7.36〜NFR7.38・BR51.4・BR52.x）。
const opened: BatchSetup[] = [];
afterEach(() => {
  while (opened.length > 0) opened.pop()?.db.close();
});

function setup(): BatchSetup {
  const s = setupBatch();
  opened.push(s);
  createSlipTarget(s);
  return s;
}

const BATCH_SQL =
  'INSERT INTO batches (ship_date, ship_no, branch_no, slip_no, batch_no, daily_batch_count, weigh_time, batch_volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';
const LINE_SQL =
  'INSERT INTO batch_lines (ship_date, ship_no, branch_no, slip_no, batch_no, bin_number, setting_value, measured_value, surface_water_rate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)';

type Row = [string, number, number, number, number, number, string, string];

function batchRow(overrides: Partial<Record<number, string | number>> = {}): Row {
  const base: Row = ['2026-12-01', 1, 1, 1, 1, 1, '08:30', '2.00'];
  return base.map((v, i) => overrides[i] ?? v) as Row;
}

function addBatch(s: BatchSetup, row: Row = batchRow()): void {
  s.db.prepare(BATCH_SQL).run(...row);
}

function addLine(
  s: BatchSetup,
  bin: number,
  setting: string,
  measured: string,
  surface: string | null,
  batchNo = 1,
): void {
  s.db.prepare(LINE_SQL).run('2026-12-01', 1, 1, 1, batchNo, bin, setting, measured, surface);
}

describe('表の作成', () => {
  it('2 回実行しても壊れず、既存の行を消さない（冪等）', () => {
    const s = setup();
    addBatch(s);
    addLine(s, 1, '100', '99', null);
    ensureSchema(s.db);
    ensureSchema(s.db);
    expect(rowCount(s.db, 'batches')).toBe(1);
    expect(rowCount(s.db, 'batch_lines')).toBe(1);
  });

  it('索引 idx_batch_lines_bin_number がある（追加の索引はこの 1 つだけ）', () => {
    const s = setup();
    const indexes = s.db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name IN ('batches', 'batch_lines') AND name LIKE 'idx_%'",
      )
      .all();
    expect(indexes).toEqual([{ name: 'idx_batch_lines_bin_number' }]);
  });

  it('伝票の表がなければバッチの表を作れない順序（外部キーの参照先は先に作る）', () => {
    const db = openDatabase(':memory:');
    ensureSchema(db);
    const order = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY rowid")
      .all()
      .map((r) => (r as { name: string }).name);
    expect(order.indexOf('slips')).toBeLessThan(order.indexOf('batches'));
    expect(order.indexOf('bins')).toBeLessThan(order.indexOf('batch_lines'));
    expect(order.indexOf('batches')).toBeLessThan(order.indexOf('batch_lines'));
    db.close();
  });
});

describe('主キー・一意', () => {
  it('同じ主キー（伝票のキー + バッチ数）の挿入を拒否する', () => {
    const s = setup();
    addBatch(s);
    expect(() => addBatch(s, batchRow({ 5: 2 }))).toThrow(/UNIQUE/);
  });

  it('同じ (出荷日, 当日累計バッチ数) の挿入を、伝票・バッチ数が違っても拒否する', () => {
    const s = setup();
    addBatch(s);
    expect(() => addBatch(s, batchRow({ 4: 2 }))).toThrow(/UNIQUE/);
    expect(() => addBatch(s, batchRow({ 4: 2, 5: 2 }))).not.toThrow();
  });
});

describe('CHECK', () => {
  it.each([
    ['バッチ数 0', 4, 0],
    ['バッチ数 100', 4, 100],
    ['当日累計バッチ数 0', 5, 0],
    ['当日累計バッチ数 1000', 5, 1000],
  ])('範囲外を拒否する: %s', (_name, index, value) => {
    const s = setup();
    expect(() => addBatch(s, batchRow({ [index]: value, 3: 1 }))).toThrow(/CHECK|FOREIGN/);
  });

  it.each([
    ['24:00', '24:00'],
    ['29:00', '29:00'],
    ['形の誤り', '8:30'],
    ['空', ''],
  ])('計量時刻の誤りを拒否する: %s', (_name, value) => {
    const s = setup();
    expect(() => addBatch(s, batchRow({ 6: value }))).toThrow(/CHECK/);
  });

  it('計量時刻 23:59 と 00:00 は通る', () => {
    const s = setup();
    expect(() => addBatch(s, batchRow({ 6: '23:59' }))).not.toThrow();
    expect(() => addBatch(s, batchRow({ 6: '00:00', 5: 2, 4: 2 }))).not.toThrow();
  });

  it.each([['0.00'], ['00.00'], ['100.00'], ['2'], ['2.5'], ['2.500'], ['a.bc']])(
    '練量 %s を拒否する',
    (value) => {
      const s = setup();
      expect(() => addBatch(s, batchRow({ 7: value }))).toThrow(/CHECK/);
    },
  );

  it('練量 0.01 と 99.99 は通る', () => {
    const s = setup();
    expect(() => addBatch(s, batchRow({ 7: '0.01' }))).not.toThrow();
    expect(() => addBatch(s, batchRow({ 7: '99.99', 5: 2, 4: 2 }))).not.toThrow();
  });

  it.each([[0], [14]])('ビン番号 %i を拒否する', (bin) => {
    const s = setup();
    addBatch(s);
    expect(() => addLine(s, bin, '1', '1', null)).toThrow(/CHECK|FOREIGN/);
  });

  it.each([
    ['整数 6 桁', '123456'],
    ['小数 5 桁', '1.23456'],
    ['先頭が小数点', '.5'],
    ['末尾が小数点', '5.'],
    ['符号', '-1'],
    ['指数', '1e3'],
    ['小数点が 2 つ', '1.2.3'],
    ['空', ''],
  ])('設定値・計量値の書式の誤りを拒否する: %s', (_name, value) => {
    const s = setup();
    addBatch(s);
    expect(() => addLine(s, 1, value, '1', null)).toThrow(/CHECK/);
    expect(() => addLine(s, 1, '1', value, null)).toThrow(/CHECK/);
  });

  it('設定値の境界 99999 と 0.0001 は通る', () => {
    const s = setup();
    addBatch(s);
    expect(() => addLine(s, 1, '99999', '0.0001', null)).not.toThrow();
  });

  it.each([['100'], ['1.23'], ['abc'], ['']])('表面水率 %s を拒否する', (value) => {
    const s = setup();
    addBatch(s);
    expect(() => addLine(s, 3, '1', '1', value)).toThrow(/CHECK/);
  });

  it('表面水率は NULL と 99.9 が通る', () => {
    const s = setup();
    addBatch(s);
    expect(() => addLine(s, 3, '1', '1', null)).not.toThrow();
    expect(() => addLine(s, 4, '1', '1', '99.9')).not.toThrow();
  });
});

describe('外部キー・連鎖', () => {
  it('存在しない伝票へのバッチの挿入を拒否する', () => {
    const s = setup();
    expect(() => addBatch(s, batchRow({ 3: 2 }))).toThrow(/FOREIGN/);
  });

  it('バッチがある伝票を直接削除しようとして、外部キーが拒否する', () => {
    const s = setup();
    addBatch(s);
    expect(() => s.db.exec('DELETE FROM slips')).toThrow(/FOREIGN/);
  });

  it('存在しないバッチへの明細の挿入と、存在しないビンへの挿入を拒否する', () => {
    const s = setup();
    expect(() => addLine(s, 1, '1', '1', null, 9)).toThrow(/FOREIGN/);
    addBatch(s);
    expect(() => addLine(s, 12, '1', '1', null)).toThrow(/FOREIGN/);
  });

  it('明細があるビンを直接削除しようとして、外部キーが拒否する', () => {
    const s = setup();
    addBatch(s);
    addLine(s, 1, '1', '1', null);
    expect(() => s.db.exec('DELETE FROM bins WHERE bin_number = 1')).toThrow(/FOREIGN/);
  });

  it('バッチを削除すると、明細が一緒に消える（CASCADE）', () => {
    const s = setup();
    addBatch(s);
    addLine(s, 1, '1', '1', null);
    addLine(s, 3, '1', '1', '1.0');
    s.db.exec('DELETE FROM batches');
    expect(rowCount(s.db, 'batch_lines')).toBe(0);
  });
});
