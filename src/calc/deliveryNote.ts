import { placeBins } from './columns.ts';
import { CATEGORY_ADMIXTURE, CATEGORY_CEMENT, CATEGORY_WATER, sumPresent } from './common.ts';
import { D, type Dec } from './decimalContext.ts';
import { formatDecimal, formatFixed } from './formatDecimal.ts';
import { failure, success } from './outcome.ts';
import { parseDecimal, parseNullable } from './parseDecimal.ts';
import type {
  CalculationOutcome,
  DeliveryNoteInput,
  DeliveryNoteItems,
  DeliverySlip,
  MixTableValue,
} from './types.ts';
import { validateDeliveryNote } from './validateOps.ts';

const CUMULATIVE_DIGITS = 2;
const RATIO_DIGITS = 1;
// 区切りは、半角の空白・全角の空白（U+3000）・タブ。
const WORD_SEPARATOR = /[ \t\u{3000}]+/u;

function compareText(a: string, b: string): number {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}

/** BR26.1: 発時刻（文字の昇順）、同時刻は累計台数の昇順。slipKey は、同順位の決め手（入力の並びに依存させない）。 */
function orderSlips(slips: readonly DeliverySlip[]): DeliverySlip[] {
  return [...slips].sort(
    (a, b) =>
      compareText(a.departureTime ?? '', b.departureTime ?? '') ||
      a.runningCount - b.runningCount ||
      compareText(a.slipKey, b.slipKey),
  );
}

function cumulative(slips: readonly DeliverySlip[], targetSlipKey: string): string | null {
  const ordered = orderSlips(slips);
  const targetIndex = ordered.findIndex((s) => s.slipKey === targetSlipKey);
  if (targetIndex < 0) return null;
  const total = ordered
    .slice(0, targetIndex + 1)
    .reduce((sum, s) => sum.plus(parseNullable(s.quantity) ?? new D(0)), new D(0)); // 空欄は 0
  return formatFixed(total, CUMULATIVE_DIGITS);
}

/** BR26.2: 呼び方から、コンクリートの種類の記号（最初の語）とセメントの種類の記号（3 語以上のとき最後の語）。 */
function symbols(mixName: string | null): { concrete: string; cement: string } {
  const words = (mixName ?? '').split(WORD_SEPARATOR).filter((w) => w !== '');
  return {
    concrete: words[0] ?? '',
    cement: words.length >= 3 ? (words[words.length - 1] ?? '') : '',
  };
}

function ratio(numerator: Dec, denominator: Dec): string {
  return formatFixed(numerator.div(denominator).times(100), RATIO_DIGITS);
}

interface Slotted {
  readonly value: MixTableValue;
  readonly category: number;
  readonly slot: number;
}

/** BR26.3: 水セメント比・水結合材比。列に入ったビンの値だけを使う。 */
function ratios(placed: readonly Slotted[]): {
  waterCement: string | null;
  waterBinder: string | null;
} {
  const valuesOf = (category: number): Dec[] =>
    placed
      .filter((p) => p.category === category)
      .map((p) => parseDecimal(p.value.tableUnitQuantity));
  const water = valuesOf(CATEGORY_WATER)[0] ?? null;
  const cement = valuesOf(CATEGORY_CEMENT)[0] ?? null;
  const admixture = sumPresent(valuesOf(CATEGORY_ADMIXTURE));
  const waterCement =
    water === null || cement === null || cement.isZero() ? null : ratio(water, cement);
  const binder = (cement ?? new D(0)).plus(admixture ?? new D(0));
  const waterBinder =
    water === null || admixture === null || admixture.isZero() || binder.isZero()
      ? null
      : ratio(water, binder);
  return { waterCement, waterBinder };
}

/** 納入書の計算項目（BR26.1〜BR26.4）。 */
export function computeDeliveryNoteItems(
  input: DeliveryNoteInput,
): CalculationOutcome<DeliveryNoteItems> {
  const invalid = validateDeliveryNote(input);
  if (invalid.length > 0) return failure(invalid);

  const assignment = placeBins(input.mixTableValues.map((v) => ({ ...v, usedInMix: true })));
  const placed = assignment.placements.map((p): Slotted => {
    const value = input.mixTableValues.find((v) => v.binNumber === p.binNumber) as MixTableValue;
    return { value, category: p.category, slot: p.slot };
  });
  const { concrete, cement } = symbols(input.mixName);
  const { waterCement, waterBinder } = ratios(placed);
  return success({
    cumulativeQuantity: cumulative(input.slips, input.targetSlipKey),
    concreteTypeSymbol: concrete,
    cementTypeSymbol: cement,
    waterCementRatio: waterCement,
    waterBinderRatio: waterBinder,
    mixTable: placed.map((p) => ({
      binNumber: p.value.binNumber,
      category: p.category,
      slot: p.slot,
      tableUnitQuantity: p.value.tableUnitQuantity,
      displayText: displayText(p.value),
    })),
  });
}

function displayText(value: MixTableValue): string {
  const shown = formatDecimal(value.tableUnitQuantity, value.decimalPlaces);
  // 検査済みの入力なので、失敗しない。失敗したら、実装の誤り。
  if (!shown.ok) throw new Error('computeDeliveryNoteItems: 表示用の文字に直せなかった');
  return shown.value;
}
