import { maxLength, optionalInteger, requiredCode, requiredText } from './clientChecks.ts';
import type { FieldIssue } from './clientChecks.ts';
import { blankToNull, sameDecimal } from './decimalText.ts';
import { lineBodies } from './mixState.ts';
import type { MixFormState, MixHeaderForm } from './mixState.ts';
import type { Bin, MixBody } from './types.ts';

// 配合の画面の、送る前の検査と、送る本文・反映の確認の文を作る部品（純粋な関数）。

export const REFLECT_FIRST_MESSAGE = '配合表単位量に反映してから登録してください。';
export const HEADER_FIELDS: readonly string[] = [
  'mixNumber',
  'mixName',
  'volumeSurcharge',
  'designStrength',
  'slump',
  'maxAggregateSize',
  'cementType',
  'fineAggregateRatio',
  'remarks',
];

/** 見出しの、欄ごとの誤り（BR12.1）。整数の項目の形は、整数にする前に確かめる。 */
export function checkMixHeader(header: MixHeaderForm, isNew: boolean): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  if (isNew) requiredCode(issues, 'mixNumber', '配合番号', header.mixNumber, 10);
  requiredText(issues, 'mixName', '呼び方', header.mixName, 30);
  requiredText(issues, 'volumeSurcharge', '容積割増', header.volumeSurcharge, 100);
  optionalInteger(issues, 'designStrength', '呼び強度', header.designStrength, 3);
  optionalInteger(issues, 'slump', 'スランプ', header.slump, 3);
  optionalInteger(issues, 'maxAggregateSize', '粗骨材の最大寸法', header.maxAggregateSize, 3);
  maxLength(issues, 'cementType', 'セメントの種類', header.cementType, 30);
  maxLength(issues, 'remarks', '備考', header.remarks, 200);
  return issues;
}

/** 送る本文（検査のあと）。区分・小数桁・使用中かは送らない（サーバーがビンのマスタから読む。BR13.2）。 */
export function buildMixBody(state: MixFormState, bins: readonly Bin[]): MixBody {
  const h = state.header;
  const noIssues: FieldIssue[] = [];
  return {
    mixNumber: h.mixNumber.trim(),
    mixName: h.mixName.trim(),
    designStrength: optionalInteger(noIssues, 'designStrength', '', h.designStrength, 3),
    slump: optionalInteger(noIssues, 'slump', '', h.slump, 3),
    maxAggregateSize: optionalInteger(noIssues, 'maxAggregateSize', '', h.maxAggregateSize, 3),
    cementType: h.cementType.trim(),
    volumeSurcharge: h.volumeSurcharge.trim(),
    fineAggregateRatio: blankToNull(h.fineAggregateRatio),
    remarks: h.remarks.trim(),
    lines: lineBodies(bins, state.lines, true),
  };
}

export interface ReflectedRow {
  readonly binNumber: number;
  readonly tableUnitQuantity: string | null;
}

/** 反映で変わる行: 表示中の配合表単位量とも、入力した単位量とも違う行（旧システムの確認と同じ）。 */
export function changedRows(
  tables: readonly ReflectedRow[],
  state: MixFormState,
): readonly ReflectedRow[] {
  return tables.filter((t) => {
    const line = state.lines[t.binNumber];
    return (
      !sameDecimal(t.tableUnitQuantity, line?.tableUnitQuantity) &&
      !sameDecimal(t.tableUnitQuantity, line?.unitQuantity)
    );
  });
}

const SHOWN_ROWS = 3;

/** 変わる行の確認の文（先頭 3 行。超えるときは「など」）。 */
export function reflectConfirmMessage(
  changed: readonly ReflectedRow[],
  bins: readonly Bin[],
): string {
  const label = (r: ReflectedRow): string => {
    const symbol = bins.find((b) => b.binNumber === r.binNumber)?.binSymbol ?? String(r.binNumber);
    return `${symbol}: ${r.tableUnitQuantity ?? '（空欄）'}`;
  };
  const shown = changed.slice(0, SHOWN_ROWS).map(label).join('、');
  const etc = changed.length > SHOWN_ROWS ? ' など' : '';
  return `配合表単位量が次のように変わります。${shown}${etc}。反映しますか？`;
}
