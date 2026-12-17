import { z } from 'zod';
import { resultOf } from '../http/schemas.ts';
import { MAX_BIN_NUMBER } from './types.ts';

// 本文のスキーマ（安全の設計 §2）。形の粗い検査（型・必須でない項目の許容・長さの大きな上限・行数）だけにとどめる。
// 旧システムの文・ビン番号つきの欄名が要る検査は、サービスの業務の検査（validateMasterInput）で行う。
// 知らない項目は、取り除く（strip）。

const text = z.string().max(1000);
const decimalText = z.string().max(100).nullable().optional();
const integer = z.number().nullable().optional();

const lineBody = z.object({
  binNumber: z.number(),
  ratio: decimalText,
  unitQuantity: decimalText,
  tableUnitQuantity: decimalText,
});

/** ビン別の値の行は、13 件以内（ビン番号の上限。NFR8.26）。 */
const linesBody = z.array(lineBody).max(MAX_BIN_NUMBER).optional();

export const contractBody = z.object({
  contractCode: text.optional(),
  contractorName: text.optional(),
  siteName: text.optional(),
  siteAddress: text.optional(),
  phone: text.optional(),
  remarks: text.optional(),
});

export const mixBody = z.object({
  mixNumber: text.optional(),
  mixName: text.optional(),
  designStrength: integer,
  slump: integer,
  maxAggregateSize: integer,
  cementType: text.optional(),
  volumeSurcharge: z.string().max(100).optional(),
  fineAggregateRatio: decimalText,
  remarks: text.optional(),
  lines: linesBody,
});

export const reflectBody = z.object({
  mixNumber: text.optional(),
  lines: linesBody,
});

export const binBody = z.object({
  binNumber: z.number().optional(),
  category: z.number().optional(),
  materialName: text.optional(),
  binSymbol: text.optional(),
  decimalPlaces: z.number().optional(),
  isInUse: z.boolean().optional(),
});

export const companyBody = z.object({
  companyName: text.optional(),
  factoryName: text.optional(),
});

const threshold = z.string().max(100).optional();

export const criteriaBody = z.object({
  cementThreshold: threshold,
  admixtureThreshold: threshold,
  waterThreshold: threshold,
  fineAggregateThreshold: threshold,
  coarseAggregateThreshold: threshold,
  chemicalThreshold: threshold,
  differenceDigits: z.number().optional(),
});

// --- 応答の value の形（C0 の Result の value） ---

export const contractValue = z.object({
  contractCode: z.string(),
  contractorName: z.string(),
  siteName: z.string(),
  siteAddress: z.string(),
  phone: z.string(),
  remarks: z.string(),
});

const mixValue = z.object({
  mixNumber: z.string(),
  mixName: z.string(),
  designStrength: z.number().nullable(),
  slump: z.number().nullable(),
  maxAggregateSize: z.number().nullable(),
  cementType: z.string(),
  volumeSurcharge: z.string(),
  fineAggregateRatio: z.string().nullable(),
  remarks: z.string(),
});

const mixLineValue = z.object({
  mixNumber: z.string(),
  binNumber: z.number(),
  ratio: z.string().nullable(),
  unitQuantity: z.string().nullable(),
  tableUnitQuantity: z.string().nullable(),
});

export const mixWithLinesValue = z.object({ mix: mixValue, lines: z.array(mixLineValue) });

export const binValue = z.object({
  binNumber: z.number(),
  category: z.number(),
  materialName: z.string(),
  binSymbol: z.string(),
  decimalPlaces: z.number(),
  isInUse: z.boolean(),
});

export const companyValue = z.object({ companyName: z.string(), factoryName: z.string() });

export const criteriaValue = z.object({
  cementThreshold: z.string(),
  admixtureThreshold: z.string(),
  waterThreshold: z.string(),
  fineAggregateThreshold: z.string(),
  coarseAggregateThreshold: z.string(),
  chemicalThreshold: z.string(),
  differenceDigits: z.number(),
});

export const usageValue = z.object({
  total: z.number(),
  byUsedBy: z.array(z.object({ usedBy: z.string(), count: z.number() })),
});

export const reflectValue = z.object({
  tableUnitQuantities: z.array(
    z.object({ binNumber: z.number(), tableUnitQuantity: z.string().nullable() }),
  ),
});

export const nullResult = resultOf(z.null());
