import type { Db } from '../db/database.ts';
import { runStatement } from '../master/index.ts';
import type { Statement } from '../master/index.ts';
import { KeyTupleQuery } from './keyTupleQuery.ts';
import type { BatchKey, BatchLine, SlipKey } from './types.ts';

interface LineRow {
  ship_date: string;
  ship_no: number;
  branch_no: number;
  slip_no: number;
  batch_no: number;
  bin_number: number;
  setting_value: string;
  measured_value: string;
  surface_water_rate: string | null;
}

const COLUMNS =
  'ship_date, ship_no, branch_no, slip_no, batch_no, bin_number, setting_value, measured_value, surface_water_rate FROM batch_lines';

function toLine(row: LineRow): BatchLine {
  return {
    binNumber: row.bin_number,
    settingValue: row.setting_value,
    measuredValue: row.measured_value,
    surfaceWaterRate: row.surface_water_rate,
  };
}

/** C6 用: バッチのキーつきの明細。 */
export interface KeyedLine {
  readonly key: BatchKey;
  readonly line: BatchLine;
}

/** 明細の表（batch_lines）。固定の SQL とプレースホルダーだけ。文は使い回す。 */
export class LineStore {
  readonly #byBatch: Statement;
  readonly #insert: Statement;
  readonly #deleteByBatch: Statement;
  readonly #countByBin: Statement;
  readonly #byKeys: KeyTupleQuery<LineRow>;

  constructor(db: Db) {
    this.#byBatch = db.prepare(
      'SELECT ' +
        COLUMNS +
        ' WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ? AND batch_no = ? ORDER BY bin_number',
    );
    this.#insert = db.prepare(
      'INSERT INTO batch_lines (ship_date, ship_no, branch_no, slip_no, batch_no, bin_number, setting_value, measured_value, surface_water_rate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.#deleteByBatch = db.prepare(
      'DELETE FROM batch_lines WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ? AND batch_no = ?',
    );
    this.#countByBin = db.prepare('SELECT COUNT(*) AS n FROM batch_lines WHERE bin_number = ?');
    this.#byKeys = new KeyTupleQuery<LineRow>(
      db,
      'SELECT ' + COLUMNS + ' WHERE (ship_date, ship_no, branch_no, slip_no) IN (VALUES ',
      ') ORDER BY ship_date, ship_no, branch_no, slip_no, batch_no, bin_number',
    );
  }

  /** そのバッチの明細（ビン番号順）。 */
  listByBatch(key: BatchKey): BatchLine[] {
    return (
      this.#byBatch.all(
        key.shipDate,
        key.shipNo,
        key.branchNo,
        key.slipNo,
        key.batchNo,
      ) as LineRow[]
    ).map(toLine);
  }

  /** 1 行ずつ入れる（途中の失敗の差し込みと、行ごとの値の渡しを単純に保つ）。 */
  insert(key: BatchKey, line: BatchLine): void {
    runStatement(
      this.#insert,
      key.shipDate,
      key.shipNo,
      key.branchNo,
      key.slipNo,
      key.batchNo,
      line.binNumber,
      line.settingValue,
      line.measuredValue,
      line.surfaceWaterRate,
    );
  }

  deleteByBatch(key: BatchKey): number {
    return runStatement(
      this.#deleteByBatch,
      key.shipDate,
      key.shipNo,
      key.branchNo,
      key.slipNo,
      key.batchNo,
    );
  }

  /** そのビンを使う明細の行数（1 回。ビン番号の索引。BR53.2）。 */
  countByBin(binNumber: number): number {
    return (this.#countByBin.get(binNumber) as { n: number }).n;
  }

  /** 伝票のキーの一覧の明細（500 件ずつ 1 回）。バッチのキー・ビン番号の順。C6 用。 */
  listBySlips(keys: readonly SlipKey[]): KeyedLine[] {
    return this.#byKeys.all(keys).map((row) => ({
      key: {
        shipDate: row.ship_date,
        shipNo: row.ship_no,
        branchNo: row.branch_no,
        slipNo: row.slip_no,
        batchNo: row.batch_no,
      },
      line: toLine(row),
    }));
  }
}
