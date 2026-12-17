import { readFileSync, statSync } from 'node:fs';
import { codeOf, dataError, ToolError, usageError } from '../common/errors.ts';
import { normalizeTruth } from './notation.ts';
import { checkTruth } from './truthCheck.ts';
import { truthSchema } from './truthSchema.ts';
import type { Truth } from './truthSchema.ts';

/** 読み込める大きさの上限（64 MB）。 */
export const MAX_TRUTH_BYTES = 64 * 1024 * 1024;

function readText(path: string): string {
  try {
    if (statSync(path).size > MAX_TRUTH_BYTES) {
      throw dataError([{ table: 'truth', column: 'size', reason: 'range' }]);
    }
    return readFileSync(path, 'utf8');
  } catch (error: unknown) {
    if (error instanceof ToolError) throw error;
    // ファイルがない・読めないのは、置き場所の誤り（終了コード 2）。
    if (codeOf(error) === 'ENOENT' || codeOf(error) === 'EACCES') throw usageError('truth', 'path');
    throw dataError([{ table: 'truth', reason: 'shape' }]);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    // JSON の誤りの文は、値を含みうるので読まない。
    throw dataError([{ table: 'truth', reason: 'shape' }]);
  }
}

/**
 * 正解データを読む。大きさ → JSON → Zod（`source` が許す 3 つのどれかでなければ拒否）→ 表記の正規化 → 検算。
 * 失敗は、データの失敗（終了コード 3）。
 */
export function loadTruth(path: string): Truth {
  const json = parseJson(readText(path));
  const parsed = truthSchema.safeParse(json);
  if (!parsed.success) {
    // source が許す 3 つのどれでもない（ない・new-system など）なら、自己一致の拒否として、列の名前を示す。
    const bySource = parsed.error.issues.some((i) => i.path[0] === 'source');
    throw dataError([
      bySource
        ? { table: 'truth', column: 'source', reason: 'shape' }
        : { table: 'truth', reason: 'shape' },
    ]);
  }
  const truth = normalizeTruth(parsed.data);
  checkTruth(truth);
  return truth;
}
