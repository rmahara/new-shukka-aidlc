import type { Db } from '../../../src/server/db/database.ts';

// 帳票のテスト用に、表への直接の SQL（準備した文・1 つの取引）で、伝票・バッチ・明細を入れる。
// 値は、架空のものだけ（NFR5.5）。配合 M001 は、テストの準備（seedMasters）が入れたものを使う。

export interface SeedSpec {
  /** 伝票の数。1 日に入りきらなければ、出荷日を進める。 */
  readonly slipCount: number;
  /** i 番目（0 から）の伝票のバッチ数。 */
  readonly batchesFor: (index: number) => number;
  /** 1 バッチに入れる明細の数（ビン 1 から順）。既定 9。 */
  readonly linesPerBatch?: (batchIndex: number) => number;
  readonly firstDate?: string;
}

const SLIPS_PER_DAY = 500;
const MAX_DAILY_BATCHES = 999;

/** 'yyyy-MM-dd' に日数を足す（UTC。表示の日付ではなく、データの生成だけに使う）。 */
function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** ビンを 9 本にそろえ（1〜7 は準備済み）、小数桁を 0〜4 に混ぜる。 */
export function prepareBins(db: Db): void {
  const add = db.prepare(
    'INSERT OR IGNORE INTO bins (bin_number, category, material_name, bin_symbol, decimal_places, is_in_use) VALUES (?, 6, ?, ?, 0, 1)',
  );
  add.run(8, 'テスト材料8', 'X8');
  add.run(9, 'テスト材料9', 'X9');
  const places = db.prepare('UPDATE bins SET decimal_places = ? WHERE bin_number = ?');
  [0, 1, 2, 3, 4, 0, 1, 2, 3].forEach((n, i) => places.run(n, i + 1));
}

export interface SeededSlip {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}

export function seedReportData(db: Db, spec: SeedSpec): SeededSlip[] {
  const firstDate = spec.firstDate ?? '2026-12-01';
  const linesPerBatch = spec.linesPerBatch ?? ((): number => 9);
  // 予定は、(出荷日・契約・配合) が重ならないように、出荷No ごとに別の契約を使う。
  const addContract = db.prepare(
    "INSERT OR IGNORE INTO contracts (contract_code, contractor_name, site_name) VALUES (?, 'テスト施工', 'テスト現場')",
  );
  const addPlan = db.prepare(
    "INSERT INTO plans (ship_date, ship_no, branch_no, contract_code, mix_number, planned_quantity, start_time, remarks) VALUES (?, ?, 1, ?, 'M001', '4.00', '08:00', '')",
  );
  const addSlip = db.prepare(
    "INSERT INTO slips (ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time) VALUES (?, ?, 1, 1, ?, 'M001', ?, 'TEST-01', '4.00', '08:30')",
  );
  const addBatch = db.prepare(
    "INSERT INTO batches (ship_date, ship_no, branch_no, slip_no, batch_no, daily_batch_count, weigh_time, batch_volume) VALUES (?, ?, 1, 1, ?, ?, '08:30', '2.00')",
  );
  const addLine = db.prepare(
    'INSERT INTO batch_lines (ship_date, ship_no, branch_no, slip_no, batch_no, bin_number, setting_value, measured_value, surface_water_rate) VALUES (?, ?, 1, 1, ?, ?, ?, ?, ?)',
  );
  const seeded: SeededSlip[] = [];
  let batchTotal = 0;
  // 1 日に入る数には上限がある（伝票 500・当日累計バッチ数 999）。超える前に、出荷日を進める。
  let day = 0;
  let slipsToday = 0;
  let batchesToday = 0;
  db.transaction(() => {
    for (let i = 0; i < spec.slipCount; i += 1) {
      const count = spec.batchesFor(i);
      if (slipsToday >= SLIPS_PER_DAY || batchesToday + count > MAX_DAILY_BATCHES) {
        day += 1;
        slipsToday = 0;
        batchesToday = 0;
      }
      const shipDate = addDays(firstDate, day);
      slipsToday += 1;
      const shipNo = slipsToday;
      const code = `K${shipNo}`;
      addContract.run(code);
      addPlan.run(shipDate, shipNo, code);
      addSlip.run(shipDate, shipNo, code, shipNo);
      seeded.push({ shipDate, shipNo, branchNo: 1, slipNo: 1 });
      for (let b = 1; b <= count; b += 1) {
        batchesToday += 1;
        addBatch.run(shipDate, shipNo, b, batchesToday);
        const lines = linesPerBatch(batchTotal);
        batchTotal += 1;
        for (let bin = 1; bin <= lines; bin += 1) {
          const aggregate = bin >= 3 && bin <= 7;
          addLine.run(shipDate, shipNo, b, bin, '100', '99', aggregate ? '3.5' : null);
        }
      }
    }
  })();
  return seeded;
}
