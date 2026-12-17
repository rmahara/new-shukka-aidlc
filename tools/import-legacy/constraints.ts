import type { Db } from '../../src/server/db/database.ts';

// 取り込み先の実際の表から、主キー・UNIQUE・外部キーの一覧を作る（NFR2.17(c)）。
// 表定義（schema.ts）に制約が足されると、この一覧が自動で広がる。pragma だけを使い、値は読まない。

export interface KeyConstraint {
  readonly columns: readonly string[];
  /** 列ごとの照合（`BINARY`・`NOCASE`）。 */
  readonly collations: readonly string[];
}

export interface ForeignKeyConstraint {
  readonly columns: readonly string[];
  readonly parentTable: string;
  readonly parentColumns: readonly string[];
}

export interface TableConstraints {
  readonly table: string;
  readonly primary: KeyConstraint;
  readonly uniques: readonly KeyConstraint[];
  readonly foreignKeys: readonly ForeignKeyConstraint[];
}

interface TableInfoRow {
  name: string;
  pk: number;
}
interface IndexListRow {
  name: string;
  unique: number;
  origin: string;
}
interface IndexInfoRow {
  name: string | null;
  coll: string | null;
  key: number;
}
interface FkRow {
  id: number;
  seq: number;
  table: string;
  from: string;
  to: string | null;
}

function primaryColumns(db: Db, table: string): string[] {
  const rows = db.pragma('table_info(' + table + ')') as TableInfoRow[];
  return rows
    .filter((r) => r.pk > 0)
    .sort((a, b) => a.pk - b.pk)
    .map((r) => r.name);
}

function indexKey(db: Db, indexName: string): KeyConstraint {
  const rows = (db.pragma('index_xinfo(' + indexName + ')') as IndexInfoRow[]).filter(
    (r) => r.key === 1 && r.name !== null,
  );
  return {
    columns: rows.map((r) => r.name ?? ''),
    collations: rows.map((r) => (r.coll ?? 'BINARY').toUpperCase()),
  };
}

function sameColumns(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((c, i) => c === b[i]);
}

function foreignKeysOf(db: Db, table: string): ForeignKeyConstraint[] {
  const rows = db.pragma('foreign_key_list(' + table + ')') as FkRow[];
  const byId = new Map<number, FkRow[]>();
  for (const r of rows) byId.set(r.id, [...(byId.get(r.id) ?? []), r]);
  return [...byId.values()].map((group) => {
    const sorted = [...group].sort((a, b) => a.seq - b.seq);
    return {
      columns: sorted.map((r) => r.from),
      parentTable: sorted[0]?.table ?? '',
      parentColumns: sorted.map((r) => r.to ?? ''),
    };
  });
}

function loadTable(db: Db, table: string): TableConstraints {
  const pkColumns = primaryColumns(db, table);
  const indexes = db.pragma('index_list(' + table + ')') as IndexListRow[];
  const keys = indexes
    .filter((i) => i.unique === 1 && (i.origin === 'pk' || i.origin === 'u'))
    .map((i) => ({ origin: i.origin, key: indexKey(db, i.name) }));
  // 主キーに専用の索引がない（INTEGER PRIMARY KEY）ときは、BINARY の整数のキー。
  const primary = keys.find((k) => k.origin === 'pk')?.key ?? {
    columns: pkColumns,
    collations: pkColumns.map(() => 'BINARY'),
  };
  const uniques = keys
    .filter((k) => k.origin === 'u' && !sameColumns(k.key.columns, primary.columns))
    .map((k) => k.key);
  return { table, primary, uniques, foreignKeys: foreignKeysOf(db, table) };
}

export function loadConstraints(db: Db, tables: readonly string[]): TableConstraints[] {
  return tables.map((t) => loadTable(db, t));
}

/** 親の列の照合（外部キーの比べに使う）。一覧にない列は BINARY。 */
export function collationOf(
  all: readonly TableConstraints[],
  table: string,
  column: string,
): string {
  const t = all.find((c) => c.table === table);
  if (t === undefined) return 'BINARY';
  for (const key of [t.primary, ...t.uniques]) {
    const i = key.columns.indexOf(column);
    if (i >= 0) return key.collations[i] ?? 'BINARY';
  }
  return 'BINARY';
}
