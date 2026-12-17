import {
  CATEGORY_WATER,
  isAggregate,
  positiveOrNull,
  sortByBin,
  sumPresent,
  surfaceFactor,
} from './common.ts';
import { D, type Dec } from './decimalContext.ts';
import { formatRounded, formatRoundedNullable, serializeDecimal } from './formatDecimal.ts';
import { failure, success } from './outcome.ts';
import { parseNullable } from './parseDecimal.ts';
import { roundTo } from './round.ts';
import type {
  BackwardBatch,
  BackwardBinResult,
  BackwardInput,
  BackwardResult,
  BinSpec,
  CalculationOutcome,
} from './types.ts';
import { validateBackward } from './validateOps.ts';

const ZERO = new D(0);

interface Computed {
  readonly q: Dec;
  readonly s: Dec | null; // 補正後（補正のないビンは null）
  readonly t: Dec;
  readonly g: Dec | null; // t ÷ 容積割増（丸めない。1 回だけ割る）
  readonly v: Dec | null; // g を丸めた値
}

function emptyBin(binNumber: number): BackwardBinResult {
  return {
    binNumber,
    capacityChanged: null,
    surfaceWaterCorrection: null,
    surfaceWaterCorrected: null,
    rounded: null,
    volumeGuaranteed: null,
    roundedGuaranteed: null,
  };
}

interface Measurement {
  readonly bin: BinSpec;
  readonly q: Dec | null;
  /** 骨材の補正後（計量値のある骨材だけ）。 */
  readonly adjusted: Dec | null;
}

function measurements(bins: readonly BinSpec[], batch: BackwardBatch, n: Dec): Measurement[] {
  const entries = new Map(batch.measured.map((m) => [m.binNumber, m]));
  return bins.map((bin) => {
    const entry = entries.get(bin.binNumber);
    const value = parseNullable(entry?.value);
    const q = value === null ? null : value.div(n); // BR25.1: q ＝ 計量値 ÷ 練量（丸めない）
    const aggregate = q !== null && isAggregate(bin.category);
    return { bin, q, adjusted: aggregate ? q.div(surfaceFactor(entry?.surfaceWaterRate)) : null };
  });
}

/** BR25.3: 骨材は表面水率で割り戻し、水は、骨材から除いた量を足す。 */
function correction(m: Measurement, returned: Dec): Dec | null {
  if (m.q === null) return null;
  if (m.adjusted !== null) return m.adjusted;
  if (m.bin.category === CATEGORY_WATER) return m.q.plus(returned);
  return null;
}

function computeBatch(
  bins: readonly BinSpec[],
  batch: BackwardBatch,
  n: Dec,
  w: Dec | null,
): {
  readonly results: readonly BackwardBinResult[];
  readonly computed: readonly (Computed | null)[];
} {
  const items = measurements(bins, batch, n);
  const returned =
    sumPresent(
      items.map((m) => (m.q !== null && m.adjusted !== null ? m.q.minus(m.adjusted) : null)),
    ) ?? ZERO;
  const computed = items.map((m): Computed | null => {
    if (m.q === null) return null;
    const s = correction(m, returned);
    const t = roundTo(s ?? m.q, m.bin.decimalPlaces);
    const g = w === null ? null : t.div(w);
    const v = g === null ? null : roundTo(g, m.bin.decimalPlaces);
    return { q: m.q, s, t, g, v };
  });
  const results = items.map((m, i): BackwardBinResult => {
    const c = computed[i] as Computed | null;
    if (c === null) return emptyBin(m.bin.binNumber);
    const places = m.bin.decimalPlaces;
    return {
      binNumber: m.bin.binNumber,
      capacityChanged: serializeDecimal(c.q),
      surfaceWaterCorrection: c.s === null ? null : serializeDecimal(c.s.minus(c.q)),
      surfaceWaterCorrected: serializeDecimal(c.s),
      rounded: formatRounded(c.t, places),
      volumeGuaranteed: serializeDecimal(c.g),
      roundedGuaranteed: formatRoundedNullable(c.v, places),
    };
  });
  return { results, computed };
}

/** 逆算（BR25.1〜BR25.3）。バッチごとに戻し、ビンごとに、練量で加重して平均する。 */
export function computeBackward(input: BackwardInput): CalculationOutcome<BackwardResult> {
  const invalid = validateBackward(input);
  if (invalid.length > 0) return failure(invalid);

  const bins = sortByBin(input.bins);
  const w = positiveOrNull(parseNullable(input.volumeSurcharge)); // BR25.2
  const batches = input.batches.map((batch) => {
    const n = positiveOrNull(parseNullable(batch.batchVolume));
    return n === null
      ? { n, results: bins.map((b) => emptyBin(b.binNumber)), computed: bins.map(() => null) }
      : { n, ...computeBatch(bins, batch, n, w) };
  });

  const backwardMixValues = bins.map((bin, i) => {
    const weighted = batches.flatMap((b) => {
      const c = b.computed[i] as Computed | null | undefined;
      return b.n === null || c === null || c === undefined || c.v === null
        ? []
        : [{ v: c.v, n: b.n }];
    });
    const totalVolume = sumPresent(weighted.map((x) => x.n));
    const totalWeighted = sumPresent(weighted.map((x) => x.v.times(x.n)));
    const value =
      w === null || totalVolume === null || totalWeighted === null
        ? null
        : roundTo(totalWeighted.div(totalVolume), bin.decimalPlaces);
    return {
      binNumber: bin.binNumber,
      backwardMixValue: formatRoundedNullable(value, bin.decimalPlaces),
    };
  });

  return success({
    perBatch: batches.map((b, batchIndex) => ({ batchIndex, perBin: b.results })),
    backwardMixValues,
  });
}
