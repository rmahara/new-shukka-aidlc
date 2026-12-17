import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { makeFixture, importInto } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { sampleShape } from '../support/legacyDb.ts';

let fixture: Fixture | undefined;
afterEach(() => {
  fixture?.cleanup();
  fixture = undefined;
});

function rows(path: string, sql: string): Record<string, unknown>[] {
  const db = new Database(path, { readonly: true });
  try {
    return db.prepare(sql).all() as Record<string, unknown>[];
  } finally {
    db.close();
  }
}

describe('取り込みの通し（小さい例）', () => {
  it('11 の表の内容が、手で決めた期待どおりになる', () => {
    fixture = makeFixture();
    importInto(fixture);
    const t = fixture.targetPath;
    expect(rows(t, 'SELECT * FROM contracts')).toEqual([
      {
        contract_code: 'C0001',
        contractor_name: 'テスト施工',
        site_name: 'テスト現場',
        site_address: 'テスト住所',
        phone: '000-0000',
        remarks: '',
      },
    ]);
    // 比率 0 → NULL、空 → NULL。0.5・3.30 は文字のまま。
    expect(rows(t, 'SELECT bin_number, ratio FROM mix_bin_lines ORDER BY bin_number')).toEqual([
      { bin_number: 1, ratio: null },
      { bin_number: 2, ratio: null },
      { bin_number: 3, ratio: '0.5' },
      { bin_number: 4, ratio: '3.30' },
      { bin_number: 5, ratio: null },
    ]);
    // 4.5 → 4.50 の補正。
    expect(rows(t, 'SELECT planned_quantity FROM plans')).toEqual([{ planned_quantity: '4.50' }]);
    expect(rows(t, 'SELECT quantity, vehicle_number, daily_slip_count FROM slips')).toEqual([
      { quantity: '4.50', vehicle_number: 'テスト車1', daily_slip_count: 1 },
    ]);
    expect(
      rows(
        t,
        'SELECT batch_no, daily_batch_count, weigh_time, batch_volume FROM batches ORDER BY batch_no',
      ),
    ).toEqual([
      { batch_no: 1, daily_batch_count: 1, weigh_time: '08:50', batch_volume: '2.25' },
      { batch_no: 2, daily_batch_count: 2, weigh_time: '08:55', batch_volume: '2.25' },
    ]);
    expect(rows(t, 'SELECT * FROM company_settings')).toEqual([
      { setting_key: 'company', company_name: 'テスト会社', factory_name: 'テスト工場' },
    ]);
    expect(rows(t, 'SELECT difference_digits, water_threshold FROM report_criteria')).toEqual([
      { difference_digits: 1, water_threshold: '1' },
    ]);
  });

  it('users は増えない', () => {
    fixture = makeFixture();
    importInto(fixture);
    expect(rows(fixture.targetPath, 'SELECT COUNT(*) AS n FROM users')).toEqual([{ n: 0 }]);
  });

  it('補正の個数が、列の名前ごとに数えられる', () => {
    fixture = makeFixture();
    const { summary } = importInto(fixture);
    expect(summary.paddedByColumn['plans.planned_quantity']).toBe(1);
    expect(summary.paddedByColumn['slips.quantity']).toBe(1);
    expect(summary.paddedByColumn['contracts.remarks:null-to-empty']).toBe(1);
  });

  it('サンプルの形（536 行）で、件数が一致し、--expect-sample-counts が通る', () => {
    fixture = makeFixture(sampleShape());
    const { summary } = importInto(fixture, {}, { expectSampleCounts: true });
    const byTable = Object.fromEntries(summary.tables.map((t) => [t.target, t.written]));
    expect(byTable['batch_lines']).toBe(536);
    expect(byTable['slips']).toBe(36);
    expect(byTable['company_settings+report_criteria']).toBe(9);
    expect(summary.tables.every((t) => t.read >= 0)).toBe(true);
  });

  it('--expect-sample-counts で件数が違えば止まる（小さい例は件数が違う）', () => {
    fixture = makeFixture();
    expect(() => importInto(fixture!, {}, { expectSampleCounts: true })).toThrowError();
  });
});
