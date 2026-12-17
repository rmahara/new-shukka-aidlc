import {
  checkBins,
  checkDecimal,
  checkDuplicateBins,
  checkInt,
  checkList,
  checkRoot,
  isRow,
  LIMITS,
  MESSAGES,
  newCollector,
  type Collector,
  type Row,
} from './validate.ts';
import type { Problem } from './types.ts';

// 操作ごとの入力の検査（BR20.4）。段階①（量の上限）を先に全部行い、超えていれば、そこで返す。
// 段階②③は、入力全体に対して行い、すべての問題を集める。操作の途中でしか決まらない検査（BR21.4）は、ここに置かない。

const HH_MM = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const CATEGORIES = [1, 2, 3, 4, 5, 6] as const;

function listAt(c: Collector, root: Row, key: string, max: number): readonly unknown[] {
  return checkList(c, root[key], key, max) ?? [];
}

export function validateReflect(input: unknown): Problem[] {
  const c = newCollector();
  const root = checkRoot(c, input);
  if (root === null) return c.problems;
  const bins = listAt(c, root, 'bins', LIMITS.bins);
  if (c.problems.length > 0) return c.problems;
  checkBins(c, bins, 'bins', { category: true, decimalPlaces: true }, (bin, field) => {
    checkDecimal(c, bin['ratio'], `${field}.ratio`, 'ratio');
    checkDecimal(c, bin['unitQuantity'], `${field}.unitQuantity`, 'nonNegative');
  });
  return c.problems;
}

export function validateColumns(input: unknown): Problem[] {
  const c = newCollector();
  const bins = checkList(c, input, 'bins', LIMITS.bins);
  if (bins === null) return c.problems;
  checkBins(c, bins, 'bins', { category: true, decimalPlaces: false }, (bin, field) => {
    if (typeof bin['usedInMix'] !== 'boolean') c.add(`${field}.usedInMix`, MESSAGES.notBoolean);
  });
  return c.problems;
}

export function validateForward(input: unknown): Problem[] {
  const c = newCollector();
  const root = checkRoot(c, input);
  if (root === null) return c.problems;
  const bins = listAt(c, root, 'bins', LIMITS.bins);
  if (c.problems.length > 0) return c.problems;
  checkBins(c, bins, 'bins', { category: true, decimalPlaces: true }, (bin, field) => {
    checkDecimal(c, bin['instructionValue'], `${field}.instructionValue`, 'nonNegative');
    checkDecimal(c, bin['surfaceWaterRate'], `${field}.surfaceWaterRate`, 'nonNegative');
  });
  // 容積割増・練量は、マイナスも失敗にしない（BR20.5）。書式だけ検査する。
  checkDecimal(c, root['volumeSurcharge'], 'volumeSurcharge', 'any');
  checkDecimal(c, root['batchVolume'], 'batchVolume', 'any');
  return c.problems;
}

function checkCriteria(c: Collector, value: unknown): void {
  if (!isRow(value)) {
    c.add('criteria', MESSAGES.notObject);
    return;
  }
  checkInt(c, value['differenceDigits'], 'criteria.differenceDigits', 0, 2);
  const thresholds = value['thresholds'];
  if (!isRow(thresholds)) {
    c.add('criteria.thresholds', MESSAGES.notObject);
    return;
  }
  for (const category of CATEGORIES) {
    checkDecimal(
      c,
      thresholds[String(category)],
      `criteria.thresholds[${category}]`,
      'nonNegative',
    );
  }
}

export function validateJudge(input: unknown): Problem[] {
  const c = newCollector();
  const root = checkRoot(c, input);
  if (root === null) return c.problems;
  const bins = listAt(c, root, 'bins', LIMITS.bins);
  if (c.problems.length > 0) return c.problems;
  checkBins(c, bins, 'bins', { category: true, decimalPlaces: true }, (bin, field) => {
    checkDecimal(c, bin['settingTotal'], `${field}.settingTotal`, 'nonNegative');
    checkDecimal(c, bin['measuredTotal'], `${field}.measuredTotal`, 'nonNegative');
  });
  checkDecimal(c, root['quantity'], 'quantity', 'any');
  checkDecimal(c, root['volumeSurcharge'], 'volumeSurcharge', 'any');
  checkCriteria(c, root['criteria']);
  return c.problems;
}

