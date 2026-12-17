import { describe, expect, it } from 'vitest';
import { computeForward, type ForwardBin, type ForwardResult } from '../../src/calc/index.ts';
import { fb, valueOf } from './support/builders.ts';

const run = (bins: ForwardBin[], volumeSurcharge: string | null, batchVolume: string | null) =>
  valueOf(computeForward({ bins, volumeSurcharge, batchVolume })).perBin;

const byBin = (rows: readonly ForwardResult[], binNumber: number): ForwardResult => {
  const row = rows.find((r) => r.binNumber === binNumber);
  if (row === undefined) throw new Error(`ビン ${binNumber} がない`);
  return row;
};

const ALL_BLANK = {
  volumeGuaranteed: null,
  rounded: null,
  surfaceWaterCorrection: null,
  surfaceWaterCorrected: null,
  capacityChanged: null,
  settingValue: null,
  settingUnitQuantity: null,
};

// 順算（BR23.1〜BR23.5、AC6.1.3）。正解は手計算。
describe('computeForward', () => {
  it('BR23.3: 指示値 173.0 × 容積割増 1.015 → 容積保証 175.595、丸め 175.6（調査メモの例）', () => {
    const [row] = run([fb(1, 1, 1, '173.0')], '1.015', '1');
    expect(row).toMatchObject({
      binNumber: 1,
      volumeGuaranteed: '175.595',
      rounded: '175.6',
      surfaceWaterCorrection: null,
      surfaceWaterCorrected: null,
      capacityChanged: '175.6',
      settingValue: '175.6',
    });
  });

  it('BR23.4・BR23.5: 表面水の補正（骨材は足し、水は骨材の表面水量の合計を引く）', () => {
    const rows = run(
      [fb(1, 1, 0, '300'), fb(2, 3, 0, '160'), fb(3, 4, 0, '800', '2'), fb(4, 5, 0, '1000', '1')],
      '1',
      '2',
    );
    expect(byBin(rows, 1)).toEqual({
      binNumber: 1,
      volumeGuaranteed: '300',
      rounded: '300',
      surfaceWaterCorrection: null,
      surfaceWaterCorrected: null,
      capacityChanged: '600',
      settingValue: '600',
      settingUnitQuantity: '300',
    });
    // 水: 160 − (16 + 10) ＝ 134。補正値 h ＝ −26
    expect(byBin(rows, 2)).toEqual({
      binNumber: 2,
      volumeGuaranteed: '160',
      rounded: '160',
      surfaceWaterCorrection: '-26',
      surfaceWaterCorrected: '134',
      capacityChanged: '268',
      settingValue: '268',
      settingUnitQuantity: '134',
    });
    // 細骨材: 800 × 1.02 ＝ 816。補正値 ＋16
    expect(byBin(rows, 3)).toMatchObject({
      surfaceWaterCorrection: '16',
      surfaceWaterCorrected: '816',
      capacityChanged: '1632',
      settingUnitQuantity: '816',
    });
    expect(byBin(rows, 4)).toMatchObject({
      surfaceWaterCorrection: '10',
      surfaceWaterCorrected: '1010',
      capacityChanged: '2020',
      settingUnitQuantity: '1010',
    });
  });

  it('BR23.4: 表面水率が空欄の骨材は 0 として扱う（補正値 0）', () => {
    const rows = run([fb(3, 4, 0, '800', null), fb(2, 3, 0, '160')], '1', '1');
    expect(byBin(rows, 3)).toMatchObject({
      surfaceWaterCorrected: '800',
      surfaceWaterCorrection: '0',
    });
    expect(byBin(rows, 2)).toMatchObject({
      surfaceWaterCorrected: '160',
      surfaceWaterCorrection: '0',
    });
  });

  it('BR23.1: 容積割増が空欄・0・マイナスなら、全部空欄（失敗にしない）', () => {
    for (const w of [null, '0', '-1']) {
      const rows = run([fb(1, 1, 1, '173.0'), fb(2, 3, 0, '160')], w, '1');
      expect(rows).toEqual([
        { binNumber: 1, ...ALL_BLANK },
        { binNumber: 2, ...ALL_BLANK },
      ]);
    }
  });

  it('BR23.2: 練量が空欄・0・マイナスなら、容量変更・設定値・設定値単位量だけ空欄', () => {
    for (const n of [null, '0', '-2']) {
      const [row] = run([fb(1, 1, 1, '173.0')], '1.015', n);
      expect(row).toEqual({
        binNumber: 1,
        volumeGuaranteed: '175.595',
        rounded: '175.6',
        surfaceWaterCorrection: null,
        surfaceWaterCorrected: null,
        capacityChanged: null,
        settingValue: null,
        settingUnitQuantity: null,
      });
    }
  });

  it('BR23.2: 練量が 0 以下でも、水の補正（h・i）は作る', () => {
    const rows = run([fb(2, 3, 0, '160'), fb(3, 4, 0, '800', '2')], '1', '0');
    expect(byBin(rows, 2)).toMatchObject({ surfaceWaterCorrected: '144', capacityChanged: null });
  });

  it('BR23.3: 指示値が空欄のビンは、全部空欄。0 は空欄とは別（0 は計算する）', () => {
    const rows = run([fb(1, 1, 1, null), fb(2, 2, 1, '0')], '1.5', '2');
    expect(byBin(rows, 1)).toEqual({ binNumber: 1, ...ALL_BLANK });
    expect(byBin(rows, 2)).toMatchObject({
      rounded: '0.0',
      settingValue: '0.0',
      capacityChanged: '0',
    });
  });

  it('BR23.4: 指示値が空欄の骨材は、水から引く表面水量に入らない', () => {
    const rows = run(
      [fb(2, 3, 0, '160'), fb(3, 4, 0, null, '5'), fb(4, 5, 0, '1000', '1')],
      '1',
      '1',
    );
    expect(byBin(rows, 2)).toMatchObject({ surfaceWaterCorrected: '150' });
  });

  it('BR20.2: 丸めは 0 から遠ざかる向き（1.005 → 1.01）で、丸め f の桁は固定桁', () => {
    const [row] = run([fb(1, 1, 2, '1.005')], '1', '1');
    expect(row).toMatchObject({ volumeGuaranteed: '1.005', rounded: '1.01' });
    expect(byBin(run([fb(2, 1, 1, '180')], '1', '1'), 2).rounded).toBe('180.0');
  });

  it('BR23.5: 設定値 k は j を丸めた値。設定値単位量 m は k ÷ n ÷ W', () => {
    const [row] = run([fb(1, 1, 1, '100')], '1.25', '0.5');
    expect(row).toMatchObject({
      rounded: '125.0',
      capacityChanged: '62.5',
      settingValue: '62.5',
      settingUnitQuantity: '100',
    });
  });

  it('割り切れない割り算は、有効数字 28 桁で、丸める前に早めに丸めない', () => {
    // j ＝ 10 × 0.33 ＝ 3.3、k ＝ Round(3.3, 0) ＝ 3、m ＝ 3 ÷ 0.33 ＝ 9.0909…（28 桁。最後の桁は繰り上がる）
    const [row] = run([fb(1, 1, 0, '10')], '1', '0.33');
    expect(row?.capacityChanged).toBe('3.3');
    expect(row?.settingValue).toBe('3');
    expect(row?.settingUnitQuantity).toBe('9.090909090909090909090909091');
  });

  it('有効数字 28 桁に近い値の掛け算が、正確である', () => {
    const [row] = run([fb(1, 1, 3, '1234567890123456789012345.678')], '2', '1');
    expect(row).toMatchObject({
      volumeGuaranteed: '2469135780246913578024691.356',
      rounded: '2469135780246913578024691.356',
    });
  });

  it('28 桁を超える積は、有効数字 28 桁に丸まる（旧システムとの差は u8 の突き合わせで確かめる）', () => {
    const [row] = run([fb(1, 1, 0, '9'.repeat(28))], '1.5', null);
    expect(row?.volumeGuaranteed).toBe('15000000000000000000000000000');
  });

  it('結果はビン番号の順で、入力の並びを入れ替えても同じ（BR20.6）', () => {
    const bins = [
      fb(4, 5, 0, '1000', '1'),
      fb(2, 3, 0, '160'),
      fb(3, 4, 0, '800', '2'),
      fb(1, 1, 0, '300'),
    ];
    const first = run(bins, '1', '2');
    expect(first.map((r) => r.binNumber)).toEqual([1, 2, 3, 4]);
    expect(run([...bins].reverse(), '1', '2')).toEqual(first);
  });

  it('入力を書き換えず、続けて呼んでも同じ結果', () => {
    const bins = Object.freeze([Object.freeze(fb(1, 1, 1, '173.0'))]);
    const first = run(bins as ForwardBin[], '1.015', '1');
    expect(run(bins as ForwardBin[], '1.015', '1')).toEqual(first);
  });
});
