import { describe, expect, it } from 'vitest';
import { judge, type JudgeBin, type JudgeCriteria } from '../../src/calc/index.ts';
import { criteria, jb, valueOf } from './support/builders.ts';

const run = (
  bins: JudgeBin[],
  quantity: string | null,
  volumeSurcharge: string | null,
  c: JudgeCriteria = criteria(),
) => valueOf(judge({ bins, quantity, volumeSurcharge, criteria: c }));

// 判定（BR24.1〜BR24.5、AC6.1.4）。正解は手計算。
describe('judge', () => {
  it('BR24.2: 〔A〕〔B〕は、合計 ÷（製造量 × 容積割増）を KETA+1 桁に丸める', () => {
    const result = run([jb(1, 1, 0, '3600', '3630')], '10', '1.2');
    expect(result.perBin[0]).toMatchObject({ a: '300.0', b: '302.5' });
  });

  it('BR24.4・BR24.5: 差は ±基準に入れば合格、外れれば不合格', () => {
    const c = criteria({ 1: '2', 3: '5' }, 1);
    const result = run([jb(1, 1, 0, '3000', '3030'), jb(2, 3, 0, '1600', '1700')], '10', '1', c);
    // セメント: (303 − 300) ÷ 300 × 100 ＝ 1.0 → 合格。水: (170 − 160) ÷ 160 × 100 ＝ 6.25 → 6.3 → 不合格
    expect(result.perBin[0]).toMatchObject({ differencePercent: '1.0', passed: true });
    expect(result.perBin[1]).toMatchObject({ differencePercent: '6.3', passed: false });
  });

  it('BR24.5: 境界は合格（差が基準ちょうど）。マイナス側も同じ', () => {
    const c = criteria({ 6: '2' }, 1);
    const upper = run([jb(1, 6, 0, '1000', '1020')], '10', '1', c);
    expect(upper.perBin[0]).toMatchObject({ differencePercent: '2.0', passed: true });
    const lower = run([jb(1, 6, 0, '1000', '980')], '10', '1', c);
    expect(lower.perBin[0]).toMatchObject({ differencePercent: '-2.0', passed: true });
    const over = run([jb(1, 6, 0, '1000', '1021')], '10', '1', c);
    expect(over.perBin[0]).toMatchObject({ differencePercent: '2.1', passed: false });
  });

  it('BR24.5: 基準が未指定（0）のときは、差が 0 のときだけ合格。判定なしにはしない', () => {
    const same = run([jb(1, 1, 0, '3000', '3000')], '10', '1');
    expect(same.perBin[0]).toMatchObject({ differencePercent: '0.0', passed: true });
    const off = run([jb(1, 1, 0, '3000', '3010')], '10', '1');
    expect(off.perBin[0]).toMatchObject({ differencePercent: '0.3', passed: false });
  });

  it('BR24.4: 差が丸めで −0 になるときは 0 と書き、基準 0 で合格', () => {
    const result = run([jb(1, 1, 0, '10000', '9999')], '10', '1');
    expect(result.perBin[0]).toMatchObject({
      a: '1000.0',
      b: '999.9',
      differencePercent: '0.0',
      passed: true,
    });
  });

  it('BR24.4: 差の桁は 0〜2（桁 0 では 6.25 → 6、桁 2 では 6.25）', () => {
    const bins = [jb(2, 3, 0, '1600', '1700')];
    expect(run(bins, '10', '1', criteria({ 3: '9' }, 0)).perBin[0]?.differencePercent).toBe('6');
    expect(run(bins, '10', '1', criteria({ 3: '9' }, 2)).perBin[0]?.differencePercent).toBe('6.25');
  });

  it('BR24.3: 骨材の計は、丸めた後のビンの値の合計。骨材のビン個別は、差・合否を持たない', () => {
    const c = criteria({ 4: '2' }, 1);
    const result = run([jb(4, 4, 0, '4000', '4100'), jb(5, 4, 0, '4001.4', '4052')], '10', '1', c);
    expect(result.perBin.map((r) => [r.a, r.b, r.differencePercent, r.passed])).toEqual([
      ['400.0', '410.0', null, null],
      ['400.1', '405.2', null, null],
    ]);
    // 丸めた後の合計: a ＝ 400.0 ＋ 400.1 ＝ 800.1、b ＝ 410.0 ＋ 405.2 ＝ 815.2（丸める前の合計 800.14 ではない）
    // 差 ＝ (815.2 − 800.1) ÷ 800.1 × 100 ＝ 1.887… → 1.9 → 基準 2 で合格
    expect(result.aggregates[0]).toEqual({
      category: 4,
      a: '800.1',
      b: '815.2',
      differencePercent: '1.9',
      passed: true,
    });
  });

  it('骨材の計: ビンがなければ空欄（判定なし）。細骨材計と粗骨材計は別々', () => {
    const result = run([jb(7, 5, 0, '5000', '5000')], '10', '1');
    expect(result.aggregates[0]).toEqual({
      category: 4,
      a: null,
      b: null,
      differencePercent: null,
      passed: null,
    });
    expect(result.aggregates[1]).toMatchObject({
      category: 5,
      // 計の a・b は丸めた値の合計で、末尾の 0 を足さずに書く（表示は formatDecimal）
      a: '500',
      b: '500',
      differencePercent: '0.0',
      passed: true,
    });
  });

  it('BR24.1: 製造量・容積割増が空欄・0・マイナスなら、全部空欄（失敗にしない）', () => {
    const bins = [jb(1, 1, 0, '3000', '3030'), jb(4, 4, 0, '1', '1')];
    for (const [q, w] of [
      [null, '1'],
      ['0', '1'],
      ['10', null],
      ['10', '0'],
      ['-1', '1'],
    ] as const) {
      const result = run(bins, q, w);
      expect(result.perBin.every((r) => r.a === null && r.b === null && r.passed === null)).toBe(
        true,
      );
      expect(result.aggregates.every((r) => r.a === null && r.passed === null)).toBe(true);
    }
  });

  it('BR24.4: 〔A〕が 0 のとき、〔B〕が空欄のとき、合計が空欄のときは、差・合否が空欄', () => {
    const result = run(
      [jb(1, 1, 0, '0', '5'), jb(2, 3, 0, '1600', null), jb(3, 6, 0, null, '10')],
      '10',
      '1',
    );
    expect(result.perBin[0]).toMatchObject({
      a: '0.0',
      b: '0.5',
      differencePercent: null,
      passed: null,
    });
    expect(result.perBin[1]).toMatchObject({
      a: '160.0',
      b: null,
      differencePercent: null,
      passed: null,
    });
    expect(result.perBin[2]).toMatchObject({
      a: null,
      b: '1.0',
      differencePercent: null,
      passed: null,
    });
  });

  it('結果はビン番号の順で、入力の並びを入れ替えても同じ（BR20.6）', () => {
    const bins = [
      jb(5, 4, 0, '4001.4', '4052'),
      jb(1, 1, 0, '3000', '3030'),
      jb(4, 4, 0, '4000', '4100'),
    ];
    const first = run(bins, '10', '1');
    expect(first.perBin.map((r) => r.binNumber)).toEqual([1, 4, 5]);
    expect(run([...bins].reverse(), '10', '1')).toEqual(first);
  });
});
