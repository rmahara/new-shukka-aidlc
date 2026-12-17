import { DEFAULT_LAYOUT, LEGACY_TOLERANCE, formulaAvailable, tableArea } from './layout.ts';
import type { PageLayout } from './layout.ts';

// ページ分け（BR64.1・NFR7.48）。純粋な関数。行の高さは行数から決め、ブロック単位で次のページに送る。
// 既定の `exact-integer` は整数だけで比べる。`legacy-float32` は、旧システムの float の計算の再現（比べ方だけが違う）。

export interface PlannedPage {
  readonly rowFrom: number;
  readonly rowTo: number;
  readonly showFormula: boolean;
}

export interface Pagination {
  /** 行の高さの倍率（レイアウトの数値。画面の縮小のために返すだけで、比べには使わない）。 */
  readonly rowScale: number;
  readonly pages: readonly PlannedPage[];
}

/** 比べ方ごとの置き方の結果: 表のページごとの行数と、計算式が最後の表のページに入るか。 */
interface Placement {
  readonly rowScale: number;
  readonly pageRows: readonly number[];
  readonly formulaFits: boolean;
}

function total(blocks: readonly number[]): number {
  return blocks.reduce((sum, b) => sum + b, 0);
}

/** 行の高さを分数（num/den）で決める。行が多いほど縮め、下限まで。 */
function rowHeightFraction(n: number, layout: PageLayout): { num: number; den: number } {
  const area = tableArea(layout);
  if (n * layout.rowHeight <= area) return { num: layout.rowHeight, den: 1 };
  if (n * layout.minRowHeight <= area) return { num: area, den: n };
  return { num: layout.minRowHeight, den: 1 };
}

/** ブロックを上から順に置く。capacity は 1 ページに置ける行数。 */
function placeBlocks(blocks: readonly number[], capacity: number): number[] {
  const pageRows: number[] = [];
  let used = 0;
  const closePage = (): void => {
    pageRows.push(used);
    used = 0;
  };
  for (const block of blocks) {
    if (block <= capacity) {
      if (used > 0 && used + block > capacity) closePage();
      used += block;
      continue;
    }
    // 1 ページに入らないほど大きいブロック: まず次のページの先頭から置き、入らない分は続ける。
    if (used > 0) closePage();
    let remaining = block;
    while (remaining > 0) {
      const take = Math.min(remaining, capacity - used);
      used += take;
      remaining -= take;
      if (remaining > 0) closePage();
    }
  }
  if (used > 0 || pageRows.length === 0) closePage();
  return pageRows;
}

function placeExact(blocks: readonly number[], layout: PageLayout): Placement {
  const n = total(blocks);
  const { num, den } = rowHeightFraction(n, layout);
  const capacity = Math.max(1, Math.floor((tableArea(layout) * den) / num));
  const formulaRows = Math.floor((formulaAvailable(layout) * den) / num);
  const pageRows = placeBlocks(blocks, capacity);
  return {
    rowScale: num / den / layout.rowHeight,
    pageRows,
    formulaFits: (pageRows[pageRows.length - 1] ?? 0) <= formulaRows,
  };
}

/** 旧システムの float（32 ビット）の計算の再現。Math.fround で 1 手ずつ丸める。許容 0.01（1/100 インチ）。 */
function placeLegacy(blocks: readonly number[], layout: PageLayout): Placement {
  const f = Math.fround;
  const top = f(layout.tableTop / 10);
  const bottom = f(layout.tableBottom / 10);
  const rowHeight = f(layout.rowHeight / 10);
  const n = total(blocks);
  const free = f(bottom - top);
  const needed = f(n * rowHeight);
  const scale =
    needed <= free ? 1 : Math.max(f(layout.minRowHeight / layout.rowHeight), f(free / needed));
  const height = f(rowHeight * scale);
  const limit = f(bottom + f(LEGACY_TOLERANCE));
  const pageRows: number[] = [];
  let y = top;
  let used = 0;
  const closePage = (): void => {
    pageRows.push(used);
    used = 0;
    y = top;
  };
  for (const block of blocks) {
    if (used > 0 && f(y + f(block * height)) > limit) closePage();
    for (let j = 0; j < block; j++) {
      if (used > 0 && f(y + height) > limit) closePage();
      used++;
      y = f(y + height);
    }
  }
  if (used > 0 || pageRows.length === 0) pageRows.push(used);
  const formulaTop = f(y + f(layout.formulaGap / 10));
  const formulaFits = f(formulaTop + f(layout.formulaHeight / 10)) <= limit;
  return { rowScale: scale, pageRows, formulaFits };
}

/**
 * 1 伝票のページ分け。blocks はブロックの行数の並び（blocksOf）。ページ番号（pageNo・pageInSlip）は、呼び出し側が振る。
 * 計算式が最後の表のページに入らなければ、行を置かないページ（rowFrom = rowTo + 1）に置く。
 */
export function paginateSlip(
  blocks: readonly number[],
  layout: PageLayout = DEFAULT_LAYOUT,
): Pagination {
  const placement =
    layout.fit === 'legacy-float32' ? placeLegacy(blocks, layout) : placeExact(blocks, layout);
  const pages: PlannedPage[] = [];
  let from = 0;
  for (const rows of placement.pageRows) {
    pages.push({ rowFrom: from, rowTo: from + rows - 1, showFormula: false });
    from += rows;
  }
  const last = pages.length - 1;
  if (placement.formulaFits) {
    const lastPage = pages[last];
    if (lastPage !== undefined) pages[last] = { ...lastPage, showFormula: true };
  } else {
    pages.push({ rowFrom: from, rowTo: from - 1, showFormula: true });
  }
  return { rowScale: placement.rowScale, pages };
}
