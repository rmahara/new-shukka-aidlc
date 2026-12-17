import type { Db } from '../db/database.ts';
import { runStatement } from '../master/index.ts';
import type { Statement } from '../master/index.ts';
import { KeyTupleQuery } from './keyTupleQuery.ts';
import type { Batch, BatchKey, SlipKey } from './types.ts';

interface BatchRow {
  ship_date: string;
  ship_no: number;
  branch_no: number;
  slip_no: number;
  batch_no: number;
  daily_batch_count: number;
  weigh_time: string;
  batch_volume: string;
}

const COLUMNS =
  'ship_date, ship_no, branch_no, slip_no, batch_no, daily_batch_count, weigh_time, batch_volume FROM batches';
const ORDER_BY_KEY = ' ORDER BY ship_date, ship_no, branch_no, slip_no, batch_no';

export function toBatch(row: BatchRow): Batch {
  return {
    shipDate: row.ship_date,
    shipNo: row.ship_no,
    branchNo: row.branch_no,
    slipNo: row.slip_no,
    batchNo: row.batch_no,
    dailyBatchCount: row.daily_batch_count,
    weighTime: row.weigh_time,
    batchVolume: row.batch_volume,
  };
}

/** 修正で変えられる、バッチ単位の値（BR52.5）。 */
export type BatchFieldValues = Pick<Batch, 'dailyBatchCount' | 'weighTime' | 'batchVolume'>;

/** バッチの表（batches）。固定の SQL とプレースホルダーだけ。文は使い回す。 */
export class BatchStore {
  readonly #listByDate: Statement;
  readonly #get: Statement;
  readonly #findByDaily: Statement;
  readonly #maxBatchNo: Statement;
  readonly #maxDaily: Statement;
  readonly #insert: Statement;
  readonly #update: Statement;
  readonly #delete: Statement;
  readonly #countBySlip: Statement;
  readonly #byKeys: KeyTupleQuery<BatchRow>;

  constructor(db: Db) {
    this.#listByDate = db.prepare(
      'SELECT ' +
        COLUMNS +
        ' WHERE ship_date = ? ORDER BY weigh_time, daily_batch_count, ship_no, branch_no, slip_no, batch_no',
    );
    this.#get = db.prepare(
      'SELECT ' +
        COLUMNS +
        ' WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ? AND batch_no = ?',
    );
    this.#findByDaily = db.prepare(
      'SELECT ' + COLUMNS + ' WHERE ship_date = ? AND daily_batch_count = ?',
    );
    this.#maxBatchNo = db.prepare(
      'SELECT MAX(batch_no) AS v FROM batches WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ?',
    );
    this.#maxDaily = db.prepare(
      'SELECT MAX(daily_batch_count) AS v FROM batches WHERE ship_date = ?',
    );
    this.#insert = db.prepare(
      'INSERT INTO batches (ship_date, ship_no, branch_no, slip_no, batch_no, daily_batch_count, weigh_time, batch_volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.#update = db.prepare(
      'UPDATE batches SET daily_batch_count = ?, weigh_time = ?, batch_volume = ? WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ? AND batch_no = ?',
    );
    this.#delete = db.prepare(
      'DELETE FROM batches WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ? AND batch_no = ?',
    );
    this.#countBySlip = db.prepare(
      'SELECT COUNT(*) AS n FROM batches WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ?',
    );
    this.#byKeys = new KeyTupleQuery<BatchRow>(
      db,
      'SELECT ' + COLUMNS + ' WHERE (ship_date, ship_no, branch_no, slip_no) IN (VALUES ',
      ')' + ORDER_BY_KEY,
    );
  }

  /** 1 日のバッチ。計量時刻・当日累計バッチ数・出荷No・枝番・伝票No・バッチ数の順（BR54.1）。 */
  listByDate(shipDate: string): Batch[] {
    return (this.#listByDate.all(shipDate) as BatchRow[]).map(toBatch);
  }

  get(key: BatchKey): Batch | undefined {
    const row = this.#get.get(key.shipDate, key.shipNo, key.branchNo, key.slipNo, key.batchNo) as
      BatchRow | undefined;
    return row === undefined ? undefined : toBatch(row);
  }

  /** その出荷日で、その当日累計バッチ数を使っているバッチ（一意の制約があるので、1 件だけ）。 */
  findByDailyCount(shipDate: string, dailyBatchCount: number): Batch | undefined {
    const row = this.#findByDaily.get(shipDate, dailyBatchCount) as BatchRow | undefined;
    return row === undefined ? undefined : toBatch(row);
  }

  /** その伝票のバッチ数の最大値（なければ null）。 */
  maxBatchNo(key: SlipKey): number | null {
    return (
      this.#maxBatchNo.get(key.shipDate, key.shipNo, key.branchNo, key.slipNo) as {
        v: number | null;
      }
    ).v;
  }

  /** その出荷日の当日累計バッチ数の最大値（なければ null）。 */
  maxDailyCount(shipDate: string): number | null {
    return (this.#maxDaily.get(shipDate) as { v: number | null }).v;
  }

  insert(batch: Batch): void {
    runStatement(
      this.#insert,
      batch.shipDate,
      batch.shipNo,
      batch.branchNo,
      batch.slipNo,
      batch.batchNo,
      batch.dailyBatchCount,
      batch.weighTime,
      batch.batchVolume,
    );
  }

  /** `UPDATE`（行を置き換えない。置き換えると明細が CASCADE で消える）。更新した行の数。 */
  update(key: BatchKey, fields: BatchFieldValues): number {
    return runStatement(
      this.#update,
      fields.dailyBatchCount,
      fields.weighTime,
      fields.batchVolume,
      key.shipDate,
      key.shipNo,
      key.branchNo,
      key.slipNo,
      key.batchNo,
    );
  }

  /** 削除（明細は CASCADE で一緒に消える）。 */
  delete(key: BatchKey): number {
    return runStatement(
      this.#delete,
      key.shipDate,
      key.shipNo,
      key.branchNo,
      key.slipNo,
      key.batchNo,
    );
  }

  /** 1 つの伝票のバッチの件数（1 回。主キーの先頭 4 列。BR53.3）。 */
  countBySlip(key: SlipKey): number {
    return (
      this.#countBySlip.get(key.shipDate, key.shipNo, key.branchNo, key.slipNo) as { n: number }
    ).n;
  }

  /** 伝票のキーの一覧のバッチ（500 件ずつ 1 回）。キーは一意で、並べ替え済み。C6 用。 */
  listBySlips(keys: readonly SlipKey[]): Batch[] {
    return this.#byKeys.all(keys).map(toBatch);
  }
}
