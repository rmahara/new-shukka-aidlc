import { codeOf, dataError, ToolError, unexpectedError } from '../common/errors.ts';
import type { ReasonKind } from '../common/errors.ts';

// 書き込み中の SQLite の例外を、理由の種類と表・キーだけに変える。例外の message は読まない・捨てる（値を含みうる）。

const REASON_BY_CODE: Readonly<Record<string, ReasonKind>> = {
  SQLITE_CONSTRAINT_PRIMARYKEY: 'duplicate',
  SQLITE_CONSTRAINT_UNIQUE: 'unique',
  SQLITE_CONSTRAINT_FOREIGNKEY: 'orphan',
  SQLITE_CONSTRAINT_CHECK: 'range',
  SQLITE_CONSTRAINT_NOTNULL: 'null',
};

export function reasonOfCode(code: string | undefined): ReasonKind | undefined {
  return code === undefined ? undefined : REASON_BY_CODE[code];
}

export interface WriteSite {
  readonly table: string;
  readonly key?: string;
}

/** 制約の違反はデータの失敗（3）。それ以外は想定外（4）。ToolError はそのまま。 */
export function toToolError(error: unknown, site: WriteSite): ToolError {
  if (error instanceof ToolError) return error;
  const reason = reasonOfCode(codeOf(error));
  if (reason === undefined) return unexpectedError();
  return dataError([
    site.key === undefined
      ? { table: site.table, reason }
      : { table: site.table, key: site.key, reason },
  ]);
}
