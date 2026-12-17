import { beforeEach, describe, expect, it } from 'vitest';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { toFixedDecimalText, isPositiveDecimal } from '../../../src/server/db/decimalCodec.ts';
import {
  countRows,
  createPlanOrThrow,
  insertInstructionValue,
  setupPlan,
} from '../support/harness.ts';
import type { PlanSetup } from '../support/harness.ts';

// NFR1.9・NFR7.23: 表・制約・10 進の部品。アプリを通さない書き込み（表への直接の SQL）で、制約そのものを確かめる。
let s: PlanSetup;
beforeEach(() => {
  s = setupPlan();
});

const INSERT_PLAN =
  'INSERT INTO plans (ship_date, ship_no, branch_no, contract_code, mix_number, planned_quantity, start_time, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)';

function rawInsert(overrides: Partial<Record<string, unknown>> = {}): void {
  const v = {
    shipDate: '2026-12-01',
    shipNo: 1,
    branchNo: 1,
    contractCode: 'C0001',
    mixNumber: 'M001',
    quantity: '12.50',
    startTime: '08:30',
    remarks: '',
    ...overrides,
  };
  s.db
    .prepare(INSERT_PLAN)
    .run(
      v.shipDate,
      v.shipNo,
      v.branchNo,
      v.contractCode,
      v.mixNumber,
      v.quantity,
      v.startTime,
      v.remarks,
    );
}

describe('表の作成（reliability-design §3）', () => {
  it('ensureSchema を 2 回呼んでも壊れない（冪等）', () => {
    createPlanOrThrow(s.plan);
    expect(() => ensureSchema(s.db)).not.toThrow();
    expect(() => ensureSchema(s.db)).not.toThrow();
    expect(countRows(s.db, 'plans')).toBe(1);
  });

  it('補足の索引（契約コード・配合番号・ビン番号）がある', () => {
    const names = (
      s.db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all() as {
        name: string;
      }[]
    ).map((r) => r.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'idx_plans_contract_code',
        'idx_plans_mix_number',
        'idx_instruction_values_bin_number',
      ]),
    );
  });
});

describe('主キー・一意・CHECK（アプリを通さない直接の書き込みを拒否する）', () => {
  it('正しい行は入る', () => {
    rawInsert();
    expect(countRows(s.db, 'plans')).toBe(1);
  });

  it('同じ (出荷日・出荷No・枝番) は主キー違反', () => {
    rawInsert();
    expect(() => rawInsert({ contractCode: 'C0002' })).toThrow(/UNIQUE|PRIMARY/);
  });

  it('同じ (出荷日・契約・配合) は、番号が違っても一意の違反（契約の大文字小文字は区別しない）', () => {
    rawInsert();
    expect(() => rawInsert({ shipNo: 2, contractCode: 'c0001' })).toThrow(/UNIQUE/);
  });

  it.each([
    ['出荷No 0', { shipNo: 0 }],
    ['出荷No 1000', { shipNo: 1000 }],
    ['枝番 0', { branchNo: 0 }],
    ['枝番 100', { branchNo: 100 }],
    ['数量 0.00', { quantity: '0.00' }],
    ['数量 1000.00', { quantity: '1000.00' }],
    ['数量の桁（1 桁の小数）', { quantity: '1.5' }],
    ['数量に文字', { quantity: '1a.50' }],
    ['開始時刻 24:00', { startTime: '24:00' }],
    ['開始時刻の形', { startTime: '8:30' }],
    ['出荷日の形', { shipDate: '2026/12/01' }],
    ['備考 201 文字', { remarks: 'あ'.repeat(201) }],
  ])('CHECK: %s は拒否される', (_name, overrides) => {
    expect(() => rawInsert(overrides)).toThrow(/CHECK/);
  });

  it('境界の値（出荷No 999・枝番 99・数量 999.99・23:59）は入る', () => {
    rawInsert({ shipNo: 999, branchNo: 99, quantity: '999.99', startTime: '23:59' });
    expect(countRows(s.db, 'plans')).toBe(1);
  });
});

describe('外部キー', () => {
  it.each([
    ['存在しない契約', { contractCode: 'NONE' }],
    ['存在しない配合', { mixNumber: 'NONE' }],
  ])('%s の予定は入らない', (_name, overrides) => {
    expect(() => rawInsert(overrides)).toThrow(/FOREIGN KEY/);
  });

  it('使用中の契約・配合は、u3 を通さない直接の削除も拒否される（RESTRICT）', () => {
    rawInsert();
    expect(() => s.db.exec("DELETE FROM contracts WHERE contract_code = 'C0001'")).toThrow(
      /FOREIGN KEY/,
    );
    expect(() => s.db.exec("DELETE FROM mixes WHERE mix_number = 'M001'")).toThrow(/FOREIGN KEY/);
  });

  it('指示値: 存在しないビン・存在しない予定は入らない。使用中のビンの直接の削除は拒否される', () => {
    rawInsert();
    const key = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 };
    expect(() => insertInstructionValue(s.db, key, 99, '1')).toThrow(/FOREIGN KEY|CHECK/);
    expect(() => insertInstructionValue(s.db, { ...key, shipNo: 2 }, 3, '1')).toThrow(
      /FOREIGN KEY/,
    );
    insertInstructionValue(s.db, key, 3, '337');
    expect(() => s.db.exec('DELETE FROM bins WHERE bin_number = 3')).toThrow(/FOREIGN KEY/);
  });

  it('予定を直接消すと、指示値が連鎖して消える（CASCADE）', () => {
    rawInsert();
    const key = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 };
    insertInstructionValue(s.db, key, 3, '337');
    insertInstructionValue(s.db, key, 4, '295');
    s.db.exec('DELETE FROM plans');
    expect(countRows(s.db, 'instruction_values')).toBe(0);
  });
});

describe('10 進の部品（NFR1.9）', () => {
  it.each([
    ['0', false],
    ['0.00', false],
    ['0.01', true],
    ['12.5', true],
    ['-1', false],
    ['', false],
    ['１２', false],
    ['1e2', false],
  ])('isPositiveDecimal(%j) は %s', (text, expected) => {
    expect(isPositiveDecimal(text)).toBe(expected);
  });

  it.each([
    ['12.5', 2, '12.50'],
    ['999.99', 2, '999.99'],
    ['7', 2, '7.00'],
    ['007.5', 2, '7.50'],
    ['0.1', 2, '0.10'],
  ])('toFixedDecimalText(%j, %i) は %j', (text, places, expected) => {
    expect(toFixedDecimalText(text, places)).toBe(expected);
  });

  it.each([
    ['1.234', '指定の桁より長い（丸めが要る）'],
    ['', '空'],
    ['-1.5', '符号'],
    ['9'.repeat(41), '桁あふれ'],
  ])('toFixedDecimalText(%j, 2) は null: %s', (text) => {
    expect(toFixedDecimalText(text, 2)).toBeNull();
  });
});
