import Database from 'better-sqlite3';
import { dataError } from '../common/errors.ts';
import type { Problem } from '../common/errors.ts';
import { LEGACY_TABLES } from './legacySchema.ts';
import type { LegacyRow } from './rowMapper.ts';

// 旧 DB のコピーを、読み取り専用で読む。表は固定の SELECT で、1 回ずつ `.iterate()` する（行ごとの問い合わせをしない）。

export class LegacyReader {
  private readonly db: Database.Database;
  private readonly onRead: ((table: string) => void) | undefined;
  private reads = 0;

  private constructor(db: Database.Database, onRead: ((table: string) => void) | undefined) {
    this.db = db;
    this.onRead = onRead;
  }

  static open(copyPath: string, onRead?: (table: string) => void): LegacyReader {
    try {
      const db = new Database(copyPath, { readonly: true, fileMustExist: true });
      return new LegacyReader(db, onRead);
    } catch {
      // 例外の文は読まない。開けない・SQLite のファイルでない。
      throw dataError([{ table: 'legacy', reason: 'shape' }]);
    }
  }

  /** 表と列がそろっているか。足りないものを返す（なければ空）。 */
  missingStructure(): Problem[] {
    try {
      return this.collectMissing();
    } catch {
      // SQLite のファイルでない・壊れている。例外の文は読まない。
      throw dataError([{ table: 'legacy', reason: 'shape' }]);
    }
  }

  private collectMissing(): Problem[] {
    const problems: Problem[] = [];
    for (const table of LEGACY_TABLES) {
      const exists = this.db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(table.name);
      if (exists === undefined) {
        problems.push({ table: table.name, reason: 'shape' });
        continue;
      }
      const rows = this.db.prepare('SELECT name FROM pragma_table_info(?)').all(table.name) as {
        name: string;
      }[];
      const have = new Set(rows.map((r) => r.name));
      for (const column of table.columns) {
        if (!have.has(column)) problems.push({ table: table.name, column, reason: 'shape' });
      }
    }
    return problems;
  }

  /** 表を 1 回の SELECT で読む。 */
  iterate(table: string): IterableIterator<LegacyRow> {
    const def = LEGACY_TABLES.find((t) => t.name === table);
    if (def === undefined) throw dataError([{ table, reason: 'shape' }]);
    this.reads += 1;
    this.onRead?.(table);
    const sql = 'SELECT ' + def.columns.join(', ') + ' FROM ' + def.name;
    return this.db.prepare(sql).iterate() as IterableIterator<LegacyRow>;
  }

  get readCount(): number {
    return this.reads;
  }

  close(): void {
    this.db.close();
  }
}
