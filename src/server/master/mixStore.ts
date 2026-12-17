import type { Db } from '../db/database.ts';
import { InQuery, runStatement } from './sqlSupport.ts';
import type { Statement } from './sqlSupport.ts';
import type { Mix, MixBinLine, MixLineInput, MixWithLines } from './types.ts';

interface MixRow {
  mix_number: string;
  mix_name: string;
  design_strength: number | null;
  slump: number | null;
  max_aggregate_size: number | null;
  cement_type: string;
  volume_surcharge: string;
  fine_aggregate_ratio: string | null;
  remarks: string;
}

interface LineRow {
  mix_number: string;
  bin_number: number;
  ratio: string | null;
  unit_quantity: string | null;
  table_unit_quantity: string | null;
}

const MIX_FROM =
  'mix_number, mix_name, design_strength, slump, max_aggregate_size, cement_type, volume_surcharge, fine_aggregate_ratio, remarks FROM mixes';
const LINE_FROM =
  'mix_number, bin_number, ratio, unit_quantity, table_unit_quantity FROM mix_bin_lines';
const MIX_ORDER = ' ORDER BY mix_number COLLATE NOCASE, mix_number';
const LINE_ORDER = ' ORDER BY mix_number COLLATE NOCASE, bin_number';

function toMix(row: MixRow): Mix {
  return {
    mixNumber: row.mix_number,
    mixName: row.mix_name,
    designStrength: row.design_strength,
    slump: row.slump,
    maxAggregateSize: row.max_aggregate_size,
    cementType: row.cement_type,
    volumeSurcharge: row.volume_surcharge,
    fineAggregateRatio: row.fine_aggregate_ratio,
    remarks: row.remarks,
  };
}

function toLine(row: LineRow): MixBinLine {
  return {
    mixNumber: row.mix_number,
    binNumber: row.bin_number,
    ratio: row.ratio,
    unitQuantity: row.unit_quantity,
    tableUnitQuantity: row.table_unit_quantity,
  };
}

/** 配合ごとにまとめる（大文字小文字を同一視。メモリの中で 1 回）。 */
export function groupMixes(mixes: readonly Mix[], lines: readonly MixBinLine[]): MixWithLines[] {
  const byMix = new Map<string, MixBinLine[]>();
  for (const line of lines) {
    const key = line.mixNumber.toLowerCase();
    const bucket = byMix.get(key);
    if (bucket === undefined) byMix.set(key, [line]);
    else bucket.push(line);
  }
  return mixes.map((mix) => ({ mix, lines: byMix.get(mix.mixNumber.toLowerCase()) ?? [] }));
}

/** 配合（mixes）と、ビン別の値（mix_bin_lines）の表。 */
export class MixStore {
  readonly #listMixes: Statement;
  readonly #listLines: Statement;
  readonly #getMix: Statement;
  readonly #getLines: Statement;
  readonly #insertMix: Statement;
  readonly #updateMix: Statement;
  readonly #deleteMix: Statement;
  readonly #deleteLines: Statement;
  readonly #insertLine: Statement;
  readonly #mixesByNumbers: InQuery<MixRow>;
  readonly #linesByNumbers: InQuery<LineRow>;

  constructor(db: Db) {
    this.#listMixes = db.prepare('SELECT ' + MIX_FROM + MIX_ORDER);
    this.#listLines = db.prepare('SELECT ' + LINE_FROM + LINE_ORDER);
    this.#getMix = db.prepare('SELECT ' + MIX_FROM + ' WHERE mix_number = ?');
    this.#getLines = db.prepare(
      'SELECT ' + LINE_FROM + ' WHERE mix_number = ? ORDER BY bin_number',
    );
    this.#insertMix = db.prepare(
      'INSERT INTO mixes (mix_number, mix_name, design_strength, slump, max_aggregate_size, cement_type, volume_surcharge, fine_aggregate_ratio, remarks) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    );
    this.#updateMix = db.prepare(
      'UPDATE mixes SET mix_name = ?, design_strength = ?, slump = ?, max_aggregate_size = ?, cement_type = ?, volume_surcharge = ?, fine_aggregate_ratio = ?, remarks = ? WHERE mix_number = ?',
    );
    this.#deleteMix = db.prepare('DELETE FROM mixes WHERE mix_number = ?');
    this.#deleteLines = db.prepare('DELETE FROM mix_bin_lines WHERE mix_number = ?');
    this.#insertLine = db.prepare(
      'INSERT INTO mix_bin_lines (mix_number, bin_number, ratio, unit_quantity, table_unit_quantity) VALUES (?, ?, ?, ?, ?)',
    );
    this.#mixesByNumbers = new InQuery<MixRow>(
      db,
      'SELECT ' + MIX_FROM + ' WHERE mix_number IN (',
      ')' + MIX_ORDER,
    );
    this.#linesByNumbers = new InQuery<LineRow>(
      db,
      'SELECT ' + LINE_FROM + ' WHERE mix_number IN (',
      ')' + LINE_ORDER,
    );
  }

  /** 配合の一覧（配合番号順）。問い合わせは 2 回（見出し・ビン別の値。NFR9.3）。 */
  listWithLines(): MixWithLines[] {
    const mixes = (this.#listMixes.all() as MixRow[]).map(toMix);
    const lines = (this.#listLines.all() as LineRow[]).map(toLine);
    return groupMixes(mixes, lines);
  }

  /** 配合番号の一覧から、まとめて読む（C3 の getMixesAndContracts。個数によらず一定の回数）。 */
  listManyWithLines(mixNumbers: readonly string[]): MixWithLines[] {
    const mixes = this.#mixesByNumbers.all(mixNumbers).map(toMix);
    const lines = this.#linesByNumbers.all(mixNumbers).map(toLine);
    return groupMixes(mixes, lines);
  }

  getHeader(mixNumber: string): Mix | undefined {
    const row = this.#getMix.get(mixNumber) as MixRow | undefined;
    return row === undefined ? undefined : toMix(row);
  }

  getLines(mixNumber: string): MixBinLine[] {
    return (this.#getLines.all(mixNumber) as LineRow[]).map(toLine);
  }

  insertHeader(mix: Mix): void {
    runStatement(
      this.#insertMix,
      mix.mixNumber,
      mix.mixName,
      mix.designStrength,
      mix.slump,
      mix.maxAggregateSize,
      mix.cementType,
      mix.volumeSurcharge,
      mix.fineAggregateRatio,
      mix.remarks,
    );
  }

  updateHeader(mix: Mix): number {
    return runStatement(
      this.#updateMix,
      mix.mixName,
      mix.designStrength,
      mix.slump,
      mix.maxAggregateSize,
      mix.cementType,
      mix.volumeSurcharge,
      mix.fineAggregateRatio,
      mix.remarks,
      mix.mixNumber,
    );
  }

  /** ビン別の値を、入れ替える（古い行を消して、新しい行を入れる）。取引の中で呼ぶ。 */
  replaceLines(mixNumber: string, lines: readonly MixLineInput[]): void {
    runStatement(this.#deleteLines, mixNumber);
    for (const line of lines) {
      runStatement(
        this.#insertLine,
        mixNumber,
        line.binNumber,
        line.ratio,
        line.unitQuantity,
        line.tableUnitQuantity,
      );
    }
  }

  /** 配合を消す。ビン別の値は、外部キーの連鎖で一緒に消える。 */
  deleteHeader(mixNumber: string): number {
    return runStatement(this.#deleteMix, mixNumber);
  }
}
