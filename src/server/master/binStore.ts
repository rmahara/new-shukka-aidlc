import type { Db } from '../db/database.ts';
import { InQuery, runStatement } from './sqlSupport.ts';
import type { Statement } from './sqlSupport.ts';
import type { Bin } from './types.ts';

interface BinRow {
  bin_number: number;
  category: number;
  material_name: string;
  bin_symbol: string;
  decimal_places: number;
  is_in_use: number;
}

const FROM = 'bin_number, category, material_name, bin_symbol, decimal_places, is_in_use FROM bins';

function toBin(row: BinRow): Bin {
  return {
    binNumber: row.bin_number,
    category: row.category,
    materialName: row.material_name,
    binSymbol: row.bin_symbol,
    decimalPlaces: row.decimal_places,
    isInUse: row.is_in_use === 1,
  };
}

/** 計量ビンの表（bins）。 */
export class BinStore {
  readonly #list: Statement;
  readonly #listInUse: Statement;
  readonly #get: Statement;
  readonly #findBySymbol: Statement;
  readonly #countByCategory: Statement;
  readonly #insert: Statement;
  readonly #update: Statement;
  readonly #delete: Statement;
  readonly #byNumbers: InQuery<BinRow>;

  constructor(db: Db) {
    this.#list = db.prepare('SELECT ' + FROM + ' ORDER BY bin_number');
    this.#listInUse = db.prepare('SELECT ' + FROM + ' WHERE is_in_use = 1 ORDER BY bin_number');
    this.#get = db.prepare('SELECT ' + FROM + ' WHERE bin_number = ?');
    this.#findBySymbol = db.prepare('SELECT ' + FROM + ' WHERE bin_symbol = ?');
    this.#countByCategory = db.prepare(
      'SELECT COUNT(*) AS n FROM bins WHERE category = ? AND bin_number <> ?',
    );
    this.#insert = db.prepare(
      'INSERT INTO bins (bin_number, category, material_name, bin_symbol, decimal_places, is_in_use) VALUES (?, ?, ?, ?, ?, ?)',
    );
    this.#update = db.prepare(
      'UPDATE bins SET category = ?, material_name = ?, bin_symbol = ?, decimal_places = ?, is_in_use = ? WHERE bin_number = ?',
    );
    this.#delete = db.prepare('DELETE FROM bins WHERE bin_number = ?');
    this.#byNumbers = new InQuery<BinRow>(
      db,
      'SELECT ' + FROM + ' WHERE bin_number IN (',
      ') ORDER BY bin_number',
    );
  }

  /** ビン番号順（BR10.6）。 */
  list(onlyInUse = false): Bin[] {
    const statement = onlyInUse ? this.#listInUse : this.#list;
    return (statement.all() as BinRow[]).map(toBin);
  }

  get(binNumber: number): Bin | undefined {
    const row = this.#get.get(binNumber) as BinRow | undefined;
    return row === undefined ? undefined : toBin(row);
  }

  getMany(binNumbers: readonly number[]): Bin[] {
    return this.#byNumbers.all(binNumbers).map(toBin);
  }

  /** ビン記号（大文字小文字を同一視）で引く。 */
  findBySymbol(binSymbol: string): Bin | undefined {
    const row = this.#findBySymbol.get(binSymbol) as BinRow | undefined;
    return row === undefined ? undefined : toBin(row);
  }

  /** 区分のビンの数（使用を外したビンも含む）。`exceptBinNumber` のビン自身は数えない（BR14.3）。 */
  countInCategory(category: number, exceptBinNumber: number): number {
    const row = this.#countByCategory.get(category, exceptBinNumber) as { n: number };
    return row.n;
  }

  insert(bin: Bin): void {
    runStatement(
      this.#insert,
      bin.binNumber,
      bin.category,
      bin.materialName,
      bin.binSymbol,
      bin.decimalPlaces,
      bin.isInUse ? 1 : 0,
    );
  }

  update(bin: Bin): number {
    return runStatement(
      this.#update,
      bin.category,
      bin.materialName,
      bin.binSymbol,
      bin.decimalPlaces,
      bin.isInUse ? 1 : 0,
      bin.binNumber,
    );
  }

  delete(binNumber: number): number {
    return runStatement(this.#delete, binNumber);
  }
}
