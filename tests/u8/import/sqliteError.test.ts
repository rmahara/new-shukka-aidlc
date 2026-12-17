import { describe, expect, it } from 'vitest';
import { dataError } from '../../../tools/common/errors.ts';
import { EXIT } from '../../../tools/common/exitCodes.ts';
import { reasonOfCode, toToolError } from '../../../tools/import-legacy/sqliteError.ts';

function sqliteError(code: string): Error {
  return Object.assign(new Error('UNIQUE constraint failed: ZZ-MARKER-VALUE'), { code });
}

describe('sqliteError: 例外を、理由の種類とキーだけに変える', () => {
  it.each([
    ['SQLITE_CONSTRAINT_PRIMARYKEY', 'duplicate'],
    ['SQLITE_CONSTRAINT_UNIQUE', 'unique'],
    ['SQLITE_CONSTRAINT_FOREIGNKEY', 'orphan'],
    ['SQLITE_CONSTRAINT_CHECK', 'range'],
    ['SQLITE_CONSTRAINT_NOTNULL', 'null'],
  ])('%s は、データの失敗（3）・%s になる', (code, reason) => {
    expect(reasonOfCode(code)).toBe(reason);
    const error = toToolError(sqliteError(code), { table: 'plans', key: '2026-12-01/1/1' });
    expect(error.exitCode).toBe(EXIT.data);
    expect(error.problems).toEqual([{ table: 'plans', key: '2026-12-01/1/1', reason }]);
  });

  it('例外の message は、ToolError にも出力にも写らない', () => {
    const error = toToolError(sqliteError('SQLITE_CONSTRAINT_UNIQUE'), { table: 'plans' });
    expect(JSON.stringify(error.problems)).not.toContain('ZZ-MARKER');
    expect(error.message).not.toContain('ZZ-MARKER');
    expect(error.cause).toBeUndefined();
  });

  it('制約でない失敗（容量・I/O）は、想定外（4）になる', () => {
    expect(toToolError(sqliteError('SQLITE_FULL'), { table: 'plans' }).exitCode).toBe(
      EXIT.unexpected,
    );
    expect(toToolError(new Error('x'), { table: 'plans' }).exitCode).toBe(EXIT.unexpected);
  });

  it('すでに ToolError なら、そのまま返す', () => {
    const original = dataError([{ table: 'bins', reason: 'orphan' }]);
    expect(toToolError(original, { table: 'plans' })).toBe(original);
  });

  it('未知の code は、理由を決めない', () => {
    expect(reasonOfCode('SQLITE_BUSY')).toBeUndefined();
    expect(reasonOfCode(undefined)).toBeUndefined();
  });
});
