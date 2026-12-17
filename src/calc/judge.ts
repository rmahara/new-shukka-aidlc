import { isAggregate, positiveOrNull, sortByBin, sumPresent } from './common.ts';
import { D, type Dec } from './decimalContext.ts';
import { formatFixedNullable, serializeDecimal } from './formatDecimal.ts';
import { failure, success } from './outcome.ts';
import { parseNullable } from './parseDecimal.ts';
import { roundTo } from './round.ts';
import type {
  CalculationOutcome,
  JudgeAggregateResult,
  JudgeBinResult,
  JudgeCriteria,
  JudgeInput,
  JudgeResult,
} from './types.ts';
import { validateJudge } from './validateOps.ts';

interface Judgement {
  readonly differencePercent: string | null;
  readonly passed: boolean | null;
}

const NO_JUDGEMENT: Judgement = { differencePercent: null, passed: null };

/** BR24.4・BR24.5: 差 ＝ Round((b − a) ÷ a × 100, 差の桁)。合否は、丸めた差が ±基準に入っていれば合格。 */
function judgement(
  a: Dec | null,
  b: Dec | null,
  category: number,
  criteria: JudgeCriteria,
): Judgement {
  if (a === null || a.isZero() || b === null) return NO_JUDGEMENT;
  const difference = roundTo(b.minus(a).div(a).times(100), criteria.differenceDigits);
  const threshold = parseNullable(criteria.thresholds[category]) ?? new D(0);
  const passed = difference.abs().lte(threshold);
  return {
    differencePercent: formatFixedNullable(
      difference.isZero() ? new D(0) : difference,
      criteria.differenceDigits,
    ),
    passed,
  };
}

interface Quantities {
  readonly a: Dec | null;
  readonly b: Dec | null;
}

function emptyResult(bins: readonly { binNumber: number; category: number }[]): JudgeResult {
  return {
    perBin: sortByBin(bins).map((b) => ({
      binNumber: b.binNumber,
      category: b.category,
      a: null,
      b: null,
      ...NO_JUDGEMENT,
    })),
    aggregates: [4, 5].map((category): JudgeAggregateResult => ({
      category: category as 4 | 5,
      a: null,
      b: null,
      ...NO_JUDGEMENT,
    })),
  };
}

export function judge(input: JudgeInput): CalculationOutcome<JudgeResult> {
  const invalid = validateJudge(input);
  if (invalid.length > 0) return failure(invalid);

  const quantity = positiveOrNull(parseNullable(input.quantity));
  const w = positiveOrNull(parseNullable(input.volumeSurcharge));
  if (quantity === null || w === null) return success(emptyResult(input.bins)); // BR24.1

  const divisor = quantity.times(w);
  const bins = sortByBin(input.bins);
  const quantities = bins.map((bin): Quantities => {
    const setting = parseNullable(bin.settingTotal);
    const measured = parseNullable(bin.measuredTotal);
    const places = bin.decimalPlaces + 1; // BR24.2: KETA + 1 桁
    return {
      a: setting === null ? null : roundTo(setting.div(divisor), places),
      b: measured === null ? null : roundTo(measured.div(divisor), places),
    };
  });

  const perBin = bins.map((bin, i): JudgeBinResult => {
    const q = quantities[i] as Quantities;
    const verdict = isAggregate(bin.category)
      ? NO_JUDGEMENT
      : judgement(q.a, q.b, bin.category, input.criteria);
    return {
      binNumber: bin.binNumber,
      category: bin.category,
      a: formatFixedNullable(q.a, bin.decimalPlaces + 1),
      b: formatFixedNullable(q.b, bin.decimalPlaces + 1),
      ...verdict,
    };
  });

  const aggregates = ([4, 5] as const).map((category): JudgeAggregateResult => {
    const members = quantities.filter(
      (_, i) => (bins[i] as { category: number }).category === category,
    );
    const a = sumPresent(members.map((m) => m.a)); // BR24.3: 丸めた後の合計
    const b = sumPresent(members.map((m) => m.b));
    return {
      category,
      a: serializeDecimal(a),
      b: serializeDecimal(b),
      ...judgement(a, b, category, input.criteria),
    };
  });
  return success({ perBin, aggregates });
}
