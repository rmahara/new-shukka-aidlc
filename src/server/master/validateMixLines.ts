import { decimalEquals, normalizeDecimalText } from '../db/decimalCodec.ts';
import { checkDecimal, isAtMost, isPositive, toValidated, trimmed } from './fieldChecks.ts';
import type { Issue, Validated } from './fieldChecks.ts';
import type { Bin, MixBinLine, MixLineInput } from './types.ts';

/** 画面が送る、ビン別の値 1 行（区分・小数桁・使用中かは受け取らない。BR13.2）。 */
export interface MixLineRaw {
  readonly binNumber: number;
  readonly ratio?: string | null | undefined;
  readonly unitQuantity?: string | null | undefined;
  readonly tableUnitQuantity?: string | null | undefined;
}

export const RATIO_FIELD = 'ratio';
export const UNIT_FIELD = 'unitQuantity';
export const TABLE_FIELD = 'tableUnitQuantity';

export const linesField = (binNumber: number, field: string): string =>
  `bins.${binNumber}.${field}`;

const MAX_TABLE_DIGITS = 40;

function ratioMessage(materialName: string): string {
  return `${materialName}の比率は 0 より大きく 100 以下の数値（小数1桁まで）を入力してください。空欄でもかまいません。`;
}

function checkRatio(issues: Issue[], bin: Bin, raw: string | null | undefined): string | null {
  const field = linesField(bin.binNumber, RATIO_FIELD);
  const message = ratioMessage(bin.materialName);
  const before = issues.length;
  const value = checkDecimal(
    issues,
    field,
    '比率',
    raw,
    { integerDigits: 3, fractionDigits: 1, required: false },
    message,
  );
  if (
    value !== null &&
    issues.length === before &&
    (!isPositive(value) || !isAtMost(value, '100'))
  ) {
    issues.push({ field, message });
  }
  return value;
}

/** 単位量は、ビンの小数桁まで。保存済みの値と同じなら、桁を超えていても誤りにしない（BR13.2）。 */
function checkUnitQuantity(
  issues: Issue[],
  bin: Bin,
  raw: string | null | undefined,
  saved: MixBinLine | undefined,
): string | null {
  const text = trimmed(raw);
  const normalized = text === '' ? null : normalizeDecimalText(text);
  if (normalized !== null && saved !== undefined && decimalEquals(normalized, saved.unitQuantity)) {
    return normalized;
  }
  return checkDecimal(
    issues,
    linesField(bin.binNumber, UNIT_FIELD),
    `${bin.materialName}の単位量`,
    raw,
    { integerDigits: 5, fractionDigits: bin.decimalPlaces, required: false },
  );
}

function checkTable(issues: Issue[], bin: Bin, raw: string | null | undefined): string | null {
  return checkDecimal(
    issues,
    linesField(bin.binNumber, TABLE_FIELD),
    `${bin.materialName}の配合表単位量`,
    raw,
    { integerDigits: MAX_TABLE_DIGITS, fractionDigits: MAX_TABLE_DIGITS, required: false },
    `${bin.materialName}の配合表単位量が正しくありません。`,
  );
}

export interface MixLinesContext {
  /** 使用中のビン（ビンのマスタから読んだもの）。 */
  readonly inUseBins: readonly Bin[];
  /** 保存済みのビン別の値（新規は空）。 */
  readonly savedLines: readonly MixBinLine[];
  /** 配合表単位量も検査して受け取るか（登録のとき。反映のときは受け取らない）。 */
  readonly withTable: boolean;
}

/**
 * ビン別の値の検査（BR13.2）。送られたビン番号は、ビンのマスタにあり、使用中で、重複しないこと。
 * 誤りは、ビン番号つきの欄名ですべて集める。結果は、ビン番号順。
 */
export function validateMixLines(
  raws: readonly MixLineRaw[],
  context: MixLinesContext,
): Validated<MixLineInput[]> {
  const issues: Issue[] = [];
  const binByNumber = new Map(context.inUseBins.map((bin) => [bin.binNumber, bin]));
  const savedByBin = new Map(context.savedLines.map((line) => [line.binNumber, line]));
  const seen = new Set<number>();
  const lines: MixLineInput[] = [];
  for (const raw of raws) {
    const bin = binByNumber.get(raw.binNumber);
    const idField = linesField(raw.binNumber, 'binNumber');
    if (bin === undefined) {
      issues.push({
        field: idField,
        message: `ビン番号 ${raw.binNumber} は、使用中のビンにありません。`,
      });
      continue;
    }
    if (seen.has(raw.binNumber)) {
      issues.push({ field: idField, message: `ビン番号 ${raw.binNumber} が重複しています。` });
      continue;
    }
    seen.add(raw.binNumber);
    lines.push({
      binNumber: raw.binNumber,
      ratio: checkRatio(issues, bin, raw.ratio),
      unitQuantity: checkUnitQuantity(issues, bin, raw.unitQuantity, savedByBin.get(raw.binNumber)),
      tableUnitQuantity: context.withTable ? checkTable(issues, bin, raw.tableUnitQuantity) : null,
    });
  }
  lines.sort((a, b) => a.binNumber - b.binNumber);
  return toValidated(issues, lines);
}
