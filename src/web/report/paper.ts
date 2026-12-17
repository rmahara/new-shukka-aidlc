// 紙面の大きさ・用紙の指定・拡大率（BR64.2）。画面は、紙面の形（縦横の比）を変えず、拡大・縮小する。

export type PaperKind = 'unitWeighing' | 'deliveryNote';

export interface Paper {
  readonly widthMm: number;
  readonly heightMm: number;
  /** 印刷の用紙の指定（固定の文字。利用者の入力を含めない）。 */
  readonly pageRule: string;
}

export const PAPERS: Readonly<Record<PaperKind, Paper>> = {
  unitWeighing: {
    widthMm: 209.5,
    heightMm: 296.5,
    pageRule: '@page { size: A4 portrait; margin: 0 }',
  },
  deliveryNote: {
    widthMm: 209.5,
    heightMm: 147.5,
    pageRule: '@page { size: A5 landscape; margin: 0 }',
  },
};

/** 拡大率。`fit` は、プレビューの枠の幅に紙面を合わせる（既定）。 */
export type Zoom = 'fit' | 50 | 75 | 100 | 150 | 200;

export const ZOOMS: readonly Zoom[] = ['fit', 50, 75, 100, 150, 200];

export function zoomLabel(zoom: Zoom): string {
  return zoom === 'fit' ? '全体表示' : `${zoom}%`;
}

/** 印刷の準備に時間がかかる目安のページ数（これを超えたら、注記を出す）。 */
export const MANY_PAGES = 300;
