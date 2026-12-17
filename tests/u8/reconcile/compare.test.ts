import { describe, expect, it } from 'vitest';
import type { DeliveryNote, SlipSheet } from '../../../src/shared/report.ts';
import { compare, flattenDeliveryNote } from '../../../tools/reconcile/compare.ts';
import { slipKeyId } from '../../../tools/reconcile/truthSchema.ts';
import { SMALL_KEY, smallTruth } from '../support/handTruth.ts';

// 帳票の最小の偽物（比べに使う項目だけ）。

function sheet(rows: { kind: string; batchNo: number | null; cells: string[] }[]): SlipSheet {
  return {
    ...SMALL_KEY,
    header: [],
    columns: [],
    batchTimes: [],
    rows,
    pages: [],
  } as unknown as SlipSheet;
}

function note(partial: Record<string, unknown>): DeliveryNote {
  return {
    ...SMALL_KEY,
    mixTable: [{ columnName: 'セメント', valueText: '300' }],
    remarks: ['備考1', ''],
    ...partial,
  } as unknown as DeliveryNote;
}

const ID = slipKeyId(SMALL_KEY);

function unitTruth() {
  return { ...smallTruth(), deliveryNotes: [] };
}

function matchingSheet(): SlipSheet {
  const truth = smallTruth();
  return sheet(truth.unitWeighing[0]!.rows.map((r) => ({ ...r, cells: [...r.cells] })));
}

describe('compare: 文字の完全一致', () => {
  it('同じ文字なら一致（前後の空白は除く）', () => {
    const truth = unitTruth();
    const result = compare({
      truth,
      unitSlips: new Map([[ID, matchingSheet()]]),
      notes: new Map(),
    });
    expect(result.differences).toEqual([]);
    expect(result.valuesCompared).toBe(20);
    expect(result.matched).toBe(20);
  });

  it('3.3 と 3.30 は、数としては同じでも、差になる（数に直して比べない）', () => {
    const base = smallTruth();
    const truth = {
      ...base,
      deliveryNotes: [{ key: SMALL_KEY, items: { volumeText: '3.3' } }],
      unitWeighing: [],
    };
    const result = compare({
      truth,
      unitSlips: new Map(),
      notes: new Map([[ID, note({ volumeText: '3.30' })]]),
    });
    expect(result.differences).toHaveLength(1);
    expect(result.differences[0]).toMatchObject({
      kind: 'mismatch',
      item: 'volumeText',
      expected: '3.3',
      actual: '3.30',
    });
  });

  it('新システム側の前後の空白は除いて比べる（値は加工しない）', () => {
    const base = smallTruth();
    const truth = {
      ...base,
      deliveryNotes: [{ key: SMALL_KEY, items: { vehicleNumber: 'テスト車1' } }],
      unitWeighing: [],
    };
    const result = compare({
      truth,
      unitSlips: new Map(),
      notes: new Map([[ID, note({ vehicleNumber: ' テスト車1 ' })]]),
    });
    expect(result.differences).toEqual([]);
  });

  it('1 つのセルの違いが、行の種類・バッチ番号・列つきの差になる', () => {
    const wrong = matchingSheet();
    const row = wrong.rows.find((r) => r.kind === 'measuredValue' && r.batchNo === 2)!;
    const cells = [...row.cells];
    cells[2] = '1799.01';
    const rows = wrong.rows.map((r) => (r === row ? { ...r, cells } : r));
    const result = compare({
      truth: unitTruth(),
      unitSlips: new Map([[ID, { ...wrong, rows }]]),
      notes: new Map(),
    });
    expect(result.differences).toEqual([
      {
        ...SMALL_KEY,
        report: 'unit-weighing',
        item: 'measuredValue[2]',
        batchNo: 2,
        expected: '1799.00',
        actual: '1799.01',
        kind: 'mismatch',
      },
    ]);
  });
});

describe('compare: 欠け', () => {
  it('帳票が作れなかった伝票は、missing-in-new の差と、比べられなかった数になる', () => {
    const result = compare({ truth: smallTruth(), unitSlips: new Map(), notes: new Map() });
    expect(result.differences.map((d) => d.kind)).toEqual(['missing-in-new', 'missing-in-new']);
    expect(result.missingInNew).toBe(2);
    expect(result.slipIdsCompared.size).toBe(0);
  });

  it('帳票にない行（控えにある行）は、missing-in-new', () => {
    const partial = sheet([
      { kind: 'planValue', batchNo: null, cells: ['300', '165.5', '800.00', '1000.250', '3.2000'] },
    ]);
    const result = compare({
      truth: unitTruth(),
      unitSlips: new Map([[ID, partial]]),
      notes: new Map(),
    });
    expect(
      result.differences.filter((d) => d.kind === 'missing-in-new').map((d) => d.item),
    ).toEqual(['measuredValue', 'measuredValue', 'measuredTotal']);
  });

  it('控えが全部（complete）のとき、帳票にだけある行は missing-in-truth。そうでなければ差にしない', () => {
    const extra = matchingSheet();
    const withExtra = {
      ...extra,
      rows: [...extra.rows, { kind: 'verdict', batchNo: null, cells: ['合格'] }],
    } as SlipSheet;
    const base = unitTruth();
    const slip = base.unitWeighing[0]!;
    const partialTruth = compare({
      truth: base,
      unitSlips: new Map([[ID, withExtra]]),
      notes: new Map(),
    });
    expect(partialTruth.differences).toEqual([]);
    const completeTruth = compare({
      truth: { ...base, unitWeighing: [{ ...slip, complete: true }] },
      unitSlips: new Map([[ID, withExtra]]),
      notes: new Map(),
    });
    expect(completeTruth.differences.map((d) => d.kind)).toEqual(['missing-in-truth']);
  });

  it('セルの数が違うときは、セルの数の差になる', () => {
    const short = sheet(
      smallTruth().unitWeighing[0]!.rows.map((r) => ({ ...r, cells: r.cells.slice(0, 4) })),
    );
    const result = compare({
      truth: unitTruth(),
      unitSlips: new Map([[ID, short]]),
      notes: new Map(),
    });
    expect(result.differences.filter((d) => d.item.endsWith('#cells'))).toHaveLength(4);
  });
});

describe('compare: 納入書の項目の平らな表', () => {
  it('配合表と備考が、項目名で引ける', () => {
    const flat = flattenDeliveryNote(note({ vehicleNumber: 'テスト車1' }));
    expect(flat['mixTable.セメント']).toBe('300');
    expect(flat['remarks.1']).toBe('備考1');
    expect(flat['vehicleNumber']).toBe('テスト車1');
  });
});
