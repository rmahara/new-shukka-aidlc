import { CATEGORIES, CATEGORY_NAMES, sortByBin, sumPresent } from './common.ts';
import { D, type Dec } from './decimalContext.ts';
import { formatFixed, serializeDecimal } from './formatDecimal.ts';
import { failure, success } from './outcome.ts';
import { parseNullable } from './parseDecimal.ts';
import { roundTo } from './round.ts';
import type {
  CalculationOutcome,
  Problem,
  ReflectBin,
  ReflectInput,
  ReflectResult,
} from './types.ts';
import { validateReflect } from './validateOps.ts';

interface Parsed {
  readonly bin: ReflectBin;
  readonly ratio: Dec | null;
  readonly unit: Dec | null;
}

type Allocation = { readonly binNumber: number; readonly tableUnitQuantity: string | null };

const RATIO_TOTAL = new D(100);

function blank(items: readonly Parsed[]): Allocation[] {
  return items.map((p) => ({ binNumber: p.bin.binNumber, tableUnitQuantity: null }));
}

/** 比率のあるビンを、ビン番号順に配分する。最後の比率ビンは「合計 − 割当済み」（BR21.6）。 */
function allocate(items: readonly Parsed[]): Allocation[] {
  const gokei = sumPresent(items.map((p) => p.unit)) ?? new D(0); // BR21.5: 空欄は 0 として足す
  const ratioBins = items.filter((p) => p.ratio !== null);
  const lastBin = ratioBins[ratioBins.length - 1];
  let assigned = new D(0);
  return items.map((p): Allocation => {
    if (p.ratio === null) return { binNumber: p.bin.binNumber, tableUnitQuantity: null }; // BR21.7
    if (p === lastBin) {
      return {
        binNumber: p.bin.binNumber,
        tableUnitQuantity: serializeDecimal(gokei.minus(assigned)),
      };
    }
    const share = roundTo(gokei.times(p.ratio).div(100), p.bin.decimalPlaces);
    assigned = assigned.plus(share);
    return {
      binNumber: p.bin.binNumber,
      tableUnitQuantity: formatFixed(share, p.bin.decimalPlaces),
    };
  });
}

interface CategoryOutcome {
  readonly allocations: readonly Allocation[];
  readonly problem: Problem | null;
}

function reflectCategory(category: number, items: readonly Parsed[]): CategoryOutcome {
  if (items.every((p) => p.ratio === null)) {
    // BR21.2: 比率が 1 つもなければ、単位量をそのまま写す（丸めない）
    return {
      allocations: items.map((p) => ({
        binNumber: p.bin.binNumber,
        tableUnitQuantity: serializeDecimal(p.unit),
      })),
      problem: null,
    };
  }
  if (items.every((p) => p.unit === null)) return { allocations: blank(items), problem: null }; // BR21.3
  const total = sumPresent(items.map((p) => p.ratio)) ?? new D(0);
  if (!total.eq(RATIO_TOTAL)) {
    // BR21.4: 合計は、入力の値の再掲ではなく、計算した結果
    return {
      allocations: blank(items),
      problem: {
        field: `category ${category}`,
        message: `${CATEGORY_NAMES[category] ?? ''}の比率の合計が 100 になっていません（合計 ${total.toFixed()}）。比率を直してください。`,
      },
    };
  }
  return { allocations: allocate(items), problem: null };
}

/** 配合表単位量への反映（BR21.1〜BR21.7）。 */
export function reflectMixUnitQuantities(input: ReflectInput): CalculationOutcome<ReflectResult> {
  const invalid = validateReflect(input);
  if (invalid.length > 0) return failure(invalid);

  const parsed: Parsed[] = sortByBin(input.bins).map((bin) => ({
    bin,
    ratio: parseNullable(bin.ratio),
    unit: parseNullable(bin.unitQuantity),
  }));
  if (parsed.every((p) => p.unit === null)) {
    // BR21.1: 全ビンの単位量が空欄なら、比率は見ずに、全部を空欄にする
    return success({ tableUnitQuantities: blank(parsed) });
  }

  const outcomes = CATEGORIES.map((category) => ({
    category,
    outcome: reflectCategory(
      category,
      parsed.filter((p) => p.bin.category === category),
    ),
  }));
  const problems = outcomes.flatMap((o) => (o.outcome.problem === null ? [] : [o.outcome.problem]));
  if (problems.length > 0) return failure(problems);
  const all = outcomes.flatMap((o) => o.outcome.allocations);
  return success({ tableUnitQuantities: sortByBin(all) });
}
