import { decimalEquals, decimalShape, normalizeDecimalText } from '../db/decimalCodec.ts';
import { maxLengthMessage, trimmed } from '../master/index.ts';
import type { Issue } from '../master/index.ts';
import { MAX_BATCH_LINES, MAX_NUMBER_TEXT_LENGTH } from './limits.ts';
import type { BatchLine, BatchLineInput, BinInfo } from './types.ts';

// 明細の行ごとの検査（BR52.1〜BR52.4）。誤りは行ごと・欄ごとにすべて集める。
// 誤りの文に、入力された値を入れない。欄の名前・材料名・決まりの文だけ（観測の設計 §2）。

const SETTING_INTEGER_DIGITS = 5;
const SURFACE_INTEGER_DIGITS = 2;
const SURFACE_FRACTION_DIGITS = 1;
const AGGREGATE_CATEGORIES: readonly number[] = [4, 5];

/** 検査に要る、データベースから読んだ材料。 */
export interface LineContext {
  /** 計量ビンのマスタのすべてのビン（ビン番号 → ビン）。 */
  readonly bins: ReadonlyMap<number, BinInfo & { readonly isInUse: boolean }>;
  /** 宛先の既存の明細（ビン番号 → 行）。登録のときは空。 */
  readonly registered: ReadonlyMap<number, BatchLine>;
}

export interface LinesCheck {
  readonly issues: readonly Issue[];
  /** 誤りがないときの、保存する行（ビン番号順）。 */
  readonly lines: readonly BatchLine[];
}

export const TOO_MANY_LINES_MESSAGE = `明細は ${MAX_BATCH_LINES} 行までです。`;
export const NO_LINES_MESSAGE = '設定値と計量値を 1 ビン以上入力してください。';

interface RowParts {
  readonly setting: string;
  readonly measured: string;
  readonly surface: string;
}

function partsOf(row: BatchLineInput): RowParts {
  return {
    setting: trimmed(row.settingValue),
    measured: trimmed(row.measuredValue),
    surface: trimmed(row.surfaceWaterRate),
  };
}

function hasInput(parts: RowParts): boolean {
  return parts.setting !== '' || parts.measured !== '' || parts.surface !== '';
}

function digitsText(label: string, integer: number, fraction: number): string {
  return fraction === 0
    ? `${label}は整数 ${integer} 桁の数値で入力してください。`
    : `${label}は整数 ${integer} 桁、小数 ${fraction} 桁以内の数値で入力してください。`;
}

/**
 * 10 進の 1 欄。長さ → 先頭の 0 の直し → 桁の順。保存済みの値と同じ値なら、小数桁の超過を許す（BR52.3）。
 * 誤りがなければ、直した文字を返す。
 */
function checkNumber(
  issues: Issue[],
  field: string,
  label: string,
  text: string,
  limit: { integer: number; fraction: number },
  registered: string | undefined,
): string | null {
  if (text.length > MAX_NUMBER_TEXT_LENGTH) {
    issues.push({ field, message: maxLengthMessage(label, MAX_NUMBER_TEXT_LENGTH) });
    return null;
  }
  const normalized = normalizeDecimalText(text);
  const shape = normalized === null ? null : decimalShape(normalized);
  const fitsInteger = shape !== null && shape.integerDigits <= limit.integer;
  const fitsFraction = shape !== null && shape.fractionDigits <= limit.fraction;
  const sameAsSaved =
    registered !== undefined && normalized !== null && decimalEquals(normalized, registered);
  if (normalized !== null && fitsInteger && (fitsFraction || sameAsSaved)) return normalized;
  issues.push({ field, message: digitsText(label, limit.integer, limit.fraction) });
  return null;
}

interface RowResult {
  readonly line: BatchLine | null;
  readonly counted: boolean;
}

function checkSurface(
  issues: Issue[],
  at: string,
  bin: BinInfo,
  parts: RowParts,
): string | null | undefined {
  if (parts.surface === '') return null;
  if (!AGGREGATE_CATEGORIES.includes(bin.category)) {
    issues.push({
      field: `${at}.surfaceWaterRate`,
      message: `${bin.materialName}は骨材ではないため、表面水率は入力できません。`,
    });
    return undefined;
  }
  const value = checkNumber(
    issues,
    `${at}.surfaceWaterRate`,
    `${bin.materialName}の表面水率`,
    parts.surface,
    { integer: SURFACE_INTEGER_DIGITS, fraction: SURFACE_FRACTION_DIGITS },
    undefined,
  );
  return value === null ? undefined : value;
}

