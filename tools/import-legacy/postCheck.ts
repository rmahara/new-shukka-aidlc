import type { Db } from '../../src/server/db/database.ts';
import { dataError } from '../common/errors.ts';
import type { Problem } from '../common/errors.ts';
import type { ImportTableSummary } from '../common/summary.ts';
import { compareCounts, countTargetTables, sampleCountMismatches } from './counts.ts';
import { MAX_PROBLEMS } from './validate.ts';

// 書いた後の検査（取引の中。コミットの前）。合わなければ ToolError を投げて、取引を取り消す（NFR2.18・NFR2.21）。

export interface PostCheckInput {
  readonly read: Readonly<Record<string, number>>;
  readonly toWrite: Readonly<Record<string, number>>;
  readonly expectSampleCounts: boolean;
}

function foreignKeyProblems(db: Db): Problem[] {
  const rows = db.pragma('foreign_key_check') as { table: string }[];
  return rows.map((r) => ({ table: r.table, reason: 'orphan' as const }));
}

function problemsOf(tables: readonly string[]): Problem[] {
  return tables.map((table) => ({ table, reason: 'mismatch' as const }));
}

function failWith(problems: readonly Problem[]): never {
  throw dataError(problems.slice(0, MAX_PROBLEMS), Math.max(0, problems.length - MAX_PROBLEMS));
}

/** ① foreign_key_check が 0 件 ② 件数が対応どおり ③ --expect-sample-counts なら旧サンプルの件数。 */
export function postCheck(db: Db, input: PostCheckInput): readonly ImportTableSummary[] {
  const fk = foreignKeyProblems(db);
  if (fk.length > 0) failWith(fk);
  const { summary, mismatched } = compareCounts(input.read, input.toWrite, countTargetTables(db));
  if (mismatched.length > 0) failWith(problemsOf(mismatched));
  if (input.expectSampleCounts) {
    const off = sampleCountMismatches(input.read);
    if (off.length > 0) failWith(problemsOf(off));
  }
  return summary;
}
