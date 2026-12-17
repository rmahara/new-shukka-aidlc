import { z } from 'zod';

// 本文のスキーマ（安全の設計 §2）。形の粗い検査（型・長さの大きな上限）だけにとどめる。
// 業務の検査（実在の日付・製造量の桁など）は validateSlipInput が、欄ごとの誤りをすべて集めて行う。
// 知らない項目は、取り除く（strip）。登録の本文に契約・配合があっても受けない（予定から写す。BR40.3）。
// 修正の本文には、予定・番号がない（送っても無視。BR42.1）。

const text = z.string().max(1000);
const decimalText = z.string().max(100);

export const slipCreateBody = z.object({
  shipDate: text.optional(),
  shipNo: z.number().optional(),
  branchNo: z.number().optional(),
  vehicleNumber: text.optional(),
  quantity: decimalText.optional(),
  departureTime: text.optional(),
});

export const slipUpdateBody = z.object({
  vehicleNumber: text.optional(),
  quantity: decimalText.optional(),
  departureTime: text.optional(),
});

// --- 応答の value の形（C0 の Result の value） ---

export const slipKeyValue = z.object({
  shipDate: z.string(),
  shipNo: z.number(),
  branchNo: z.number(),
  slipNo: z.number(),
});

export const slipCreatedValue = slipKeyValue.extend({ dailySlipCount: z.number() });

export const slipValue = slipKeyValue.extend({
  contractCode: z.string(),
  mixNumber: z.string(),
  dailySlipCount: z.number(),
  vehicleNumber: z.string(),
  quantity: z.string(),
  departureTime: z.string(),
});

export const slipRowValue = slipValue.extend({
  contractorName: z.string(),
  siteName: z.string(),
  mixName: z.string(),
});

export const slipListValue = z.object({
  shipDate: z.string(),
  slips: z.array(slipRowValue),
});

export const slipDatesValue = z.array(z.string());
