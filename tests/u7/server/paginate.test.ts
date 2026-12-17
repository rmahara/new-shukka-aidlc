import { kindsFor } from '../support/rowKinds.ts';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT } from '../../../src/server/report/layout.ts';
import type { PageLayout } from '../../../src/server/report/layout.ts';
import { blocksOf } from '../../../src/server/report/rowBlocks.ts';
import { paginateSlip } from '../../../src/server/report/paginate.ts';

const ones = (n: number): number[] => Array.from({ length: n }, () => 1);
const rowCounts = (blocks: number[], layout: PageLayout = DEFAULT_LAYOUT): number[] =>
  paginateSlip(blocks, layout).pages.map((p) => p.rowTo - p.rowFrom + 1);

describe('blocksOf（ブロックの作り）', () => {
  it('バッチごとの行は 1 ブロック、差・基準・合否は 1 ブロック、ほかは 1 行ずつ', () => {
    const blocks = blocksOf(kindsFor(2, true));
    expect(blocks).toEqual([1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 1, 2, 1, 1, 3, 2, 2, 2, 2, 2, 2, 1]);
  });

  it('基準の行がなければ、差と合否の 2 行が 1 ブロック', () => {
    expect(blocksOf(kindsFor(1, false))).toContain(2);
    expect(blocksOf(kindsFor(1, false)).reduce((a, b) => a + b, 0)).toBe(8 + 15);
  });

  it('行数は 8 ＋ 15 × バッチ数（＋ 基準の行 1）', () => {
    for (const b of [0, 1, 3, 4, 99]) {
      expect(kindsFor(b, true)).toHaveLength(8 + 15 * b + 1);
      expect(kindsFor(b, false)).toHaveLength(8 + 15 * b);
    }
  });
});

describe('paginateSlip（NFR7.48 の境界）', () => {
  it('n = 71 は 1 ページ（縮小なし）。計算式は入らず、行のないページに置く', () => {
    const result = paginateSlip(ones(71));
    expect(result.rowScale).toBe(1);
    expect(result.pages).toEqual([
      { rowFrom: 0, rowTo: 70, showFormula: false },
      { rowFrom: 71, rowTo: 70, showFormula: true },
    ]);
  });

  it('n = 60 は計算式が表の下にちょうど入る（used = Cf）。n = 61 は入らない（Cf + 1）', () => {
    expect(paginateSlip(ones(60)).pages).toEqual([{ rowFrom: 0, rowTo: 59, showFormula: true }]);
    expect(paginateSlip(ones(61)).pages).toHaveLength(2);
  });

  it('n = 72 は縮めて 1 ページにちょうど入る（浮動小数点の溢れの恐れの境界）', () => {
    const result = paginateSlip(ones(72));
    expect(rowCounts(ones(72))).toEqual([72, 0]);
    expect(result.rowScale).toBeCloseTo(9630 / (72 * 135), 10);
  });

  it('n = 89 は縮めて 1 ページ（倍率は 0.8 に近い）。n = 90 は 0.8 でも入らず 2 ページ', () => {
    expect(rowCounts(ones(89))).toEqual([89, 0]);
    expect(paginateSlip(ones(89)).rowScale).toBeCloseTo(9630 / (89 * 135), 10);
    const over = paginateSlip(ones(90));
    expect(over.rowScale).toBeCloseTo(0.8, 10);
    expect(rowCounts(ones(90))).toEqual([89, 1]);
    expect(over.pages[1]?.showFormula).toBe(true);
  });

  it('ブロックが残りにちょうど入るときは同じページ、1 行足りないときは次のページの先頭', () => {
    expect(rowCounts([50, 39, 5])).toEqual([89, 5]);
    expect(rowCounts([50, 40])).toEqual([50, 40]);
  });

  it('ページの先頭に置いても入らない大きいブロックは、前のページを閉じて、次のページから続ける', () => {
    expect(rowCounts([3, 95])).toEqual([3, 89, 6]);
    expect(rowCounts([200])).toEqual([89, 89, 22]);
    const pages = paginateSlip([3, 95]).pages;
    expect(pages.map((p) => [p.rowFrom, p.rowTo])).toEqual([
      [0, 2],
      [3, 91],
      [92, 97],
    ]);
  });

  it('小さい領域の高さに差し替えて、境界を厳密に作る', () => {
    const small: PageLayout = {
      ...DEFAULT_LAYOUT,
      tableTop: 0,
      tableBottom: 1350,
      formulaGap: 0,
      formulaHeight: 270,
    };
    // 領域 10 行・計算式 2 行 → 表の使用が 8 行までなら、計算式は表の下に入る。
    expect(paginateSlip(ones(8), small).pages).toEqual([
      { rowFrom: 0, rowTo: 7, showFormula: true },
    ]);
    expect(paginateSlip(ones(9), small).pages).toHaveLength(2);
    expect(rowCounts(ones(10), small)).toEqual([10, 0]);
    expect(rowCounts(ones(12), small)).toEqual([12, 0]); // 12 × 108 = 1296 ≤ 1350（縮めて入る）
    expect(rowCounts(ones(13), small)).toEqual([12, 1]); // 13 × 108 > 1350
  });

  it('バッチ 0・1・3・4 の伝票（基準の行あり）。バッチ 3 つまでは 1 ページ、4 つ以上は計算式が次のページ', () => {
    const pageCounts = [0, 1, 3, 4, 5].map(
      (b) => paginateSlip(blocksOf(kindsFor(b, true))).pages.length,
    );
    // 行数: 9・24・54・69・84 … 計算式の入る使用は 60 行まで（縮めない間）。
    expect(pageCounts).toEqual([1, 1, 1, 2, 2]);
  });

  it('printCriteria の ON と OFF で 1 行違う（行数 61 の境界を跨ぐ）', () => {
    // バッチ 4: ON は 69 行、OFF は 68 行。どちらも 60 行を超えるので計算式は次のページ。
    const on = paginateSlip(blocksOf(kindsFor(4, true)));
    const off = paginateSlip(blocksOf(kindsFor(4, false)));
    expect(on.pages.at(-1)?.rowFrom).toBe(69);
    expect(off.pages.at(-1)?.rowFrom).toBe(68);
    // バッチ 3: ON は 54 行 → 計算式が入る。
    expect(paginateSlip(blocksOf(kindsFor(3, true))).pages).toHaveLength(1);
  });

  it('同じ入力を 2 回渡すと、同じ結果', () => {
    const blocks = blocksOf(kindsFor(7, true));
    expect(paginateSlip(blocks)).toEqual(paginateSlip(blocks));
  });

  it('ブロックがないときも、1 ページ（行のない）を返す', () => {
    expect(paginateSlip([]).pages).toEqual([{ rowFrom: 0, rowTo: -1, showFormula: true }]);
  });
});

