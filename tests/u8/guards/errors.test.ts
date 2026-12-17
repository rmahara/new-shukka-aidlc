import { describe, expect, it } from 'vitest';
import {
  codeOf,
  dataError,
  exitCodeOf,
  ToolError,
  unexpectedError,
  usageError,
} from '../../../tools/common/errors.ts';
import { EXIT } from '../../../tools/common/exitCodes.ts';

describe('ToolError と終了コード', () => {
  it('値と cause を持たない（固定の文だけ）', () => {
    const error = dataError([{ table: 'plans', reason: 'orphan', key: '2026-12-01/1/1' }]);
    expect(error.cause).toBeUndefined();
    expect(Object.keys(error).sort()).toEqual(['exitCode', 'name', 'omitted', 'problems']);
    expect(error.message).toBe('データの検査に失敗しました。取り込み先は変えていません。');
  });

  it('終了コードの対応: 使い方 2・データ 3・想定外 4', () => {
    expect(usageError('x').exitCode).toBe(EXIT.usage);
    expect(dataError([]).exitCode).toBe(EXIT.data);
    expect(unexpectedError().exitCode).toBe(EXIT.unexpected);
  });

  it('ToolError 以外の例外は、想定外（4）になる', () => {
    expect(exitCodeOf(new Error('secret-marker'))).toBe(EXIT.unexpected);
    expect(exitCodeOf(new ToolError(EXIT.data))).toBe(EXIT.data);
    expect(exitCodeOf('text')).toBe(EXIT.unexpected);
  });

  it('例外の code だけを読む（message は読まない）', () => {
    const e = Object.assign(new Error('secret-marker'), { code: 'SQLITE_CONSTRAINT_UNIQUE' });
    expect(codeOf(e)).toBe('SQLITE_CONSTRAINT_UNIQUE');
    expect(codeOf(new Error('secret-marker'))).toBeUndefined();
    expect(codeOf(null)).toBeUndefined();
  });
});
