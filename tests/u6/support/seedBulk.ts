import type { Db } from '../../../src/server/db/database.ts';
import { seedBulkSlips } from '../../u5/support/harness.ts';

export interface BulkSlip {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}

export interface BulkResult {
  readonly plans: readonly { shipDate: string; shipNo: number; branchNo: number }[];
  readonly slips: readonly BulkSlip[];
}

const TOTAL_BINS = 10;

/**
 * 時間・実行計画のテスト用に、表への直接の SQL で、大量に入れる（NFR9.14〜NFR9.18）。
 * 予定 planCount 件・伝票 slipCount 件・バッチ（伝票 1 件に 4 つ）・明細（バッチ 1 つにビン 10 本）。
 * 既定の規模（予定 1 万・伝票 5 万）で、バッチ 20 万・明細 200 万。1 つの取引で、集合の SQL で入れる。
 * 当日累計バッチ数は、出荷日ごとの通し番号（1 日あたり 999 以内になる分布）。
 */
export function seedBulkBatches(db: Db, planCount = 10000, slipCount = 50000): BulkResult {
  const plans = seedBulkSlips(db, planCount, slipCount);
  const addBin = db.prepare(
    'INSERT OR IGNORE INTO bins (bin_number, material_name, category, bin_symbol, decimal_places, is_in_use) VALUES (?, ?, 1, ?, 0, 1)',
  );
  db.transaction(() => {
    for (let n = 1; n <= TOTAL_BINS; n += 1) addBin.run(n, `テスト材料${n}`, `B${n}`);
    db.exec(
      "INSERT INTO batches (ship_date, ship_no, branch_no, slip_no, batch_no, daily_batch_count, weigh_time, batch_volume) SELECT ship_date, ship_no, branch_no, slip_no, n, rn, printf('%02d:%02d', rn % 24, rn % 60), '2.00' FROM ( SELECT s.ship_date, s.ship_no, s.branch_no, s.slip_no, k.n, ROW_NUMBER() OVER ( PARTITION BY s.ship_date ORDER BY s.ship_no, s.branch_no, s.slip_no, k.n ) AS rn FROM slips s CROSS JOIN (SELECT 1 AS n UNION ALL SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4) k )",
    );
    db.exec(
      "INSERT INTO batch_lines (ship_date, ship_no, branch_no, slip_no, batch_no, bin_number, setting_value, measured_value, surface_water_rate) SELECT b.ship_date, b.ship_no, b.branch_no, b.slip_no, b.batch_no, n.bin_number, '100', '99', NULL FROM batches b CROSS JOIN bins n",
    );
  })();
  const slips = db
    .prepare(
      'SELECT ship_date AS shipDate, ship_no AS shipNo, branch_no AS branchNo, slip_no AS slipNo FROM slips ORDER BY ship_date, ship_no, branch_no, slip_no',
    )
    .all() as BulkSlip[];
  return { plans, slips };
}
