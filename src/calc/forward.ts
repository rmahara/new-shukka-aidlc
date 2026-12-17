import {
  CATEGORY_WATER,
  isAggregate,
  positiveOrNull,
  sortByBin,
  sumPresent,
  surfaceFactor,
} from './common.ts';
import { D, type Dec } from './decimalContext.ts';
import { formatRounded, serializeDecimal } from './formatDecimal.ts';
import { failure, success } from './outcome.ts';
import { parseNullable } from './parseDecimal.ts';
import { roundTo } from './round.ts';
import type {
  CalculationOutcome,
  ForwardBin,
  ForwardInput,
  ForwardOutput,
  ForwardResult,
} from './types.ts';
import { validateForward } from './validateOps.ts';

const ZERO = new D(0);
const PERCENT = new D('0.01'); // ÷ 100 は、0.01 を掛けるのと同じ結果（10 進の位取りだけ）で、速い

interface Stage1 {
  readonly bin: ForwardBin;
  readonly e: Dec | null; // 容積保証
  readonly f: Dec | null; // 丸め
  readonly surfaceWater: Dec | null; // 骨材の表面水量
  readonly rate: Dec; // 表面水率（空欄は 0。BR20.3）
}

function emptyResult(binNumber: number): ForwardResult {
  return {
    binNumber,
    volumeGuaranteed: null,
    rounded: null,
    surfaceWaterCorrection: null,
    surfaceWaterCorrected: null,
    capacityChanged: null,
    settingValue: null,
    settingUnitQuantity: null,
  };
}

/** BR23.3: e ＝ s × W、f ＝ Round(s × W, KETA)。指示値が空欄のビンは、全部空欄。 */
function stage1(bin: ForwardBin, w: Dec): Stage1 {
  const s = parseNullable(bin.instructionValue);
  if (s === null) return { bin, e: null, f: null, surfaceWater: null, rate: ZERO };
  const e = s.times(w);
  const f = roundTo(e, bin.decimalPlaces);
  const aggregate = isAggregate(bin.category);
  const rate = aggregate ? (parseNullable(bin.surfaceWaterRate) ?? ZERO) : ZERO;
  return { bin, e, f, surfaceWater: aggregate ? f.times(rate).times(PERCENT) : null, rate };
}

/** BR23.4: 補正後の値 i。骨材は表面水率の分を足し、水は、骨材の表面水量の合計を引く。 */
function corrected(item: Stage1, totalSurfaceWater: Dec | null): Dec | null {
  if (item.f === null) return null;
  if (isAggregate(item.bin.category)) {
    return item.f.times(surfaceFactor(item.bin.surfaceWaterRate));
  }
  if (item.bin.category === CATEGORY_WATER) return item.f.minus(totalSurfaceWater ?? ZERO);
  return null;
}

function toResult(item: Stage1, i: Dec | null, n: Dec | null, w: Dec): ForwardResult {
  const { bin, e, f } = item;
  if (f === null) return emptyResult(bin.binNumber);
  const places = bin.decimalPlaces;
  const base = {
    binNumber: bin.binNumber,
    volumeGuaranteed: serializeDecimal(e),
    rounded: formatRounded(f, places),
    surfaceWaterCorrection: i === null ? null : serializeDecimal(i.minus(f)),
    surfaceWaterCorrected: serializeDecimal(i),
  };
  if (n === null)
    return { ...base, capacityChanged: null, settingValue: null, settingUnitQuantity: null };
  const j = (i ?? f).times(n); // BR23.5
  const k = roundTo(j, places);
  return {
    ...base,
    capacityChanged: serializeDecimal(j),
    settingValue: formatRounded(k, places),
    settingUnitQuantity: serializeDecimal(k.div(n).div(w)),
  };
}

/** 順算（1 バッチ。BR23.1〜BR23.5）。 */
export function computeForward(input: ForwardInput): CalculationOutcome<ForwardOutput> {
  const invalid = validateForward(input);
  if (invalid.length > 0) return failure(invalid);

  const bins = sortByBin(input.bins);
  const w = positiveOrNull(parseNullable(input.volumeSurcharge));
  if (w === null) {
    return success({ perBin: bins.map((b) => emptyResult(b.binNumber)) }); // BR23.1
  }
  const n = positiveOrNull(parseNullable(input.batchVolume)); // BR23.2
  const items = bins.map((b) => stage1(b, w));
  const totalSurfaceWater = sumPresent(items.map((item) => item.surfaceWater));
  return success({
    perBin: items.map((item) => toResult(item, corrected(item, totalSurfaceWater), n, w)),
  });
}
