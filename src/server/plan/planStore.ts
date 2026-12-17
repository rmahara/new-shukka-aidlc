import type { Db } from '../db/database.ts';
import { IN_CHUNK_SIZE, runStatement } from '../master/index.ts';
import type { Statement } from '../master/index.ts';
import type { InstructionValue, Plan, PlanKey } from './types.ts';

interface PlanRow {
  ship_date: string;
  ship_no: number;
  branch_no: number;
  contract_code: string;
  mix_number: string;
  planned_quantity: string;
  start_time: string;
  remarks: string;
}

interface ValueRow {
  ship_date: string;
  ship_no: number;
  branch_no: number;
  bin_number: number;
  instruction_value: string;
}

interface KeyRow {
  ship_date: string;
  ship_no: number;
  branch_no: number;
}

const PLAN_COLUMNS =
  'ship_date, ship_no, branch_no, contract_code, mix_number, planned_quantity, start_time, remarks FROM plans';
const VALUE_COLUMNS =
  'ship_date, ship_no, branch_no, bin_number, instruction_value FROM instruction_values';
const KEY_COLUMNS = 'ship_date, ship_no, branch_no FROM plans';

function toPlan(row: PlanRow): Plan {
  return {
    shipDate: row.ship_date,
    shipNo: row.ship_no,
    branchNo: row.branch_no,
    contractCode: row.contract_code,
    mixNumber: row.mix_number,
    plannedQuantity: row.planned_quantity,
    startTime: row.start_time,
    remarks: row.remarks,
  };
}

function toKey(row: KeyRow): PlanKey {
  return { shipDate: row.ship_date, shipNo: row.ship_no, branchNo: row.branch_no };
}

/**
 * 行値の `IN (VALUES (?,?,?), …)` の文を、キーの件数別に作って使い回す（performance-design §2）。
 * SQL に入れるのは `?` の並びだけで、値は連結しない。500 件ずつに分けて読む。
 */
class KeyTupleQuery<Row> {
  readonly #db: Db;
  readonly #head: string;
  readonly #tail: string;
  readonly #cache = new Map<number, Statement>();

  constructor(db: Db, head: string, tail: string) {
    this.#db = db;
    this.#head = head;
    this.#tail = tail;
  }

