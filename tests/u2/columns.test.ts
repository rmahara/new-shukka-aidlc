import { describe, expect, it } from 'vitest';
import { assignColumns, type ColumnBin } from '../../src/calc/index.ts';
import { valueOf } from './support/builders.ts';

const cb = (binNumber: number, category: number, usedInMix = true): ColumnBin => ({
  binNumber,
  category,
  usedInMix,
});
const slots = (bins: ColumnBin[]) =>
  valueOf(assignColumns(bins)).placements.map((p) => `${p.category}-${p.slot}:${p.binNumber}`);

// 列の割り当て（BR22.1〜BR22.3、AC6.1.2）。
describe('assignColumns', () => {
  it('BR22.1: 細骨材が S1・S3 の配合で、動荷重だけの S2 は、③に入る（調査メモの例）', () => {
    expect(slots([cb(4, 4), cb(5, 4, false), cb(6, 4)])).toEqual(['4-1:4', '4-2:6', '4-3:5']);
  });

  it('BR22.1: 区分ごとの列数は 1・2・1・3・3・3（合計 13 列）で、全部入る', () => {
    const bins = [
      cb(1, 1),
      cb(2, 2),
      cb(3, 2),
      cb(4, 3),
      cb(5, 4),
      cb(6, 4),
      cb(7, 4),
      cb(8, 5),
      cb(9, 5),
      cb(10, 5),
      cb(11, 6),
      cb(12, 6),
      cb(13, 6),
    ];
    const result = valueOf(assignColumns(bins));
    expect(result.placements).toHaveLength(13);
    expect(result.unplaced).toEqual([]);
  });

  it('BR22.2: 列数を超えたビンは、unplaced に理由つきで入る（失敗にしない）', () => {
    const result = valueOf(
      assignColumns([cb(1, 1), cb(2, 1), cb(3, 2), cb(4, 2), cb(5, 2), cb(6, 3), cb(7, 3)]),
    );
    expect(result.placements.map((p) => p.binNumber)).toEqual([1, 3, 4, 6]);
    expect(result.unplaced).toEqual([
      { binNumber: 2, reason: '列数を超えています' },
      { binNumber: 5, reason: '列数を超えています' },
      { binNumber: 7, reason: '列数を超えています' },
    ]);
  });

  it('BR22.1: 配合のビンが先（ビン番号順）、動荷重だけのビンが後（ビン番号順）', () => {
    expect(slots([cb(7, 6, false), cb(8, 6), cb(9, 6, false)])).toEqual([
      '6-1:8',
      '6-2:7',
      '6-3:9',
    ]);
  });

  it('配合のビンが列数を超えると、動荷重だけのビンが押し出される', () => {
    const result = valueOf(assignColumns([cb(1, 4), cb(2, 4), cb(3, 4), cb(4, 4, false)]));
    expect(result.unplaced.map((u) => u.binNumber)).toEqual([4]);
  });

  it('結果は区分・列の順で、入力の並びを入れ替えても同じ（BR20.6）', () => {
    const bins = [cb(5, 4), cb(2, 2), cb(1, 1), cb(4, 4, false), cb(3, 2)];
    const forward = valueOf(assignColumns(bins));
    expect(valueOf(assignColumns([...bins].reverse()))).toEqual(forward);
    expect(slots(bins)).toEqual(['1-1:1', '2-1:2', '2-2:3', '4-1:5', '4-2:4']);
  });

  it('ビンがなくても、空の結果を返す', () => {
    expect(valueOf(assignColumns([]))).toEqual({ placements: [], unplaced: [] });
  });
});
