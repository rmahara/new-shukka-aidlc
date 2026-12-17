// A4 縦の紙面の長さ（BR64.1）。旧システムの 1/100 インチを 1/10 に取り直し（1/1000 インチ）、すべて整数にする。
// ページ分けの比べは、この整数だけで行う（2 進の浮動小数点を使わない。reliability-design §5）。

/** ページ分けの比べ方。`legacy-float32` は旧システム（Report/TanniryoLayout.cs）の float の再現。 */
export type LayoutFit = 'exact-integer' | 'legacy-float32';

export interface PageLayout {
  readonly fit: LayoutFit;
  /** 表の領域の上端（紙の上から。列見出しの下）。 */
  readonly tableTop: number;
  /** 表の領域の下端。 */
  readonly tableBottom: number;
  /** 行の標準の高さ。 */
  readonly rowHeight: number;
  /** 縮めたときの行の高さの下限（標準の 0.8 倍）。 */
  readonly minRowHeight: number;
  /** 計算式の説明の高さ（見出し 14 ＋ 11 行 × 11）。 */
  readonly formulaHeight: number;
  /** 表と計算式の間。 */
  readonly formulaGap: number;
  /** 計算式を次のページに置くときの上端（列見出しの上端）。 */
  readonly formulaPageTop: number;
}

export const DEFAULT_LAYOUT: PageLayout = {
  fit: 'exact-integer',
  tableTop: 1710,
  tableBottom: 11340,
  rowHeight: 135,
  minRowHeight: 108,
  formulaHeight: 1350,
  formulaGap: 80,
  formulaPageTop: 1410,
};

/** 旧システムの比べの許容（旧の単位 1/100 インチで 0.01）。legacy-float32 は、旧の単位に戻して比べる。 */
export const LEGACY_TOLERANCE = 0.01;

export function tableArea(layout: PageLayout): number {
  return layout.tableBottom - layout.tableTop;
}

/** 計算式を、最後の表のページに置ける、表の使用の高さの上限。 */
export function formulaAvailable(layout: PageLayout): number {
  return tableArea(layout) - layout.formulaGap - layout.formulaHeight;
}
