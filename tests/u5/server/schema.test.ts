import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import { countRows, setupSlip } from '../support/harness.ts';
import type { SlipSetup } from '../support/harness.ts';

// NFR1.10・NFR7.30: 表・制約。アプリを通さない書き込み（表への直接の SQL）で、制約そのものを確かめる。
let s: SlipSetup;
beforeEach(() => {
  s = setupSlip();
  createPlanOrThrow(s.plan);
});

const INSERT_SLIP =
  'INSERT INTO slips (ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)';

function rawInsert(overrides: Partial<Record<string, unknown>> = {}): void {
  const v = {
    shipDate: '2026-12-01',
    shipNo: 1,
    branchNo: 1,
    slipNo: 1,
    contractCode: 'C0001',
    mixNumber: 'M001',
    daily: 1,
    vehicle: 'TEST-01',
    quantity: '4.00',
    time: '08:30',
    ...overrides,
  };
  s.db
    .prepare(INSERT_SLIP)
    .run(
      v.shipDate,
      v.shipNo,
      v.branchNo,
      v.slipNo,
      v.contractCode,
      v.mixNumber,
      v.daily,
      v.vehicle,
      v.quantity,
      v.time,
    );
}

describe('表の作成（reliability-design §3）', () => {
  it('ensureSchema を 2 回呼んでも壊れない（冪等）', () => {
    rawInsert();
    expect(() => ensureSchema(s.db)).not.toThrow();
    expect(() => ensureSchema(s.db)).not.toThrow();
    expect(countRows(s.db, 'slips')).toBe(1);
  });

  it('追加の索引を持たない（主キーと一意の自動の索引だけ）', () => {
    const names = (
      s.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'slips'")
        .all() as { name: string }[]
    ).map((r) => r.name);
    expect(names.every((n) => n.startsWith('sqlite_autoindex_slips_'))).toBe(true);
  });

  it('予定の表がなければ、伝票の表（外部キーの参照先がない）は、予定のあとに作られる', () => {
    const db = openDatabase(':memory:');
    ensureSchema(db);
    const order = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY rowid").all() as {
        name: string;
      }[]
    ).map((r) => r.name);
    expect(order.indexOf('slips')).toBeGreaterThan(order.indexOf('plans'));
    db.close();
  });
});

describe('主キー・一意・CHECK（アプリを通さない直接の書き込みを拒否する）', () => {
  it('正しい行は入る', () => {
    rawInsert();
    expect(countRows(s.db, 'slips')).toBe(1);
  });

  it('同じ (出荷日・出荷No・枝番・伝票No) は主キー違反', () => {
    rawInsert();
    expect(() => rawInsert({ daily: 2 })).toThrow(/UNIQUE|PRIMARY/);
  });

  it('同じ (出荷日・当日伝票累計台数) は、伝票No が違っても一意の違反', () => {
    rawInsert();
    expect(() => rawInsert({ slipNo: 2 })).toThrow(/UNIQUE/);
  });

  it('当日伝票累計台数は、出荷日が違えば同じ値を使える', () => {
    createPlanOrThrow(s.plan, { shipDate: '2026-12-02' });
    rawInsert();
    rawInsert({ shipDate: '2026-12-02' });
    expect(countRows(s.db, 'slips')).toBe(2);
  });

  it.each([
    ['伝票No 0', { slipNo: 0 }],
    ['伝票No 1000', { slipNo: 1000 }],
    ['当日伝票累計台数 0', { daily: 0 }],
    ['当日伝票累計台数 10000', { daily: 10000 }],
    ['出荷No 1000', { shipNo: 1000 }],
    ['枝番 100', { branchNo: 100 }],
    ['車番が空', { vehicle: '' }],
    ['車番 11 文字', { vehicle: 'ABCDEFGHIJK' }],
    ['製造量 0.00', { quantity: '0.00' }],
    ['製造量 00.00', { quantity: '00.00' }],
    ['製造量 100.00', { quantity: '100.00' }],
    ['製造量の桁（1 桁の小数）', { quantity: '1.5' }],
    ['製造量に文字', { quantity: '1a.50' }],
    ['発時刻 24:00', { time: '24:00' }],
    ['発時刻 29:00', { time: '29:00' }],
    ['発時刻の形', { time: '8:30' }],
  ])('CHECK: %s は拒否される', (_name, overrides) => {
    expect(() => rawInsert(overrides)).toThrow(/CHECK/);
  });

  it('境界の値（伝票No 999・当日 9999・製造量 99.99・0.01・車番 10 文字・23:59・00:00）は入る', () => {
    createPlanOrThrow(s.plan, { shipDate: '2026-12-02' });
    rawInsert({
      slipNo: 999,
      daily: 9999,
      quantity: '99.99',
      vehicle: 'ABCDEFGHIJ',
      time: '23:59',
    });
    rawInsert({ shipDate: '2026-12-02', quantity: '0.01', time: '00:00' });
    expect(countRows(s.db, 'slips')).toBe(2);
  });
});

describe('外部キー', () => {
  it('存在しない予定への挿入は拒否される', () => {
    expect(() => rawInsert({ shipNo: 2 })).toThrow(/FOREIGN KEY/);
  });

  it('伝票がある予定は、u4 を通さない直接の削除も拒否される（RESTRICT）', () => {
    rawInsert();
    expect(() => s.db.exec('DELETE FROM plans')).toThrow(/FOREIGN KEY/);
  });

  it('伝票を消せば、予定を削除できる', () => {
    rawInsert();
    s.db.exec('DELETE FROM slips');
    s.db.exec('DELETE FROM plans');
    expect(countRows(s.db, 'plans')).toBe(0);
  });

  it('契約・配合の列は、外部キーを持たない（予定を通して守られている）。大文字小文字は区別しない', () => {
    rawInsert({ contractCode: 'NONE', mixNumber: 'none' });
    const row = s.db
      .prepare("SELECT COUNT(*) AS n FROM slips WHERE contract_code = 'none'")
      .get() as { n: number };
    expect(row.n).toBe(1);
  });
});