  #statementFor(size: number): Statement {
    const cached = this.#cache.get(size);
    if (cached !== undefined) return cached;
    const marks = new Array<string>(size).fill('(?, ?, ?)').join(', ');
    const statement = this.#db.prepare(this.#head + marks + this.#tail);
    this.#cache.set(size, statement);
    return statement;
  }

  all(keys: readonly PlanKey[]): Row[] {
    const rows: Row[] = [];
    for (let start = 0; start < keys.length; start += IN_CHUNK_SIZE) {
      const chunk = keys.slice(start, start + IN_CHUNK_SIZE);
      const params = chunk.flatMap((k) => [k.shipDate, k.shipNo, k.branchNo]);
      rows.push(...(this.#statementFor(chunk.length).all(...params) as Row[]));
    }
    return rows;
  }
}

/** 予定の表（plans）と指示値の表（instruction_values）。固定の SQL とプレースホルダーだけ。文は使い回す。 */
export class PlanStore {
  readonly #listByDate: Statement;
  readonly #listDates: Statement;
  readonly #get: Statement;
  readonly #maxShipNo: Statement;
  readonly #contractShipNo: Statement;
  readonly #maxBranchNo: Statement;
  readonly #findDuplicate: Statement;
  readonly #insert: Statement;
  readonly #update: Statement;
  readonly #deleteValues: Statement;
  readonly #deletePlan: Statement;
  readonly #getValues: Statement;
  readonly #countByContract: Statement;
  readonly #countByMix: Statement;
  readonly #keysByContract: Statement;
  readonly #keysByMix: Statement;
  readonly #countByBin: Statement;
  readonly #plansByKeys: KeyTupleQuery<PlanRow>;
  readonly #valuesByKeys: KeyTupleQuery<ValueRow>;

  constructor(db: Db) {
    this.#listByDate = db.prepare(
      'SELECT ' + PLAN_COLUMNS + ' WHERE ship_date = ? ORDER BY ship_date, ship_no, branch_no',
    );
    this.#listDates = db.prepare('SELECT DISTINCT ship_date FROM plans ORDER BY ship_date DESC');
    this.#get = db.prepare(
      'SELECT ' + PLAN_COLUMNS + ' WHERE ship_date = ? AND ship_no = ? AND branch_no = ?',
    );
    this.#maxShipNo = db.prepare('SELECT MAX(ship_no) AS v FROM plans WHERE ship_date = ?');
    this.#contractShipNo = db.prepare(
      'SELECT MIN(ship_no) AS v FROM plans WHERE ship_date = ? AND contract_code = ?',
    );
    this.#maxBranchNo = db.prepare(
      'SELECT MAX(branch_no) AS v FROM plans WHERE ship_date = ? AND ship_no = ?',
    );
    this.#findDuplicate = db.prepare(
      'SELECT ' +
        KEY_COLUMNS +
        ' WHERE ship_date = ? AND contract_code = ? AND mix_number = ? ORDER BY ship_no, branch_no LIMIT 1',
    );
    this.#insert = db.prepare(
      'INSERT INTO plans (ship_date, ship_no, branch_no, contract_code, mix_number, planned_quantity, start_time, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.#update = db.prepare(
      'UPDATE plans SET planned_quantity = ?, start_time = ?, remarks = ? WHERE ship_date = ? AND ship_no = ? AND branch_no = ?',
    );
    this.#deleteValues = db.prepare(
      'DELETE FROM instruction_values WHERE ship_date = ? AND ship_no = ? AND branch_no = ?',
    );
    this.#deletePlan = db.prepare(
      'DELETE FROM plans WHERE ship_date = ? AND ship_no = ? AND branch_no = ?',
    );
    this.#getValues = db.prepare(
      'SELECT ' +
        VALUE_COLUMNS +
        ' WHERE ship_date = ? AND ship_no = ? AND branch_no = ? ORDER BY bin_number',
    );
    this.#countByContract = db.prepare('SELECT COUNT(*) AS n FROM plans WHERE contract_code = ?');
    this.#countByMix = db.prepare('SELECT COUNT(*) AS n FROM plans WHERE mix_number = ?');
    this.#keysByContract = db.prepare('SELECT ' + KEY_COLUMNS + ' WHERE contract_code = ?');
    this.#keysByMix = db.prepare('SELECT ' + KEY_COLUMNS + ' WHERE mix_number = ?');
    this.#countByBin = db.prepare(
      'SELECT COUNT(*) AS n FROM instruction_values WHERE bin_number = ?',
    );
    this.#plansByKeys = new KeyTupleQuery<PlanRow>(
      db,
      'SELECT ' + PLAN_COLUMNS + ' WHERE (ship_date, ship_no, branch_no) IN (VALUES ',
      ') ORDER BY ship_date, ship_no, branch_no',
    );
    this.#valuesByKeys = new KeyTupleQuery<ValueRow>(
      db,
      'SELECT ' + VALUE_COLUMNS + ' WHERE (ship_date, ship_no, branch_no) IN (VALUES ',
      ') ORDER BY ship_date, ship_no, branch_no, bin_number',
    );
  }

  /** 1 日の予定。出荷No・枝番の数値の昇順（BR35.1）。 */
  listByDate(shipDate: string): Plan[] {
    return (this.#listByDate.all(shipDate) as PlanRow[]).map(toPlan);
  }

  /** 予定がある出荷日。新しい順。 */
  listDates(): string[] {
    return (this.#listDates.all() as { ship_date: string }[]).map((r) => r.ship_date);
  }

  get(key: PlanKey): Plan | undefined {
    const row = this.#get.get(key.shipDate, key.shipNo, key.branchNo) as PlanRow | undefined;
    return row === undefined ? undefined : toPlan(row);
  }

  getValues(key: PlanKey): InstructionValue[] {
    return (this.#getValues.all(key.shipDate, key.shipNo, key.branchNo) as ValueRow[]).map((r) => ({
      binNumber: r.bin_number,
      instructionValue: r.instruction_value,
    }));
  }

  /** まとめて読む（予定・指示値の 2 回。500 件ずつ）。見つからないキーは含めない。 */
  getMany(keys: readonly PlanKey[]): { plans: Plan[]; values: Map<string, InstructionValue[]> } {
    const plans = this.#plansByKeys.all(keys).map(toPlan);
    const values = new Map<string, InstructionValue[]>();
    for (const row of this.#valuesByKeys.all(keys)) {
      const id = `${row.ship_date}/${row.ship_no}/${row.branch_no}`;
      const list = values.get(id) ?? [];
      list.push({ binNumber: row.bin_number, instructionValue: row.instruction_value });
      values.set(id, list);
    }
    return { plans, values };
  }

  /** その出荷日の出荷No の最大値（なければ null）。 */
  maxShipNo(shipDate: string): number | null {
    return (this.#maxShipNo.get(shipDate) as { v: number | null }).v;
  }

  /** その出荷日・その契約の予定の、出荷No の最小値（なければ null）。 */
  contractShipNo(shipDate: string, contractCode: string): number | null {
    return (this.#contractShipNo.get(shipDate, contractCode) as { v: number | null }).v;
  }

  maxBranchNo(shipDate: string, shipNo: number): number | null {
    return (this.#maxBranchNo.get(shipDate, shipNo) as { v: number | null }).v;
  }

  /** 同じ出荷日・契約・配合の予定のキー（大文字小文字を区別しない列の照合）。 */
  findDuplicate(shipDate: string, contractCode: string, mixNumber: string): PlanKey | undefined {
    const row = this.#findDuplicate.get(shipDate, contractCode, mixNumber) as KeyRow | undefined;
    return row === undefined ? undefined : toKey(row);
  }

  insert(plan: Plan): void {
    runStatement(
      this.#insert,
      plan.shipDate,
      plan.shipNo,
      plan.branchNo,
      plan.contractCode,
      plan.mixNumber,
      plan.plannedQuantity,
      plan.startTime,
      plan.remarks,
    );
  }

  /** 更新した行の数。変えるのは予定数量・開始時刻・備考だけ（BR33.1）。 */
  update(key: PlanKey, fields: Pick<Plan, 'plannedQuantity' | 'startTime' | 'remarks'>): number {
    return runStatement(
      this.#update,
      fields.plannedQuantity,
      fields.startTime,
      fields.remarks,
      key.shipDate,
      key.shipNo,
      key.branchNo,
    );
  }

  deleteValues(key: PlanKey): number {
    return runStatement(this.#deleteValues, key.shipDate, key.shipNo, key.branchNo);
  }

  deletePlan(key: PlanKey): number {
    return runStatement(this.#deletePlan, key.shipDate, key.shipNo, key.branchNo);
  }

  countByContract(contractCode: string): number {
    return (this.#countByContract.get(contractCode) as { n: number }).n;
  }

  countByMix(mixNumber: string): number {
    return (this.#countByMix.get(mixNumber) as { n: number }).n;
  }

  keysByContract(contractCode: string): PlanKey[] {
    return (this.#keysByContract.all(contractCode) as KeyRow[]).map(toKey);
  }

  keysByMix(mixNumber: string): PlanKey[] {
    return (this.#keysByMix.all(mixNumber) as KeyRow[]).map(toKey);
  }

  /** 指示値の行で、そのビンを使うものの件数。key はビン番号の文字（SQLite が整数の列と比べる）。 */
  countByBin(binKey: string): number {
    return (this.#countByBin.get(binKey) as { n: number }).n;
  }
}
