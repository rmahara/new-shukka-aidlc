// 固定の文字（旧システムの文のまま。rules.md BR62.3・BR63.5、functional-spec.md）。

/** 計算式の説明（固定の 22 行。旧システム TanniryoCalc.KEISAN_SHIKI のまま）。 */
export const FORMULA_LINES: readonly string[] = [
  'c 配合計画値：配合情報の単位量',
  'd 出荷指示配合値：出荷予定の指示（ない材料は c）',
  'e 容積保証 ＝ d × 容積割増',
  'f 丸め ＝ e を計量値の桁に四捨五入',
  'g 表面水補正（%）：骨材の表面水率',
  'h 表面水補正値 ＝ f × g ÷ 100（水は骨材の h の計×−1）',
  'i 表面水補正 ＝ f ＋ h',
  'j 容量変更 ＝ i（空欄の材料は f）× 練量',
  'k 設定値 ＝ j を四捨五入',
  'm 設定値単位量 ＝ k ÷ 練量 ÷ 容積割増',
  '〔A〕＝ 動荷重の設定値の計 ÷ 製造量 ÷ 容積割増',
  'n 計量値：動荷重の計量値',
  'p 計量値計 ＝ n の計',
  '〔B〕＝ p ÷ 製造量 ÷ 容積割増',
  '差 ＝（B − A）÷ A × 100（骨材は区分の計）',
  'q 容量変更 ＝ n ÷ 練量',
  'r 表面水補正値 ＝ q ÷（1＋g÷100）− q（水は骨材の r の計×−1）',
  's 表面水補正 ＝ q ＋ r',
  't 丸め ＝ s（空欄の材料は q）を四捨五入',
  'u 容積保証 ＝ t ÷ 容積割増',
  'v 丸め ＝ u を四捨五入',
  'w 逆算した配合値 ＝ v を練量で重み付けした平均を四捨五入',
];

/** 左の欄の見出し（半角カナ）。 */
export const LEFT_HEADINGS = { material: '材料', unit: '単位', batch: 'ﾊﾞｯﾁ' } as const;

export const VERDICT_PASSED = '合格';
export const VERDICT_FAILED = '不合格';

/** 区分名（1 セメント・2 混和材・3 水・4 細骨材・5 粗骨材・6 混和剤）。 */
export const CATEGORY_NAMES: Readonly<Record<number, string>> = {
  1: 'セメント',
  2: '混和材',
  3: '水',
  4: '細骨材',
  5: '粗骨材',
  6: '混和剤',
};

const CIRCLED = ['①', '②', '③'] as const;
/** 列が 1 つの区分（セメント・水）は丸数字を付けない。 */
const SINGLE_COLUMN_CATEGORIES: readonly number[] = [1, 3];

/** 列見出しの 1 段目。丸数字は、詰め順（slot）で付ける。 */
export function columnNameOf(category: number, slot: number): string {
  const name = CATEGORY_NAMES[category] ?? '';
  if (SINGLE_COLUMN_CATEGORIES.includes(category)) return name;
  return `${name}${CIRCLED[slot - 1] ?? ''}`;
}

/** 区分ごとの列の数（警告の文に使う）。セメント 1・混和材 2・水 1・細骨材 3・粗骨材 3・混和剤 3。 */
export const COLUMN_COUNTS: Readonly<Record<number, number>> = {
  1: 1,
  2: 2,
  3: 1,
  4: 3,
  5: 3,
  6: 3,
};
