import { z } from 'zod';

// 本文のスキーマ（安全の設計 §2）。形の粗い検査（型・長さの大きな上限）だけにとどめる。
// 業務の検査（実在の日付・数量の桁など）は validatePlanInput が、欄ごとの誤りをすべて集めて行う。
// 知らない項目は、取り除く（strip）。修正の本文には、出荷日・契約・配合がない（送っても無視。BR33.1）。

const text = z.string().max(1000);
const decimalText = z.string().max(100);

export const planCreateBody = z.object({
  shipDate: text.optional(),
  contractCode: text.optional(),
  mixNumber: text.optional(),
  plannedQuantity: decimalText.optional(),
  startTime: text.optional(),
  remarks: text.optional(),
});

export const planUpdateBody = z.object({
  plannedQuantity: decimalText.optional(),
  startTime: text.optional(),
  remarks: text.optional(),
});

// --- 応答の value の形（C0 の Result の value） ---

export const planKeyValue = z.object({
  shipDate: z.string(),
  shipNo: z.number(),
  branchNo: z.number(),
});

export const planValue = planKeyValue.extend({
  contractCode: z.string(),
  mixNumber: z.string(),
  plannedQuantity: z.string(),
  startTime: z.string(),
  remarks: z.string(),
});

export const planRowValue = planValue.extend({
  contractorName: z.string(),
  siteName: z.string(),
  mixName: z.string(),
});

export const planListValue = z.object({
  shipDate: z.string().nullable(),
  plans: z.array(planRowValue),
});

export const planDatesValue = z.array(z.string());
