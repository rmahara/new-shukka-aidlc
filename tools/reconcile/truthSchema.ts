import { z } from 'zod';

// 正解データ（利用者が旧アプリの画面・紙面から控えた JSON。分岐 A）の形。値は、旧アプリの表記の文字のまま。
// `source` は、旧アプリ由来の 3 つだけを許す。新システムの出力から作ったもの（自己一致）は受け付けない（NFR7.56）。

export const TRUTH_SOURCES = ['legacy-pdf', 'legacy-screen', 'legacy-manual'] as const;

const text = z.string().max(200);

const slipKey = z.strictObject({
  shipDate: z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/),
  shipNo: z.number().int().min(1).max(999),
  branchNo: z.number().int().min(1).max(99),
  slipNo: z.number().int().min(1).max(999),
});

/** 納入書: 項目名 → 控えた文字。項目名は、DeliveryNote の項目名（`mixTable.<列名>`・`remarks.1` も使える）。 */
const deliveryNote = z.strictObject({
  key: slipKey,
  /** true なら、控えが全項目（帳票にあって控えにない、値のある項目は、差になる）。 */
  complete: z.boolean().optional(),
  items: z.record(z.string().max(64), text),
});

const unitRow = z.strictObject({
  kind: z.string().max(40),
  batchNo: z.number().int().nullable(),
  cells: z.array(text).max(30),
});

const page = z.strictObject({
  rowFrom: z.number().int(),
  rowTo: z.number().int(),
  showFormula: z.boolean(),
});

const sumCheck = z.strictObject({ rowKind: z.string().max(40), totalKind: z.string().max(40) });

const unitSlip = z.strictObject({
  key: slipKey,
  /** 伝票のビンの小数桁（列の順）。控えが、小数桁 0〜4 のどれを含むかの表示に使う。 */
  decimalPlaces: z.array(z.number().int().min(0).max(4)).max(13).optional(),
  /** true なら、控えの行が全部（帳票にあって控えにない行は、差になる）。 */
  complete: z.boolean().optional(),
  rows: z.array(unitRow).max(200),
  /** 控えた明細の合計が、控えた合計の行と合うか、道具が検算する行の組。 */
  sumChecks: z.array(sumCheck).max(10).optional(),
  /** ページ情報（任意）。ページごとの先頭の行・最後の行・計算式の有無。 */
  pages: z.array(page).max(1000).optional(),
});

export const truthSchema = z.strictObject({
  version: z.literal(1),
  source: z.enum(TRUTH_SOURCES),
  declared: z.strictObject({
    deliveryNotes: z.number().int().min(0),
    unitWeighingSlips: z.number().int().min(0),
    unitWeighingRows: z.number().int().min(0),
  }),
  deliveryNotes: z.array(deliveryNote).max(1000),
  unitWeighing: z.array(unitSlip).max(1000),
});

export type Truth = z.infer<typeof truthSchema>;
export type TruthSlipKey = z.infer<typeof slipKey>;
export type TruthDeliveryNote = z.infer<typeof deliveryNote>;
export type TruthUnitSlip = z.infer<typeof unitSlip>;
export type TruthUnitRow = z.infer<typeof unitRow>;

/** 伝票のキーを、1 つの文字にする（突き合わせの索引）。 */
export function slipKeyId(key: TruthSlipKey): string {
  return [key.shipDate, String(key.shipNo), String(key.branchNo), String(key.slipNo)].join('/');
}
