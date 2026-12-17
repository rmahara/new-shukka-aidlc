import { describe, expect, it } from 'vitest';
import {
  computeBackward,
  type BackwardBatch,
  type BackwardResult,
  type BinSpec,
} from '../../src/calc/index.ts';
import { valueOf } from './support/builders.ts';

const spec = (binNumber: number, category: number, decimalPlaces: number): BinSpec => ({
  binNumber,
  category,
  decimalPlaces,
});
const batch = (
  batchVolume: string | null,
  ...measured: [number, string | null, (string | null)?][]
): BackwardBatch => ({
  batchVolume,
  measured: measured.map(([binNumber, value, surfaceWaterRate]) => ({
    binNumber,
    value,
    surfaceWaterRate: surfaceWaterRate ?? null,
  })),
});
const run = (
  bins: BinSpec[],
  batches: BackwardBatch[],
  volumeSurcharge: string | null = '1',
): BackwardResult => valueOf(computeBackward({ bins, batches, volumeSurcharge }));

const w = (result: BackwardResult) =>
  Object.fromEntries(result.backwardMixValues.map((r) => [r.binNumber, r.backwardMixValue]));

// 逆算（BR25.1〜BR25.3、AC6.1.5）。正解は手計算。
describe('computeBackward', () => {
  const bins = [spec(1, 1, 0), spec(2, 3, 0), spec(3, 4, 0)];

  it('BR25.1・BR25.3: 計量値を練量で割り、表面水を戻す（骨材は割り戻し、水は足す）', () => {
    const result = run(bins, [batch('2', [1, '600'], [2, '268'], [3, '1632', '2'])]);
    const [perBatch] = result.perBatch;
    // 細骨材: q ＝ 816、補正後 ＝ 816 ÷ 1.02 ＝ 800（−16）。水: q ＝ 134、補正後 ＝ 134 ＋ 16 ＝ 150（＋16）
    expect(perBatch?.perBin).toEqual([
      {
        binNumber: 1,
        capacityChanged: '300',
        surfaceWaterCorrection: null,
        surfaceWaterCorrected: null,
        rounded: '300',
        volumeGuaranteed: '300',
        roundedGuaranteed: '300',
      },
      {
        binNumber: 2,
        capacityChanged: '134',
        surfaceWaterCorrection: '16',
        surfaceWaterCorrected: '150',
        rounded: '150',
        volumeGuaranteed: '150',
        roundedGuaranteed: '150',
      },
      {
        binNumber: 3,
        capacityChanged: '816',
        surfaceWaterCorrection: '-16',
        surfaceWaterCorrected: '800',
        rounded: '800',
        volumeGuaranteed: '800',
        roundedGuaranteed: '800',
      },
    ]);
    expect(w(result)).toEqual({ 1: '300', 2: '150', 3: '800' });
  });

  it('BR25.1: バッチを練量で加重して平均し、KETA で丸める（0 から遠ざかる向き）', () => {
    // v ＝ 10.0（練量 1）と 10.2（練量 3）。w ＝ Round((10.0 × 1 ＋ 10.2 × 3) ÷ 4, 1) ＝ Round(10.15, 1) ＝ 10.2
    const result = run([spec(1, 1, 1)], [batch('1', [1, '10.0']), batch('3', [1, '30.6'])]);
    expect(result.perBatch.map((b) => b.perBin[0]?.roundedGuaranteed)).toEqual(['10.0', '10.2']);
    expect(w(result)).toEqual({ 1: '10.2' });
    expect(result.perBatch.map((b) => b.batchIndex)).toEqual([0, 1]);
  });

  it('BR25.1: t は補正後（なければ q）を KETA で丸め、u ＝ t ÷ W、v ＝ Round(u, KETA)', () => {
    // q ＝ 10.04 → t ＝ 10.0。W ＝ 3 → u ＝ 3.333…（28 桁）、v ＝ 3.3
    const result = run([spec(1, 1, 1)], [batch('1', [1, '10.04'])], '3');
    expect(result.perBatch[0]?.perBin[0]).toEqual({
      binNumber: 1,
      capacityChanged: '10.04',
      surfaceWaterCorrection: null,
      surfaceWaterCorrected: null,
      rounded: '10.0',
      volumeGuaranteed: '3.333333333333333333333333333',
      roundedGuaranteed: '3.3',
    });
    expect(w(result)).toEqual({ 1: '3.3' });
  });

  it('BR25.2: 容積割増が空欄・0・マイナスなら、u・v・w だけが空欄（q・r・t は作る）', () => {
    for (const surcharge of [null, '0', '-1']) {
      const result = run(bins, [batch('2', [2, '268'], [3, '1632', '2'])], surcharge);
      expect(result.perBatch[0]?.perBin[1]).toEqual({
        binNumber: 2,
        capacityChanged: '134',
        surfaceWaterCorrection: '16',
        surfaceWaterCorrected: '150',
        rounded: '150',
        volumeGuaranteed: null,
        roundedGuaranteed: null,
      });
      expect(w(result)).toEqual({ 1: null, 2: null, 3: null });
    }
  });

  it('BR25.2: 練量が空欄・0・マイナスのバッチは、全部空欄で、w の計算に入れない', () => {
    for (const n of [null, '0', '-1']) {
      const result = run([spec(1, 1, 1)], [batch('1', [1, '10.0']), batch(n, [1, '99.9'])]);
      expect(result.perBatch[1]?.perBin[0]).toEqual({
        binNumber: 1,
        capacityChanged: null,
        surfaceWaterCorrection: null,
        surfaceWaterCorrected: null,
        rounded: null,
        volumeGuaranteed: null,
        roundedGuaranteed: null,
      });
      expect(w(result)).toEqual({ 1: '10.0' });
    }
  });

  it('BR25.1: 計量値が空欄・計量値の行がないバッチは、そのビンの w に入れない。値が 1 つもなければ空欄', () => {
    const two = [spec(1, 1, 1), spec(2, 1, 1)];
    const result = run(two, [batch('1', [1, null]), batch('2', [1, '20.0'])]);
    expect(result.perBatch[0]?.perBin[0]?.capacityChanged).toBeNull();
    expect(w(result)).toEqual({ 1: '10.0', 2: null });
  });

  it('BR20.3: 0 の計量値は、空欄とは別（0 として計算する）', () => {
    const result = run([spec(1, 1, 1)], [batch('1', [1, '0'])]);
    expect(result.perBatch[0]?.perBin[0]).toMatchObject({ capacityChanged: '0', rounded: '0.0' });
    expect(w(result)).toEqual({ 1: '0.0' });
  });

  it('BR25.3: 表面水率が空欄の骨材は 0 として扱い、水は戻し量 0 で補正値 0', () => {
    const result = run(bins, [batch('1', [2, '150'], [3, '800'])]);
    expect(result.perBatch[0]?.perBin[1]).toMatchObject({
      surfaceWaterCorrection: '0',
      rounded: '150',
    });
    expect(result.perBatch[0]?.perBin[2]).toMatchObject({
      surfaceWaterCorrection: '0',
      surfaceWaterCorrected: '800',
    });
  });

  it('BR25.3: 計量値のない骨材は、水へ戻す量に入らない', () => {
    const result = run(bins, [batch('1', [2, '100'], [3, null, '5'])]);
    expect(result.perBatch[0]?.perBin[1]).toMatchObject({ surfaceWaterCorrected: '100' });
  });

  it('BR20.6: ビンの並びを入れ替えても、結果は同じ（ビン番号順）', () => {
    const batches = [batch('2', [1, '600'], [2, '268'], [3, '1632', '2'])];
    const first = run(bins, batches);
    expect(run([...bins].reverse(), batches)).toEqual(first);
  });

  it('BR20.6: バッチの並びを入れ替えても、ビンごとの w は同じ', () => {
    const batches = [batch('1', [1, '10.0']), batch('3', [1, '30.6']), batch('2', [1, '21.0'])];
    expect(w(run([spec(1, 1, 1)], [...batches].reverse()))).toEqual(
      w(run([spec(1, 1, 1)], batches)),
    );
  });

  it('入力を書き換えず、続けて呼んでも同じ結果', () => {
    const batches = Object.freeze([batch('2', [1, '600'])]);
    const first = run(bins, batches as BackwardBatch[]);
    expect(run(bins, batches as BackwardBatch[])).toEqual(first);
  });
});
