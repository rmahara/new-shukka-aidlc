import type { Db } from '../db/database.ts';
import { runStatement } from '../master/index.ts';
import type { Statement } from '../master/index.ts';
import { KeyTupleQuery } from './keyTupleQuery.ts';
import type { PlanKey, Slip, SlipKey } from './types.ts';

interface SlipRow {
  ship_date: string;
  ship_no: number;
  branch_no: number;
  slip_no: number;
  contract_code: string;
  mix_number: string;
  daily_slip_count: number;
  vehicle_number: string;
  quantity: string;
  departure_time: string;
}

const COLUMNS =
  'ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time FROM slips';

function toSlip(row: SlipRow): Slip {
  return {
    shipDate: row.ship_date,
    shipNo: row.ship_no,
    branchNo: row.branch_no,
    slipNo: row.slip_no,
    contractCode: row.contract_code,
    mixNumber: row.mix_number,
    dailySlipCount: row.daily_slip_count,
    vehicleNumber: row.vehicle_number,
    quantity: row.quantity,
    departureTime: row.departure_time,
  };
}

/** 範囲の検索の境界（すべて入れる。空の端は、呼ぶ側が最小・最大で埋める）。 */
export interface RangeBounds {
  readonly fromDate: string;
  readonly toDate: string;
  readonly from: readonly [number, number, number];
  readonly to: readonly [number, number, number];
}

/** 伝票の表（slips）。固定の SQL とプレースホルダーだけ。文は使い回す。 */
export class SlipStore {
  readonly #listByDate: Statement;
  readonly #listDates: Statement;
  readonly #listByPlan: Statement;
  readonly #get: Statement;
  readonly #find: Statement;
  readonly #maxSlipNo: Statement;
  readonly #maxDailyCount: Statement;
  readonly #insert: Statement;
  readonly #update: Statement;
  readonly #delete: Statement;
  readonly #countUsages: Statement;
  readonly #countByKeys: KeyTupleQuery<{ n: number }>;

  constructor(db: Db) {
    this.#listByDate = db.prepare(
      'SELECT ' +
        COLUMNS +
        ' WHERE ship_date = ? ORDER BY departure_time, ship_no, branch_no, slip_no',
    );
    this.#listDates = db.prepare('SELECT DISTINCT ship_date FROM slips ORDER BY ship_date DESC');
    this.#listByPlan = db.prepare(
      'SELECT ' +
        COLUMNS +
        ' WHERE ship_date = ? AND ship_no = ? AND branch_no = ? ORDER BY departure_time, slip_no',
    );
    this.#get = db.prepare(
      'SELECT ' +
        COLUMNS +
        ' WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ?',
    );
    this.#find = db.prepare(
      'SELECT ' +
        COLUMNS +
        ' WHERE ship_date BETWEEN ? AND ?' +
        ' AND (ship_no, branch_no, slip_no) >= (?, ?, ?)' +
        ' AND (ship_no, branch_no, slip_no) <= (?, ?, ?)' +
        ' ORDER BY ship_date, ship_no, branch_no, slip_no',
    );
    this.#maxSlipNo = db.prepare(
      'SELECT MAX(slip_no) AS v FROM slips WHERE ship_date = ? AND ship_no = ? AND branch_no = ?',
    );
    this.#maxDailyCount = db.prepare(
      'SELECT MAX(daily_slip_count) AS v FROM slips WHERE ship_date = ?',
    );
    this.#insert = db.prepare(
      'INSERT INTO slips (ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.#update = db.prepare(
      'UPDATE slips SET vehicle_number = ?, quantity = ?, departure_time = ? WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ?',
    );
    this.#delete = db.prepare(
      'DELETE FROM slips WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ?',
    );
    this.#countUsages = db.prepare(
      'SELECT COUNT(*) AS n FROM slips WHERE ship_date = ? AND ship_no = ? AND branch_no = ?',
    );
    this.#countByKeys = new KeyTupleQuery<{ n: number }>(
      db,
      'SELECT COUNT(*) AS n FROM slips WHERE (ship_date, ship_no, branch_no) IN (VALUES ',
      ')',
    );
  }

  /** 1 日の伝票。発時刻・出荷No・枝番・伝票No の順（BR44.1）。 */
  listByDate(shipDate: string): Slip[] {
    return (this.#listByDate.all(shipDate) as SlipRow[]).map(toSlip);
  }

  /** 伝票がある出荷日。新しい順。 */
  listDates(): string[] {
    return (this.#listDates.all() as { ship_date: string }[]).map((r) => r.ship_date);
  }

  /** 1 つの予定の伝票。発時刻・伝票No の順。 */
  listByPlan(key: PlanKey): Slip[] {
    return (this.#listByPlan.all(key.shipDate, key.shipNo, key.branchNo) as SlipRow[]).map(toSlip);
  }

  get(key: SlipKey): Slip | undefined {
    const row = this.#get.get(key.shipDate, key.shipNo, key.branchNo, key.slipNo) as
      SlipRow | undefined;
    return row === undefined ? undefined : toSlip(row);
  }

  /** 出荷日・出荷No の範囲（両端を含む）。出荷日・出荷No・枝番・伝票No の順。 */
  find(bounds: RangeBounds): Slip[] {
    const { from, to } = bounds;
    return (this.#find.all(bounds.fromDate, bounds.toDate, ...from, ...to) as SlipRow[]).map(
      toSlip,
    );
  }

  /** その予定の伝票No の最大値（なければ null）。 */
  maxSlipNo(key: PlanKey): number | null {
    return (this.#maxSlipNo.get(key.shipDate, key.shipNo, key.branchNo) as { v: number | null }).v;
  }

  /** その出荷日の当日伝票累計台数の最大値（なければ null）。 */
  maxDailyCount(shipDate: string): number | null {
    return (this.#maxDailyCount.get(shipDate) as { v: number | null }).v;
  }

  insert(slip: Slip): void {
    runStatement(
      this.#insert,
      slip.shipDate,
      slip.shipNo,
      slip.branchNo,
      slip.slipNo,
      slip.contractCode,
      slip.mixNumber,
      slip.dailySlipCount,
      slip.vehicleNumber,
      slip.quantity,
      slip.departureTime,
    );
  }

  /** 更新した行の数。変えるのは車番・製造量・発時刻だけ（BR42.1）。 */
  update(key: SlipKey, fields: Pick<Slip, 'vehicleNumber' | 'quantity' | 'departureTime'>): number {
    return runStatement(
      this.#update,
      fields.vehicleNumber,
      fields.quantity,
      fields.departureTime,
      key.shipDate,
      key.shipNo,
      key.branchNo,
      key.slipNo,
    );
  }

  delete(key: SlipKey): number {
    return runStatement(this.#delete, key.shipDate, key.shipNo, key.branchNo, key.slipNo);
  }

  /** 1 つの予定の伝票の件数（1 回。主キーの先頭 3 列）。 */
  countUsages(key: PlanKey): number {
    return (this.#countUsages.get(key.shipDate, key.shipNo, key.branchNo) as { n: number }).n;
  }

  /** 予定のキーの一覧に対する伝票の件数の合計（500 件ずつ 1 回）。キーは一意。 */
  countMany(keys: readonly PlanKey[]): number {
    return this.#countByKeys.all(keys).reduce((sum, row) => sum + row.n, 0);
  }
}
