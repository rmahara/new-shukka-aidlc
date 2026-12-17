import type Database from 'better-sqlite3';
import type { Db } from '../../src/server/db/database.ts';
import { TARGET_COLUMNS } from './mapping.ts';
import type { Part } from './mapping.ts';
import { toToolError } from './sqliteError.ts';
import { displayKey } from './validate.ts';

// 取り込み先へ書くのは、このファイルだけ。準備した INSERT を表ごとに 1 度だけ作って使い回す。
// 呼び出し側が、1 つの書き込みの取引（runWriteTransaction）の中で呼ぶ。`foreign_keys = ON` のまま。

const KEY_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  bins: ['bin_number'],
  contracts: ['contract_code'],
  mixes: ['mix_number'],
  mix_bin_lines: ['mix_number', 'bin_number'],
  company_settings: ['setting_key'],
  report_criteria: ['setting_key'],
  plans: ['ship_date', 'ship_no', 'branch_no'],
  instruction_values: ['ship_date', 'ship_no', 'branch_no', 'bin_number'],
  slips: ['ship_date', 'ship_no', 'branch_no', 'slip_no'],
  batches: ['ship_date', 'ship_no', 'branch_no', 'slip_no', 'batch_no'],
  batch_lines: ['ship_date', 'ship_no', 'branch_no', 'slip_no', 'batch_no', 'bin_number'],
};

export class Writer {
  private readonly db: Db;
  private readonly statements = new Map<string, Database.Statement>();
  private readonly seenBatches = new Set<string>();
  private readonly counts: Record<string, number> = {};

  constructor(db: Db) {
    this.db = db;
  }

  /** 1 行を書く。同じバッチの行は、バッチを 1 度だけ書く。失敗は ToolError（値も例外の文も持たない）。 */
  write(part: Part): void {
    const columns = TARGET_COLUMNS[part.table];
    const keyColumns = KEY_COLUMNS[part.table] ?? [];
    if (columns === undefined) return;
    const key = displayKey(part.row, keyColumns);
    if (part.table === 'batches' && !this.firstBatch(key)) return;
    try {
      this.statementFor(part.table, columns).run(columns.map((c) => part.row[c] ?? null));
      this.counts[part.table] = (this.counts[part.table] ?? 0) + 1;
    } catch (error: unknown) {
      throw toToolError(error, { table: part.table, key });
    }
  }

  writtenCounts(): Readonly<Record<string, number>> {
    return this.counts;
  }

  private firstBatch(key: string): boolean {
    if (this.seenBatches.has(key)) return false;
    this.seenBatches.add(key);
    return true;
  }

  private statementFor(table: string, columns: readonly string[]): Database.Statement {
    const cached = this.statements.get(table);
    if (cached !== undefined) return cached;
    const sql =
      'INSERT INTO ' +
      table +
      ' (' +
      columns.join(', ') +
      ') VALUES (' +
      columns.map(() => '?').join(', ') +
      ')';
    const statement = this.db.prepare(sql);
    this.statements.set(table, statement);
    return statement;
  }
}
