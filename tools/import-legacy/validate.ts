import type { Problem } from '../common/errors.ts';
import { collationOf } from './constraints.ts';
import type { KeyConstraint, TableConstraints } from './constraints.ts';
import { MAPPERS } from './mapping.ts';
import type { Part } from './mapping.ts';
import type { LegacyRow, NewRow, SqlValue } from './rowMapper.ts';
import { SettingsAccumulator } from './settings.ts';

// 1 回目の読みの検査。形・範囲・必須・型は mapping.ts が行ごとに調べ、ここでは、主キーと UNIQUE の重複・
// 外部キーの孤児・バッチ単位の値のずれ・写しの食い違いを調べる。メモリに持つのは、キーとバッチ単位の値だけ。
// 問題は、先頭 50 件と、残りの件数（1 件目で止めない。旧データを一度に直せるように）。

export const MAX_PROBLEMS = 50;
const SEPARATOR = '\u0001';

/** SQLite の NOCASE と同じ範囲（ASCII の A〜Z だけ）を畳む。toLowerCase() は使わない（全角英字まで畳むため）。 */
export function foldNocase(text: string): string {
  return text.replace(/[A-Z]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 32));
}

function foldValue(value: SqlValue | undefined, collation: string): string {
  const text = value === null || value === undefined ? '\u0000' : String(value);
  return collation === 'NOCASE' ? foldNocase(text) : text;
}

function foldKey(row: NewRow, columns: readonly string[], collations: readonly string[]): string {
  return columns.map((c, i) => foldValue(row[c], collations[i] ?? 'BINARY')).join(SEPARATOR);
}

const SAFE_KEY = /^[\x20-\x7e]{1,40}$/;

export function displayKey(row: NewRow, columns: readonly string[]): string {
  return columns
    .map((c) => {
      const v = row[c];
      const text = v === null || v === undefined ? '?' : String(v);
      return SAFE_KEY.test(text) ? text : '?';
    })
    .join('/');
}

export interface ValidationResult {
  readonly problems: readonly Problem[];
  readonly omitted: number;
  readonly padded: Readonly<Record<string, number>>;
  /** 旧の表ごとに読んだ行数。 */
  readonly read: Readonly<Record<string, number>>;
  /** 新しい表ごとに書く行数（バッチは（伝票, バッチ数）の組の数）。 */
  readonly toWrite: Readonly<Record<string, number>>;
}

export class Validator {
  private readonly constraints: readonly TableConstraints[];
  private readonly keySets = new Map<string, Set<string>>();
  private readonly planCopies = new Map<string, string>();
  private readonly batchValues = new Map<string, string>();
  private readonly settings = new SettingsAccumulator();
  private readonly problems: Problem[] = [];
  private readonly padded: Record<string, number> = {};
  private readonly read: Record<string, number> = {};
  private readonly toWrite: Record<string, number> = {};
  private omitted = 0;

  constructor(constraints: readonly TableConstraints[]) {
    this.constraints = constraints;
  }

  /** 旧の 1 行を検査する。 */
  feed(legacyTable: string, raw: LegacyRow): void {
    this.read[legacyTable] = (this.read[legacyTable] ?? 0) + 1;
    if (legacyTable === 'M_SETTEI') {
      for (const p of this.settings.add(raw)) this.report(p);
      return;
    }
    const mapper = MAPPERS[legacyTable];
    if (mapper === undefined) return;
    const result = mapper(raw);
    if (!result.ok) {
      this.addPadded(result.padded, legacyTable, true);
      for (const p of result.problems) this.report(p);
      return;
    }
    const firstBatch = this.partsOk(result.parts);
    this.addPadded(result.padded, legacyTable, firstBatch);
  }

  /** 全部を読み終えたあとの検査と、結果。 */
  finish(): ValidationResult {
    const built = this.settings.build();
    for (const p of built.problems) this.report(p);
    for (const [label, n] of Object.entries(this.countPadded(built.padded))) {
      this.padded[label] = (this.padded[label] ?? 0) + n;
    }
    this.toWrite['company_settings'] = 1;
    this.toWrite['report_criteria'] = 1;
    return {
      problems: this.problems,
      omitted: this.omitted,
      padded: this.padded,
      read: this.read,
      toWrite: this.toWrite,
    };
  }

  private countPadded(labels: readonly string[]): Record<string, number> {
    const out: Record<string, number> = {};
    for (const l of labels) out[l] = (out[l] ?? 0) + 1;
    return out;
  }

  private addPadded(labels: readonly string[], legacyTable: string, countBatch: boolean): void {
    for (const label of labels) {
      // バッチ単位の列の補正は、同じバッチの行ごとには数えない（バッチごとに 1 回）。
      if (legacyTable === 'T_DOKAJU' && label.startsWith('batches.') && !countBatch) continue;
      this.padded[label] = (this.padded[label] ?? 0) + 1;
    }
  }