/** 設定値と計量値の対（BR52.2）と桁（BR52.3）。両方そろった行だけ、直した文字を返す。 */
function checkPair(
  issues: Issue[],
  at: string,
  bin: BinInfo,
  parts: RowParts,
  saved: BatchLine | undefined,
): { setting: string; measured: string } | null {
  const name = bin.materialName;
  const limit = { integer: SETTING_INTEGER_DIGITS, fraction: bin.decimalPlaces };
  if (parts.setting === '' && parts.measured === '') {
    const aggregate = AGGREGATE_CATEGORIES.includes(bin.category);
    if (parts.surface !== '' && aggregate) {
      issues.push({
        field: `${at}.surfaceWaterRate`,
        message: `${name}の表面水率を入れるときは、設定値と計量値も入力してください。`,
      });
    }
    return null;
  }
  if (parts.setting === '') {
    issues.push({ field: `${at}.settingValue`, message: `${name}の設定値を入力してください。` });
  }
  if (parts.measured === '') {
    issues.push({ field: `${at}.measuredValue`, message: `${name}の計量値を入力してください。` });
  }
  const setting =
    parts.setting === ''
      ? null
      : checkNumber(
          issues,
          `${at}.settingValue`,
          `${name}の設定値`,
          parts.setting,
          limit,
          saved?.settingValue,
        );
  const measured =
    parts.measured === ''
      ? null
      : checkNumber(
          issues,
          `${at}.measuredValue`,
          `${name}の計量値`,
          parts.measured,
          limit,
          saved?.measuredValue,
        );
  return setting === null || measured === null ? null : { setting, measured };
}

function checkRow(
  issues: Issue[],
  index: number,
  row: BatchLineInput,
  context: LineContext,
  seen: Set<number>,
): RowResult {
  const at = `lines[${index}]`;
  const parts = partsOf(row);
  const binNumber = row.binNumber;
  if (binNumber === undefined || !Number.isInteger(binNumber)) {
    issues.push({
      field: `${at}.binNumber`,
      message: 'ビン番号は 1〜13 の整数で指定してください。',
    });
    return { line: null, counted: false };
  }
  const bin = context.bins.get(binNumber);
  if (bin === undefined) {
    issues.push({
      field: `${at}.binNumber`,
      message: `ビン番号 ${binNumber} は計量ビンマスタにありません。`,
    });
    return { line: null, counted: false };
  }
  if (!hasInput(parts)) return { line: null, counted: false };
  const saved = context.registered.get(binNumber);
  if (!bin.isInUse && saved === undefined) {
    issues.push({
      field: `${at}.binNumber`,
      message: `${bin.materialName}は使用しないビンのため、入力できません。`,
    });
    return { line: null, counted: true };
  }
  if (seen.has(binNumber)) {
    issues.push({
      field: `${at}.binNumber`,
      message: `${bin.materialName}のビンが 2 回指定されています。`,
    });
    return { line: null, counted: true };
  }
  seen.add(binNumber);
  const surface = checkSurface(issues, at, bin, parts);
  const pair = checkPair(issues, at, bin, parts, saved);
  if (pair === null || surface === undefined) return { line: null, counted: true };
  return {
    line: {
      binNumber,
      settingValue: pair.setting,
      measuredValue: pair.measured,
      surfaceWaterRate: surface,
    },
    counted: true,
  };
}

/**
 * 明細の検査（BR52.1〜BR52.4）。行数の上限が先（超えたら、その 1 件だけで終わる）。
 * 誤りがなければ、保存する行（設定値が入っている行だけ。ビン番号順）を返す。
 */
export function validateBatchLines(
  rows: readonly BatchLineInput[] | undefined,
  context: LineContext,
): LinesCheck {
  const list = rows ?? [];
  if (list.length > MAX_BATCH_LINES) {
    return { issues: [{ field: 'lines', message: TOO_MANY_LINES_MESSAGE }], lines: [] };
  }
  const issues: Issue[] = [];
  const seen = new Set<number>();
  const lines: BatchLine[] = [];
  let counted = 0;
  list.forEach((row, index) => {
    const result = checkRow(issues, index, row, context, seen);
    if (result.counted) counted += 1;
    if (result.line !== null) lines.push(result.line);
  });
  if (counted === 0) issues.push({ field: 'lines', message: NO_LINES_MESSAGE });
  return { issues, lines: [...lines].sort((a, b) => a.binNumber - b.binNumber) };
}
