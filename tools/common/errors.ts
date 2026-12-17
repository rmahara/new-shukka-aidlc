import { EXIT } from './exitCodes.ts';
import type { ExitCode } from './exitCodes.ts';

// 失敗は、固定の文・理由の種類・表と列の名前・行のキーだけで表す。値と、例外の message・cause は持たない（NFR8.72）。

export type ReasonKind =
  | 'shape'
  | 'range'
  | 'null'
  | 'type'
  | 'duplicate'
  | 'unique'
  | 'orphan'
  | 'mismatch'
  | 'usage'
  | 'path'
  | 'io';

export interface Problem {
  readonly table: string;
  readonly column?: string;
  /** 行のキー（主キーの列の値をつないだもの）。キーが分からないときは省く。 */
  readonly key?: string;
  readonly reason: ReasonKind;
}

/** 失敗の種類ごとの、固定の文。値を含まない。 */
export const FIXED_MESSAGES = {
  usage: '使い方または置き場所が正しくありません。何も書いていません。',
  data: 'データの検査に失敗しました。取り込み先は変えていません。',
  unexpected: '想定外の失敗です。詳細は出しません（値を含みうるため）。',
} as const;

export class ToolError extends Error {
  readonly exitCode: ExitCode;
  readonly problems: readonly Problem[];
  /** 表示しきれなかった問題の件数。 */
  readonly omitted: number;

  constructor(exitCode: ExitCode, problems: readonly Problem[] = [], omitted = 0) {
    // message は固定の文だけ。cause は渡さない。
    super(exitCode === EXIT.usage ? FIXED_MESSAGES.usage : messageFor(exitCode));
    this.name = 'ToolError';
    this.exitCode = exitCode;
    this.problems = problems;
    this.omitted = omitted;
  }
}

function messageFor(exitCode: ExitCode): string {
  if (exitCode === EXIT.data) return FIXED_MESSAGES.data;
  return FIXED_MESSAGES.unexpected;
}

export function usageError(table: string, reason: 'usage' | 'path' = 'usage'): ToolError {
  return new ToolError(EXIT.usage, [{ table, reason }]);
}

export function dataError(problems: readonly Problem[], omitted = 0): ToolError {
  return new ToolError(EXIT.data, problems, omitted);
}

export function unexpectedError(): ToolError {
  return new ToolError(EXIT.unexpected);
}

/** 捕まえた例外を終了コードにする。ToolError 以外は想定外（4）。message は見ない。 */
export function exitCodeOf(error: unknown): ExitCode {
  return error instanceof ToolError ? error.exitCode : EXIT.unexpected;
}

/** 例外の `code`（SQLite・Node の code）だけを読む。message は読まない。 */
export function codeOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' ? code : undefined;
}