// --- layout.fit の 2 方式の一致の見張り（旧システムの float の手順を、テストの中で書いて求める） ---

/** 旧コード（TanniryoLayout.cs の Keisan・MakeGyoIchi・MakeShiki）の手順を、行ごとに Math.fround で再現する。 */
function legacyReference(blocks: readonly number[]): { rows: number[]; formulaPage: number } {
  const f = Math.fround;
  const kamiBottom = 1169;
  const naka = { top: 35, bottom: f(kamiBottom - 35) };
  const midashiBottom = f(naka.top + 36 + 4 * 16 + 6 + 30);
  const blockNo: number[] = [];
  blocks.forEach((size, index) => {
    for (let i = 0; i < size; i++) blockNo.push(index);
  });
  const aki = f(naka.bottom - midashiBottom);
  const hitsuyo = f(blockNo.length * f(13.5));
  const tate = hitsuyo <= aki ? 1 : Math.max(f(0.8), f(aki / hitsuyo));
  const takasa = f(f(13.5) * tate);
  const gosa = f(0.01);
  const rows: number[] = [];
  let y = midashiBottom;
  let count = 0;
  let i = 0;
  while (i < blockNo.length) {
    let size = 0;
    while (i + size < blockNo.length && blockNo[i + size] === blockNo[i]) size++;
    if (y > midashiBottom && f(y + f(size * takasa)) > f(naka.bottom + gosa)) {
      rows.push(count);
      count = 0;
      y = midashiBottom;
    }
    for (let j = 0; j < size; j++, i++) {
      if (y > midashiBottom && f(y + takasa) > f(naka.bottom + gosa)) {
        rows.push(count);
        count = 0;
        y = midashiBottom;
      }
      count++;
      y = f(y + takasa);
    }
  }
  if (blockNo.length > 0) rows.push(count);
  const hyoPageSu = Math.max(1, rows.length);
  const saigo = rows.length === 0 ? midashiBottom : y;
  const shikiTop = f(saigo + 8);
  const shikiTakasa = f(14 + 11 * 11);
  const formulaPage =
    f(shikiTop + shikiTakasa) <= f(naka.bottom + gosa) ? hyoPageSu - 1 : hyoPageSu;
  return { rows: rows.length === 0 ? [0] : rows, formulaPage };
}

describe('layout.fit の 2 方式の一致（NFR7.48）', () => {
  const legacy: PageLayout = { ...DEFAULT_LAYOUT, fit: 'legacy-float32' };

  function summarize(
    blocks: number[],
    layout: PageLayout,
  ): { rows: number[]; formulaPage: number } {
    const pages = paginateSlip(blocks, layout).pages;
    const formulaPage = pages.findIndex((p) => p.showFormula);
    const rows = pages.filter((p) => p.rowTo >= p.rowFrom).map((p) => p.rowTo - p.rowFrom + 1);
    return { rows: rows.length === 0 ? [0] : rows, formulaPage };
  }

  it('行数 1〜200 の 1 行ずつのブロックで、ページごとの行数・計算式のページが一致する', () => {
    const mismatches: number[] = [];
    for (let n = 1; n <= 200; n++) {
      const exact = summarize(ones(n), DEFAULT_LAYOUT);
      const float = summarize(ones(n), legacy);
      const reference = legacyReference(ones(n));
      if (JSON.stringify(exact) !== JSON.stringify(float)) mismatches.push(n);
      if (JSON.stringify(float) !== JSON.stringify(reference)) mismatches.push(-n);
    }
    expect(mismatches).toEqual([]);
  });

  it('バッチ 0〜100 の伝票の形（基準の行あり・なし）で一致する', () => {
    const mismatches: string[] = [];
    for (let batches = 0; batches <= 100; batches++) {
      for (const printCriteria of [true, false]) {
        const blocks = blocksOf(kindsFor(batches, printCriteria));
        const exact = summarize(blocks, DEFAULT_LAYOUT);
        const float = summarize(blocks, legacy);
        const reference = legacyReference(blocks);
        const label = `${batches}/${printCriteria}`;
        if (JSON.stringify(exact) !== JSON.stringify(float)) mismatches.push(label);
        if (JSON.stringify(float) !== JSON.stringify(reference)) mismatches.push(`ref ${label}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  it('倍率は 2 方式で近い値（レイアウトの数値。許容つきで比べる）', () => {
    for (const n of [10, 72, 80, 89, 90, 150]) {
      const exact = paginateSlip(ones(n)).rowScale;
      const float = paginateSlip(ones(n), legacy).rowScale;
      expect(Math.abs(exact - float)).toBeLessThan(1e-6);
    }
  });
});
