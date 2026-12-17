import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DatabaseOpenError,
  openDatabase,
  runWriteTransaction,
} from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';

const opened: Db[] = [];
function memoryDb(): Db {
  const db = openDatabase(':memory:');
  opened.push(db);
  return db;
}

afterEach(() => {
  while (opened.length > 0) opened.pop()?.close();
});

describe('database / schema', () => {
  it('users テーブルを作り、決めた列だけを持つ', () => {
    const db = memoryDb();
    ensureSchema(db);
    const columns = db.prepare("SELECT name FROM pragma_table_info('users') ORDER BY cid").all();
    expect(columns).toEqual([{ name: 'user_name' }, { name: 'role' }, { name: 'password_hash' }]);
    // u3（マスタ）が 6 表を足したので、u1 の users とあわせて 7 表になる（u4 が plans・instruction_values、u5 が slips を足して 10 表、u6 が batches・batch_lines を足して 12 表）。
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .all();
    expect(tables).toEqual(
      [
        'batch_lines',
        'batches',
        'bins',
        'company_settings',
        'contracts',
        'instruction_values',
        'mix_bin_lines',
        'mixes',
        'plans',
        'report_criteria',
        'slips',
        'users',
      ].map((name) => ({ name })),
    );
  });

  it('2 回実行しても壊れず、既存の行を消さない', () => {
    const db = memoryDb();
    ensureSchema(db);
    db.prepare('INSERT INTO users VALUES (?, ?, ?)').run('admin', 'administrator', 'h');
    ensureSchema(db);
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
  });

  it('role は administrator と general だけ許す', () => {
    const db = memoryDb();
    ensureSchema(db);
    const insert = db.prepare('INSERT INTO users VALUES (?, ?, ?)');
    expect(() => insert.run('x', 'root', 'h')).toThrow(/CHECK/);
    expect(() => insert.run('x', 'general', 'h')).not.toThrow();
  });

  it('user_name は一意で、password_hash は必須', () => {
    const db = memoryDb();
    ensureSchema(db);
    const insert = db.prepare('INSERT INTO users VALUES (?, ?, ?)');
    insert.run('admin', 'administrator', 'h');
    expect(() => insert.run('admin', 'general', 'h2')).toThrow(/UNIQUE|PRIMARY/);
    expect(() => insert.run('other', 'general', null)).toThrow(/NOT NULL/);
  });

  it('ファイルのデータベースを作れる（親の場所がなくても作る）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'shukka-db-'));
    try {
      const db = openDatabase(join(dir, 'nested', 'test.db'));
      opened.push(db);
      ensureSchema(db);
      expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });
      db.close();
      opened.pop();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('開けないときは DatabaseOpenError で失敗する', () => {
    const dir = mkdtempSync(join(tmpdir(), 'shukka-db-'));
    try {
      // ディレクトリそのものはデータベースのファイルとして開けない。
      expect(() => openDatabase(dir)).toThrow(DatabaseOpenError);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('書き込みの取引は、例外のとき取り消す', () => {
    const db = memoryDb();
    ensureSchema(db);
    expect(() =>
      runWriteTransaction(db, () => {
        db.prepare('INSERT INTO users VALUES (?, ?, ?)').run('admin', 'administrator', 'h');
        throw new Error('boom');
      }),
    ).toThrow('boom');
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 0 });
    runWriteTransaction(db, () => {
      db.prepare('INSERT INTO users VALUES (?, ?, ?)').run('admin', 'administrator', 'h');
    });
    expect(db.prepare('SELECT COUNT(*) AS n FROM users').get()).toEqual({ n: 1 });
  });
});
