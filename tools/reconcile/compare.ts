import type { DeliveryNote, SlipSheet } from '../../src/shared/report.ts';
import type { Difference, DifferenceKind } from '../common/summary.ts';
import { slipKeyId } from './truthSchema.ts';
import type { Truth, TruthSlipKey } from './truthSchema.ts';

// 値の比べ方。前後の空白を除いた文字の完全一致で、数に直さない（`3.3` と `3.30` は差。NFR7.52）。
// 表記の違いの吸収は、正解データの読み込み時の notation.ts だけ。新システム側の値は加工しない（NFR7.58）。

export interface CompareInput {
  readonly truth: Truth;
  readonly unitSlips: ReadonlyMap<string, SlipSheet>;
  readonly notes: ReadonlyMap<string, DeliveryNote>;
}

export interface CompareResult {
  readonly valuesCompared: number;
  readonly matched: number;
  readonly differences: readonly Difference[];
  /** 帳票と突き合わせられた、正解データの伝票。 */
  readonly slipIdsCompared: ReadonlySet<string>;
  /** 帳票が作れなかった（応答に現れない）、正解データの伝票の数。 */
  readonly missingInNew: number;
}

/** 納入書を、項目名 → 文字の表にする（`mixTable.<列名>`・`remarks.1` を含む）。 */
export function flattenDeliveryNote(note: DeliveryNote): Record<string, string> {
  const flat: Record<string, string> = {
    noText: note.noText,
    deliveryDateText: note.deliveryDateText,
    addressee: note.addressee,
    companyFactoryName: note.companyFactoryName,
    siteName: note.siteName,
    vehicleNumber: note.vehicleNumber,
    departureTime: note.departureTime,
    volumeText: note.volumeText,
    cumulativeText: note.cumulativeText,
    concreteTypeSymbol: note.concreteTypeSymbol,
    designStrengthText: note.designStrengthText,
    slumpText: note.slumpText,
    maxSizeText: note.maxSizeText,
    cementTypeSymbol: note.cementTypeSymbol,
    waterCementRatioText: note.waterCementRatioText,
    waterBinderRatioText: note.waterBinderRatioText,
    fineAggregateRatioText: note.fineAggregateRatioText,
    sludgeSolidRatioText: note.sludgeSolidRatioText,
  };
  for (const cell of note.mixTable) flat['mixTable.' + cell.columnName] = cell.valueText;
  note.remarks.forEach((line, i) => {
    flat['remarks.' + String(i + 1)] = line;
  });
  return flat;
}

class Collector {
  valuesCompared = 0;
  matched = 0;
  readonly differences: Difference[] = [];

  add(
    key: TruthSlipKey,
    report: Difference['report'],
    item: string,
    batchNo: number | null,
    expected: string,
    actual: string | undefined,
    missing: DifferenceKind | null = null,
  ): void {
    const kind: DifferenceKind | null = missing ?? (actual === undefined ? 'missing-in-new' : null);
    if (kind === null && actual !== undefined) {
      // 比べた値の数に数えるのは、両側に値があるものだけ（欠落は、比べていない）。
      this.valuesCompared += 1;
      if (actual.trim() === expected.trim()) {
        this.matched += 1;
        return;
      }
    }
    this.differences.push({
      ...key,
      report,
      item,
      batchNo,
      expected,
      actual: actual ?? '',
      kind: kind ?? 'mismatch',
    });
  }
}

function compareNotes(input: CompareInput, c: Collector, seen: Set<string>): number {
  let missing = 0;
  for (const truthNote of input.truth.deliveryNotes) {
    const id = slipKeyId(truthNote.key);
    const actual = input.notes.get(id);
    if (actual === undefined) {
      missing += 1;
      c.add(truthNote.key, 'delivery-note', '*', null, '', undefined);
      continue;
    }
    seen.add(id);
    const flat = flattenDeliveryNote(actual);
    for (const [name, expected] of Object.entries(truthNote.items)) {
      c.add(truthNote.key, 'delivery-note', name, null, expected, flat[name]);
    }
    if (truthNote.complete !== true) continue;
    // 控えが全項目（complete）なら、帳票にだけある値のある項目は、控えの漏れとして差にする。
    for (const [name, value] of Object.entries(flat)) {
      if (value.trim() !== '' && !Object.hasOwn(truthNote.items, name)) {
        c.add(truthNote.key, 'delivery-note', name, null, '', value, 'missing-in-truth');
      }
    }
  }
  return missing;
}

/** 正解データの伝票のうち、項目が全部（すべての控えが `complete: true`）でない伝票の数。 */
export function partialSlipCount(truth: Truth): number {
  const complete = new Map<string, boolean>();
  const entries = [...truth.deliveryNotes, ...truth.unitWeighing];
  for (const entry of entries) {
    const id = slipKeyId(entry.key);
    complete.set(id, (complete.get(id) ?? true) && entry.complete === true);
  }
  return [...complete.values()].filter((isComplete) => !isComplete).length;
}

function compareSheet(
  key: TruthSlipKey,
  slip: Truth['unitWeighing'][number],
  sheet: SlipSheet,
  c: Collector,
): void {
  for (const row of slip.rows) {
    const actual = sheet.rows.find((r) => r.kind === row.kind && r.batchNo === row.batchNo);
    if (actual === undefined) {
      c.add(key, 'unit-weighing', row.kind, row.batchNo, '', undefined);
      continue;
    }
    if (actual.cells.length !== row.cells.length) {
      c.add(
        key,
        'unit-weighing',
        row.kind + '#cells',
        row.batchNo,
        String(row.cells.length),
        String(actual.cells.length),
      );
    }
    row.cells.forEach((expected, i) => {
      if (i < actual.cells.length) {
        c.add(
          key,
          'unit-weighing',
          row.kind + '[' + String(i) + ']',
          row.batchNo,
          expected,
          actual.cells[i],
        );
      }
    });
  }
  if (slip.complete !== true) return;
  for (const actual of sheet.rows) {
    if (!slip.rows.some((r) => r.kind === actual.kind && r.batchNo === actual.batchNo)) {
      c.add(key, 'unit-weighing', actual.kind, actual.batchNo, '', '', 'missing-in-truth');
    }
  }
}

function compareUnitSlips(input: CompareInput, c: Collector, seen: Set<string>): number {
  let missing = 0;
  for (const slip of input.truth.unitWeighing) {
    const id = slipKeyId(slip.key);
    const sheet = input.unitSlips.get(id);
    if (sheet === undefined) {
      missing += 1;
      c.add(slip.key, 'unit-weighing', '*', null, '', undefined);
      continue;
    }
    seen.add(id);
    compareSheet(slip.key, slip, sheet, c);
  }
  return missing;
}

export function compare(input: CompareInput): CompareResult {
  const c = new Collector();
  const seen = new Set<string>();
  const missingInNew = compareNotes(input, c, seen) + compareUnitSlips(input, c, seen);
  return {
    valuesCompared: c.valuesCompared,
    matched: c.matched,
    differences: c.differences,
    slipIdsCompared: seen,
    missingInNew,
  };
}
