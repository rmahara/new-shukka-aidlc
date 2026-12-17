import type { ReportRowKind } from '../../shared/report.ts';

// ブロック（BR64.1）: 同じ種類の連続した行 ＝ 1 ブロック（バッチごとの行）、差・合否判定基準・合否判定の 3 行 ＝ 1 ブロック、
// ほかの行は 1 行ずつ。旧システムの BlockKey と同じ。

function blockKey(kind: ReportRowKind): ReportRowKind {
  return kind === 'criterion' || kind === 'verdict' ? 'difference' : kind;
}

/** 行の種類の並びから、ブロックの行数の並びを作る。 */
export function blocksOf(kinds: readonly ReportRowKind[]): number[] {
  const blocks: number[] = [];
  let previous: ReportRowKind | null = null;
  for (const kind of kinds) {
    const key = blockKey(kind);
    if (previous !== null && key === previous) {
      blocks[blocks.length - 1] = (blocks[blocks.length - 1] ?? 0) + 1;
    } else {
      blocks.push(1);
    }
    previous = key;
  }
  return blocks;
}
