import { describe, expect, it } from 'vitest';
import { ToolError } from '../../../tools/common/errors.ts';
import {
  checkCoverage,
  checkRecheck,
  checkTruth,
  MIN_SLIPS,
} from '../../../tools/reconcile/truthCheck.ts';
import { sampleVehicleTruth, smallTruth } from '../support/handTruth.ts';

function failureOf(run: () => unknown): ToolError {
  try {
    run();
  } catch (error: unknown) {
    if (error instanceof ToolError) return error;
    throw error;
  }
  throw new Error('失敗するはずの検算が成功した');
}

describe('truthCheck: 正解データの検算', () => {
  it('正しいデータは、検算を通る', () => {
    expect(() => checkTruth(smallTruth())).not.toThrow();
  });

  it('数に見える値の書式の誤り（桁区切りの残り）を見つける', () => {
    const truth = smallTruth();
    const note = truth.deliveryNotes[0]!;
    const bad = { ...truth, deliveryNotes: [{ ...note, items: { volumeText: '1,2.3' } }] };
    expect(failureOf(() => checkTruth(bad)).problems[0]).toMatchObject({ reason: 'shape' });
  });

  it('宣言した伝票の数・納入書の数の誤りを見つける', () => {
    const truth = smallTruth();
    const error = failureOf(() =>
      checkTruth({
        ...truth,
        declared: { deliveryNotes: 2, unitWeighingSlips: 2, unitWeighingRows: 4 },
      }),
    );
    expect(error.problems.map((p) => p.column)).toEqual([
      'declared.deliveryNotes',
      'declared.unitWeighingSlips',
    ]);
  });

  it('合計の行がない組は、誤記（検算できない）として見つける', () => {
    const truth = smallTruth();
    const slip = truth.unitWeighing[0]!;
    const rows = slip.rows.filter((r) => r.kind !== 'measuredTotal');
    const bad = {
      ...truth,
      declared: { ...truth.declared, unitWeighingRows: 3 },
      unitWeighing: [{ ...slip, rows }],
    };
    expect(failureOf(() => checkTruth(bad)).problems[0]).toMatchObject({ reason: 'mismatch' });
  });
});

describe('truthCheck: 網羅（伝票の数・小数桁）', () => {
  it(`DB の伝票が ${String(MIN_SLIPS)} 以上なら、控えも ${String(MIN_SLIPS)} 伝票以上が要る`, () => {
    const error = failureOf(() => checkCoverage(sampleVehicleTruth(MIN_SLIPS - 1), 36, [0]));
    expect(error.exitCode).toBe(3);
    expect(checkCoverage(sampleVehicleTruth(MIN_SLIPS), 36, [0]).slips).toBe(MIN_SLIPS);
  });

  it('DB の伝票が少ないときは、全件でよい', () => {
    expect(checkCoverage(smallTruth(), 1, [0, 1, 2, 3, 4]).uncoveredDecimalPlaces).toEqual([]);
  });

  it('控えにない小数桁は、失敗にせず、要約に出すために返す', () => {
    const truth = smallTruth();
    const slip = truth.unitWeighing[0]!;
    const narrow = { ...truth, unitWeighing: [{ ...slip, decimalPlaces: [0, 1] }] };
    expect(checkCoverage(narrow, 1, [0, 1, 2, 4]).uncoveredDecimalPlaces).toEqual([2, 4]);
  });
});

describe('truthCheck: 2 つ目の控えとの突き合わせ', () => {
  it('同じ内容なら通り、1 文字違えば、データの失敗（3）', () => {
    expect(() => checkRecheck(smallTruth(), smallTruth())).not.toThrow();
    const other = smallTruth();
    const note = other.deliveryNotes[0]!;
    const changed = {
      ...other,
      deliveryNotes: [{ ...note, items: { ...note.items, vehicleNumber: 'テスト車2' } }],
    };
    const error = failureOf(() => checkRecheck(smallTruth(), changed));
    expect(error.problems[0]).toMatchObject({ table: 'truth-recheck', reason: 'mismatch' });
  });
});
