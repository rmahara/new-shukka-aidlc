import { describe, expect, it } from 'vitest';
import {
  assignColumns,
  computeBackward,
  computeDeliveryNoteItems,
  computeForward,
  judge,
  reflectMixUnitQuantities,
  type BinSpec,
} from '../../../src/calc/index.ts';

// NFR9.1: 1 伝票（ビン 13 個・バッチ 50 件）の計算が平均 20 ミリ秒以内、36 伝票の合計が 1 秒以内。
// 目標は 2026-12-10 に本人の判断で 5 ミリ秒・0.2 秒から見直した。ほかのテストと同時に動かさない（vitest.config.ts の timing の実行）。
const CATEGORIES = [1, 2, 2, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6];
const BATCH_COUNT = 50;
const REPEAT = 1000;
const SLIPS = 36;
const PER_SLIP_LIMIT_MS = 20;
const TOTAL_LIMIT_MS = 1000;

const specs: BinSpec[] = CATEGORIES.map((category, i) => ({
  binNumber: i + 1,
  category,
  decimalPlaces: i % 3 === 0 ? 0 : 1,
}));
const value = (i: number): string => `${100 + i * 17}.${i % 10}${(i * 7) % 10}`;

/** 1 伝票の帳票の計算一式（反映・列・順算 50 回・判定・逆算・納入書）。 */
function computeOneSlip(): number {
  const reflected = reflectMixUnitQuantities({
    bins: specs.map((s, i) => ({ ...s, ratio: null, unitQuantity: value(i) })),
  });
  const columns = assignColumns(specs.map((s) => ({ ...s, usedInMix: true })));
  const bins = specs.map((s, i) => ({
    ...s,
    instructionValue: value(i),
    surfaceWaterRate: s.category === 4 || s.category === 5 ? '2.5' : null,
  }));
  let okCount = 0;
  for (let batch = 0; batch < BATCH_COUNT; batch += 1) {
    const forward = computeForward({ bins, volumeSurcharge: '1.015', batchVolume: '1.5' });
    okCount += forward.ok ? 1 : 0;
  }
  const judged = judge({
    bins: specs.map((s, i) => ({
      ...s,
      settingTotal: value(i),
      measuredTotal: value(i + 1),
    })),
    quantity: '30',
    volumeSurcharge: '1.015',
    criteria: {
      thresholds: { 1: '2', 2: '2', 3: '1', 4: '2', 5: '2', 6: '2' },
      differenceDigits: 1,
    },
  });
  const backward = computeBackward({
    bins: specs,
    batches: Array.from({ length: BATCH_COUNT }, () => ({
      batchVolume: '1.5',
      measured: specs.map((s, i) => ({
        binNumber: s.binNumber,
        value: value(i),
        surfaceWaterRate: s.category === 4 || s.category === 5 ? '2.5' : null,
      })),
    })),
    volumeSurcharge: '1.015',
  });
  const delivery = computeDeliveryNoteItems({
    targetSlipKey: 'S1',
    slips: [
      { slipKey: 'S1', quantity: '4.00', departureTime: '08:00', runningCount: 1 },
      { slipKey: 'S2', quantity: '3.50', departureTime: '08:30', runningCount: 2 },
    ],
    mixName: '普通 21-15-20 N',
    mixTableValues: specs.map((s, i) => ({
      binNumber: s.binNumber,
      category: s.category,
      tableUnitQuantity: value(i),
      decimalPlaces: s.decimalPlaces,
    })),
  });
  return okCount + [reflected, columns, judged, backward, delivery].filter((r) => r.ok).length;
}

// カバレッジの計測（v8）は計算を 2〜3 倍遅くするため、計測付きの実行（npm run check）では測らない。
// 測るときは `npx vitest run --project timing tests/u2/timing`。
const COVERAGE_ON = Boolean(
  (globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } })
    .__vitest_worker__?.config?.coverage?.enabled,
);

describe.skipIf(COVERAGE_ON)('性能（NFR9.1）', () => {
  it('1 伝票の計算は、1000 回の平均で 20 ミリ秒以内', () => {
    expect(computeOneSlip()).toBe(BATCH_COUNT + 5); // 全部成功する入力であること
    const start = performance.now();
    for (let i = 0; i < REPEAT; i += 1) computeOneSlip();
    const average = (performance.now() - start) / REPEAT;
    expect(average).toBeLessThanOrEqual(PER_SLIP_LIMIT_MS);
  });

  it('36 伝票の合計は 1 秒以内', () => {
    const start = performance.now();
    for (let i = 0; i < SLIPS; i += 1) computeOneSlip();
    expect(performance.now() - start).toBeLessThanOrEqual(TOTAL_LIMIT_MS);
  });
});
