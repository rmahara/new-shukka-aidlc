import type { Db } from '../../src/server/db/database.ts';
import type { ImportTableSummary } from '../common/summary.ts';
import { SAMPLE_COUNTS } from './legacySchema.ts';

// 旧の件数と、新の件数の対応（NFR2.18）。

interface Pair {
  readonly legacy: string;
  readonly target: string;
  /** 新の表（複数）の件数から、入った項目の数を出す。 */
  readonly written: (n: Readonly<Record<string, number>>) => number;
  /** 旧の件数から、入るはずの数を出す。 */
  readonly expected: (
    read: Readonly<Record<string, number>>,
    toWrite: Readonly<Record<string, number>>,
  ) => number;
}

function direct(legacy: string, target: string, viaToWrite = false): Pair {
  return {
    legacy,
    target,
    written: (n) => n[target] ?? 0,
    expected: (read, toWrite) => (viaToWrite ? (toWrite[target] ?? 0) : (read[legacy] ?? 0)),
  };
}

const PAIRS: readonly Pair[] = [
  direct('M_BIN', 'bins'),
  direct('M_KEIYAKU', 'contracts'),
  direct('M_HAIGO', 'mixes'),
  direct('M_HAIGO_TANNI', 'mix_bin_lines'),
  {
    // 設定は、読んだキーの数と、入った項目の数（会社・工場の 2 つ + 基準 6 + 差の桁 1）が一致する。
    legacy: 'M_SETTEI',
    target: 'company_settings+report_criteria',
    written: (n) => (n['company_settings'] ?? 0) * 2 + (n['report_criteria'] ?? 0) * 7,
    expected: (read) => read['M_SETTEI'] ?? 0,
  },
  direct('T_YOTEI', 'plans'),
  direct('T_YOTEI_SHIJI', 'instruction_values'),
  direct('T_JISSEKI', 'slips'),
  // 動荷重の行 → batch_lines、（伝票・バッチ数）の組の数 → batches。
  direct('T_DOKAJU', 'batch_lines'),
  { ...direct('T_DOKAJU', 'batches', true), legacy: 'T_DOKAJU(組)' },
];

const TARGET_TABLES_COUNTED: readonly string[] = [
  'bins',
  'contracts',
  'mixes',
  'mix_bin_lines',
  'company_settings',
  'report_criteria',
  'plans',
  'instruction_values',
  'slips',
  'batches',
  'batch_lines',
];

export function countRows(db: Db, table: string): number {
  const row = db.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n: number };
  return row.n;
}

export function countTargetTables(db: Db): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of TARGET_TABLES_COUNTED) out[t] = countRows(db, t);
  return out;
}

export interface CountComparison {
  readonly summary: readonly ImportTableSummary[];
  /** 合わなかった対応の、旧の表の名前。 */
  readonly mismatched: readonly string[];
}

/** 旧の件数・書く予定の件数と、実際に入った件数を比べる。 */
export function compareCounts(
  read: Readonly<Record<string, number>>,
  toWrite: Readonly<Record<string, number>>,
  actual: Readonly<Record<string, number>>,
): CountComparison {
  const summary: ImportTableSummary[] = [];
  const mismatched: string[] = [];
  for (const p of PAIRS) {
    const written = p.written(actual);
    const expected = p.expected(read, toWrite);
    summary.push({
      legacy: p.legacy,
      read: p.legacy.startsWith('T_DOKAJU(') ? expected : (read[p.legacy] ?? 0),
      target: p.target,
      written,
    });
    if (written !== expected) mismatched.push(p.legacy);
  }
  return { summary, mismatched };
}

/** `--expect-sample-counts`: 旧の件数が、旧サンプルの件数と一致しない表の名前。 */
export function sampleCountMismatches(read: Readonly<Record<string, number>>): string[] {
  return Object.entries(SAMPLE_COUNTS)
    .filter(([table, n]) => (read[table] ?? 0) !== n)
    .map(([table]) => table);
}
