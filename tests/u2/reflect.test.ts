import { describe, expect, it } from 'vitest';
import { reflectMixUnitQuantities, type ReflectBin } from '../../src/calc/index.ts';
import { problemsOf, rb, valueOf } from './support/builders.ts';

const reflect = (bins: ReflectBin[]) =>
  valueOf(reflectMixUnitQuantities({ bins })).tableUnitQuantities.map((r) => r.tableUnitQuantity);

// 配合表単位量への反映（BR21.1〜BR21.7、AC2.2.2〜AC2.2.4）。正解は手計算。
describe('reflectMixUnitQuantities', () => {
  it('BR21.6: 843 を 40/35/25 で配分すると 337・295・211（調査メモの例）', () => {
    const out = reflect([
      rb(4, 4, 0, '40', '843'),
      rb(5, 4, 0, '35', null),
      rb(6, 4, 0, '25', null),
    ]);
    expect(out).toEqual(['337', '295', '211']);
  });

  it('BR21.6: 100.3 を 50/50 で配分すると 50.2 と 50.1（0 から遠ざかる向きの丸め）', () => {
    const out = reflect([rb(4, 4, 1, '50', '100.3'), rb(5, 4, 1, '50', null)]);
    expect(out).toEqual(['50.2', '50.1']);
  });

  it('BR21.6: 最後の比率ビンは丸めず、ビンの桁より小数が多くなることがある', () => {
    const out = reflect([rb(4, 4, 0, '50', '10.5'), rb(5, 4, 0, '50', null)]);
    expect(out).toEqual(['5', '5.5']);
  });

  it('BR21.6: 33.3 + 33.3 + 33.4 ＝ 100 は通る（10 進の厳密な比較）', () => {
    const out = reflect([
      rb(4, 4, 1, '33.3', '100'),
      rb(5, 4, 1, '33.3', null),
      rb(6, 4, 1, '33.4', null),
    ]);
    expect(out).toEqual(['33.3', '33.3', '33.4']);
  });

  it('BR21.1: 全ビンの単位量が空欄なら、比率が不正でも、全部空欄（失敗にしない）', () => {
    const result = reflectMixUnitQuantities({
      bins: [rb(4, 4, 0, '10', null), rb(5, 4, 0, '10', null), rb(1, 1, 0, null, null)],
    });
    expect(valueOf(result).tableUnitQuantities.map((r) => r.tableUnitQuantity)).toEqual([
      null,
      null,
      null,
    ]);
  });

  it('BR21.2: 区分に比率がなければ、単位量をそのまま写す（丸めない。空欄は空欄）', () => {
    const out = reflect([
      rb(1, 1, 0, null, '350.55'),
      rb(2, 2, 1, null, null),
      rb(3, 3, 0, null, '165'),
    ]);
    expect(out).toEqual(['350.55', null, '165']);
  });

  it('BR21.3: 比率があって単位量が全部空欄の区分は空欄（比率の合計は見ない）', () => {
    const out = reflect([
      rb(1, 1, 0, null, '350'),
      rb(4, 4, 0, '10', null),
      rb(5, 4, 0, '20', null),
    ]);
    expect(out).toEqual(['350', null, null]);
  });

  it('BR21.4: 比率の合計が 100 でなければ失敗（区分と合計を、固定の文で示す）', () => {
    const failed = problemsOf(
      reflectMixUnitQuantities({
        bins: [rb(4, 4, 0, '50', '843'), rb(5, 4, 0, '40', null)],
      }),
    );
    expect(failed).toEqual([
      {
        field: 'category 4',
        message: '細骨材の比率の合計が 100 になっていません（合計 90）。比率を直してください。',
      },
    ]);
  });

  it('BR21.4: 複数の区分が誤りなら、すべて集める', () => {
    const two = problemsOf(
      reflectMixUnitQuantities({
        bins: [
          rb(4, 4, 0, '50', '800'),
          rb(5, 4, 0, '40', null),
          rb(6, 5, 0, '10', '900'),
          rb(7, 5, 0, '20', null),
        ],
      }),
    );
    expect(two.map((p) => p.field)).toEqual(['category 4', 'category 5']);
  });

  it('BR21.5・BR21.7: 合計は比率のないビンの単位量も含み、比率のないビンは空欄になる', () => {
    const out = reflect([
      rb(4, 4, 0, '60', '100'),
      rb(5, 4, 0, '40', null),
      rb(6, 4, 0, null, '50'),
    ]);
    expect(out).toEqual(['90', '60', null]);
  });

  it('区分ごとに独立して反映する', () => {
    const out = reflect([
      rb(1, 1, 0, null, '300'),
      rb(4, 4, 0, '50', '500'),
      rb(5, 4, 0, '50', null),
      rb(7, 5, 1, '100', '1000.5'),
    ]);
    expect(out).toEqual(['300', '250', '250', '1000.5']);
  });

  it('有効数字 28 桁に近い値の足し算（合計 gokei）が、正確である', () => {
    const out = reflect([
      rb(1, 4, 3, '100', '1234567890123456789012345.678'),
      rb(2, 4, 3, null, '1'),
    ]);
    expect(out).toEqual(['1234567890123456789012346.678', null]);
  });

  it('指数表記にならない（小さい値・大きい値）', () => {
    expect(reflect([rb(1, 1, 4, null, '0.0000001')])).toEqual(['0.0000001']);
    expect(reflect([rb(1, 1, 0, null, `1${'0'.repeat(20)}`)])).toEqual([`1${'0'.repeat(20)}`]);
  });

  it('結果はビン番号の順で、入力の並びを入れ替えても同じ（BR20.6）', () => {
    const bins = [rb(6, 4, 0, '25', null), rb(4, 4, 0, '40', '843'), rb(5, 4, 0, '35', null)];
    const result = valueOf(reflectMixUnitQuantities({ bins }));
    expect(result.tableUnitQuantities.map((r) => r.binNumber)).toEqual([4, 5, 6]);
    expect(valueOf(reflectMixUnitQuantities({ bins: [...bins].reverse() }))).toEqual(result);
  });

  it('入力を書き換えず、続けて呼んでも同じ結果', () => {
    const bins = Object.freeze([
      Object.freeze(rb(4, 4, 0, '40', '843')),
      Object.freeze(rb(5, 4, 0, '60', null)),
    ]);
    const first = reflectMixUnitQuantities({ bins });
    expect(reflectMixUnitQuantities({ bins })).toEqual(first);
    expect(bins[0]?.unitQuantity).toBe('843');
  });
});
