import { z } from 'zod';

// 本文のスキーマ（安全の設計 §2）。形の粗い検査（型）だけにとどめる。
// 行数の上限と数値の欄の長さの上限は、ここに書かない（書くと、BR の文・欄の名前で返せない）。業務の検査が先に行う。
// 業務の検査（実在の日付・桁・行の対など）は validateBatchInput・validateBatchLines が、欄ごとの誤りをすべて集めて行う。
// 知らない項目は、取り除く（strip）。修正の本文に伝票・バッチ数があっても無視する（BR52.5）。

const lineBody = z.object({
  binNumber: z.number().optional(),
  settingValue: z.string().optional(),
  measuredValue: z.string().optional(),
  surfaceWaterRate: z.string().optional(),
});

const editableBody = {
  dailyBatchCount: z.number().optional(),
  weighTime: z.string().optional(),
  batchVolume: z.string().optional(),
  lines: z.array(lineBody).optional(),
};

export const batchCreateBody = z.object({
  shipDate: z.string().optional(),
  shipNo: z.number().optional(),
  branchNo: z.number().optional(),
  slipNo: z.number().optional(),
  batchNo: z.number().optional(),
  ...editableBody,
});

export const batchUpdateBody = z.object(editableBody);

// --- 応答の value の形（C0 の Result の value） ---

const slipKeyValue = z.object({
  shipDate: z.string(),
  shipNo: z.number(),
  branchNo: z.number(),
  slipNo: z.number(),
});

export const batchKeyValue = slipKeyValue.extend({ batchNo: z.number() });

export const batchValue = batchKeyValue.extend({
  dailyBatchCount: z.number(),
  weighTime: z.string(),
  batchVolume: z.string(),
});

const batchLineValue = z.object({
  binNumber: z.number(),
  settingValue: z.string(),
  measuredValue: z.string(),
  surfaceWaterRate: z.string().nullable(),
});

const binValue = z.object({
  binNumber: z.number(),
  binSymbol: z.string(),
  materialName: z.string(),
  category: z.number(),
  decimalPlaces: z.number(),
});

const batchRowValue = batchValue.extend({
  vehicleNumber: z.string(),
  mixNumber: z.string(),
  siteName: z.string(),
});

const slipChoiceValue = slipKeyValue.extend({
  label: z.string(),
  mixNumber: z.string(),
  mixName: z.string(),
  quantity: z.string(),
  nextBatchNo: z.number().nullable(),
});

export const batchListValue = z.object({
  shipDate: z.string(),
  dates: z.array(z.string()),
  batches: z.array(batchRowValue),
  slips: z.array(slipChoiceValue),
  nextDailyBatchCount: z.number().nullable(),
  bins: z.array(binValue),
});

export const batchDetailValue = z.object({
  batch: batchValue,
  lines: z.array(batchLineValue),
  bins: z.array(binValue),
});