  private report(problem: Problem): void {
    if (this.problems.length < MAX_PROBLEMS) this.problems.push(problem);
    else this.omitted += 1;
  }

  /** 行の部品を検査する。バッチを初めて見たときだけ true。 */
  private partsOk(parts: readonly Part[]): boolean {
    let firstBatch = true;
    for (const part of parts) {
      if (part.table === 'batches') firstBatch = this.checkBatch(part.row);
      else this.checkRow(part);
      this.toWrite[part.table] =
        part.table === 'batches' ? this.batchValues.size : (this.toWrite[part.table] ?? 0) + 1;
    }
    return firstBatch;
  }

  private checkBatch(row: NewRow): boolean {
    const t = this.constraints.find((c) => c.table === 'batches');
    if (t === undefined) return true;
    const pk = foldKey(row, t.primary.columns, t.primary.collations);
    const values = [row['daily_batch_count'], row['weigh_time'], row['batch_volume']].join(
      SEPARATOR,
    );
    const seen = this.batchValues.get(pk);
    if (seen !== undefined) {
      if (seen !== values) {
        this.report({
          table: 'batches',
          column: 'batch_values',
          key: displayKey(row, t.primary.columns),
          reason: 'mismatch',
        });
      }
      return false;
    }
    this.batchValues.set(pk, values);
    this.checkRow({ table: 'batches', row });
    return true;
  }

  private checkRow(part: Part): void {
    const t = this.constraints.find((c) => c.table === part.table);
    if (t === undefined) return;
    this.checkKey(t, t.primary, 'duplicate', part.row);
    for (const u of t.uniques) this.checkKey(t, u, 'unique', part.row);
    for (const fk of t.foreignKeys) this.checkForeignKey(t, fk, part.row);
    this.checkExtra(part);
  }

  private checkKey(
    t: TableConstraints,
    key: KeyConstraint,
    reason: 'duplicate' | 'unique',
    row: NewRow,
  ): void {
    const id = t.table + '|' + key.columns.join(',');
    const set = this.keySets.get(id) ?? new Set<string>();
    this.keySets.set(id, set);
    const folded = foldKey(row, key.columns, key.collations);
    if (set.has(folded)) {
      const where = displayKey(row, t.primary.columns);
      this.report(
        reason === 'unique'
          ? { table: t.table, column: key.columns.join('+'), key: where, reason }
          : { table: t.table, key: where, reason },
      );
      return;
    }
    set.add(folded);
  }

  private checkForeignKey(
    t: TableConstraints,
    fk: TableConstraints['foreignKeys'][number],
    row: NewRow,
  ): void {
    const parents = this.keySets.get(fk.parentTable + '|' + fk.parentColumns.join(','));
    if (parents === undefined) return;
    const collations = fk.parentColumns.map((c) =>
      collationOf(this.constraints, fk.parentTable, c),
    );
    if (!parents.has(foldKey(row, fk.columns, collations))) {
      this.report({
        table: t.table,
        column: fk.columns.join('+'),
        key: displayKey(row, t.primary.columns),
        reason: 'orphan',
      });
    }
  }

  /** 表定義にない整合: 配合表の行 → ビン、伝票の契約・配合が予定と同じこと。 */
  private checkExtra(part: Part): void {
    const { table, row } = part;
    const t = this.constraints.find((c) => c.table === table);
    if (t === undefined) return;
    if (table === 'mix_bin_lines') this.requireBin(row, t);
    if (table === 'plans') {
      const pk = foldKey(
        row,
        ['ship_date', 'ship_no', 'branch_no'],
        ['BINARY', 'BINARY', 'BINARY'],
      );
      this.planCopies.set(pk, this.copyOf(row));
    }
    if (table === 'slips') {
      const pk = foldKey(
        row,
        ['ship_date', 'ship_no', 'branch_no'],
        ['BINARY', 'BINARY', 'BINARY'],
      );
      const planCopy = this.planCopies.get(pk);
      if (planCopy !== undefined && planCopy !== this.copyOf(row)) {
        this.report({
          table,
          column: 'contract_code+mix_number',
          key: displayKey(row, t.primary.columns),
          reason: 'orphan',
        });
      }
    }
  }

  private copyOf(row: NewRow): string {
    return (
      foldNocase(String(row['contract_code'])) + SEPARATOR + foldNocase(String(row['mix_number']))
    );
  }

  private requireBin(row: NewRow, t: TableConstraints): void {
    const bins = this.keySets.get('bins|bin_number');
    if (bins === undefined) return;
    if (!bins.has(String(row['bin_number']))) {
      this.report({
        table: t.table,
        column: 'bin_number',
        key: displayKey(row, t.primary.columns),
        reason: 'orphan',
      });
    }
  }
}