function checkMeasured(
  c: Collector,
  value: unknown,
  field: string,
  known: ReadonlySet<number>,
): void {
  const list = checkList(c, value, field, LIMITS.bins);
  if (list === null) return;
  const numbers = list.map((entry, i) => {
    const entryField = `${field}[${i}]`;
    if (!isRow(entry)) {
      c.add(entryField, MESSAGES.notObject);
      return null;
    }
    checkDecimal(c, entry['value'], `${entryField}.value`, 'nonNegative');
    checkDecimal(c, entry['surfaceWaterRate'], `${entryField}.surfaceWaterRate`, 'nonNegative');
    const n = entry['binNumber'];
    if (!checkInt(c, n, `${entryField}.binNumber`, 1, LIMITS.bins)) return null;
    if (!known.has(n as number)) c.add(`${entryField}.binNumber`, 'bins にないビン番号です。');
    return n as number;
  });
  checkDuplicateBins(c, numbers, (i) => `${field}[${i}].binNumber`);
}

export function validateBackward(input: unknown): Problem[] {
  const c = newCollector();
  const root = checkRoot(c, input);
  if (root === null) return c.problems;
  const bins = listAt(c, root, 'bins', LIMITS.bins);
  const batches = listAt(c, root, 'batches', LIMITS.batches);
  if (c.problems.length > 0) return c.problems;
  const numbers = checkBins(c, bins, 'bins', { category: true, decimalPlaces: true });
  const known = new Set(numbers.filter((n): n is number => n !== null));
  batches.forEach((batch, i) => {
    const field = `batches[${i}]`;
    if (!isRow(batch)) {
      c.add(field, MESSAGES.notObject);
      return;
    }
    checkDecimal(c, batch['batchVolume'], `${field}.batchVolume`, 'any');
    checkMeasured(c, batch['measured'], `${field}.measured`, known);
  });
  checkDecimal(c, root['volumeSurcharge'], 'volumeSurcharge', 'any');
  return c.problems;
}

function checkSlips(c: Collector, slips: readonly unknown[]): void {
  const seen = new Set<string>();
  slips.forEach((slip, i) => {
    const field = `slips[${i}]`;
    if (!isRow(slip)) {
      c.add(field, MESSAGES.notObject);
      return;
    }
    const key = slip['slipKey'];
    if (typeof key !== 'string' || key === '') c.add(`${field}.slipKey`, MESSAGES.notString);
    else if (seen.has(key)) c.add(`${field}.slipKey`, '伝票の識別子が重複しています。');
    else seen.add(key);
    checkDecimal(c, slip['quantity'], `${field}.quantity`, 'nonNegative');
    const time = slip['departureTime'];
    if (
      time !== null &&
      time !== undefined &&
      time !== '' &&
      (typeof time !== 'string' || !HH_MM.test(time))
    ) {
      c.add(`${field}.departureTime`, '発時刻は HH:mm の形にしてください。');
    }
    const count = slip['runningCount'];
    if (typeof count !== 'number' || !Number.isSafeInteger(count)) {
      c.add(`${field}.runningCount`, '累計台数は整数にしてください。');
    }
  });
}

function checkMixName(c: Collector, value: unknown): void {
  if (value === null || value === undefined) return;
  if (typeof value !== 'string') c.add('mixName', MESSAGES.notString);
}

export function validateDeliveryNote(input: unknown): Problem[] {
  const c = newCollector();
  const root = checkRoot(c, input);
  if (root === null) return c.problems;
  const slips = listAt(c, root, 'slips', LIMITS.slips);
  const mixTable = listAt(c, root, 'mixTableValues', LIMITS.bins);
  const mixName = root['mixName'];
  if (typeof mixName === 'string' && mixName.length > LIMITS.mixNameChars) {
    c.add('mixName', `呼び方が長すぎます（${LIMITS.mixNameChars} 文字まで）。`);
  }
  if (c.problems.length > 0) return c.problems;
  checkMixName(c, mixName);
  if (typeof root['targetSlipKey'] !== 'string') c.add('targetSlipKey', MESSAGES.notString);
  checkSlips(c, slips);
  checkBins(
    c,
    mixTable,
    'mixTableValues',
    { category: true, decimalPlaces: true },
    (bin, field) => {
      checkDecimal(c, bin['tableUnitQuantity'], `${field}.tableUnitQuantity`, 'nonNegative', true);
    },
  );
  return c.problems;
}
