import { beforeEach, describe, expect, it } from 'vitest';
import { binInput, countRows, mixInput, seedBins, seedMix } from '../support/builders.ts';
import { registerAll, setupModule, testGuard } from '../support/moduleSetup.ts';
import type { ModuleSetup } from '../support/moduleSetup.ts';

let s: ModuleSetup;

beforeEach(() => {
  s = setupModule();
});

const createBin = (n: number, overrides: Record<string, unknown> = {}) =>
  s.master.bins.create(binInput(n, overrides) as never);

describe('計量ビンの登録（BR14.1〜BR14.3）', () => {
  it('登録でき、一覧はビン番号順', () => {
    createBin(3);
    createBin(1, { category: 1, binSymbol: 'C1' });
    expect(s.master.bins.list().value?.map((b) => b.binNumber)).toEqual([1, 3]);
  });

  it('使用の既定は「使用する」', () => {
    const result = s.master.bins.create({
      binNumber: 1,
      category: 4,
      materialName: 'テスト材料',
      binSymbol: 'S1',
      decimalPlaces: 0,
    });
    expect(result.value?.isInUse).toBe(true);
  });

  it('登録済みのビン番号は duplicate', () => {
    createBin(1);
    const result = createBin(1, { binSymbol: 'S9' });
    expect(result.errors[0]).toMatchObject({
      kind: 'duplicate',
      field: 'binNumber',
      details: { existing: 1 },
    });
  });

  it('ビン記号は、大文字小文字を同一視して duplicate', () => {
    createBin(1, { binSymbol: 'Ab1' });
    const result = createBin(2, { binSymbol: 'aB1' });
    expect(result.errors[0]).toMatchObject({
      kind: 'duplicate',
      field: 'binSymbol',
      message: 'ビン記号 Ab1 はほかのビンで使われています。',
    });
    expect(countRows(s.db, 'bins')).toBe(1);
  });

  it('誤りは欄ごとにすべて集める', () => {
    const result = s.master.bins.create({
      binNumber: 14,
      category: 9,
      materialName: '',
      binSymbol: 'ABCDEF',
      decimalPlaces: 7,
    });
    expect(result.errors.map((e) => e.field)).toEqual([
      'binNumber',
      'category',
      'decimalPlaces',
      'materialName',
      'binSymbol',
    ]);
    expect(countRows(s.db, 'bins')).toBe(0);
  });

  it('区分の上限を超えると conflict（セメントは 1 つまで）。文は列の数を知らせる', () => {
    createBin(1, { category: 1, binSymbol: 'C1' });
    const result = createBin(2, { category: 1, binSymbol: 'C2' });
    expect(result.errors[0]).toMatchObject({
      kind: 'conflict',
      message:
        'セメントのビンは 1 つまでです（帳票のセメントの列が 1 列のため）。使わなくなったビンを削除するか、ほかの材料区分にしてから登録してください。',
    });
    expect(countRows(s.db, 'bins')).toBe(1);
  });

  it('上限には、使用を外したビンも数える', () => {
    createBin(1, { category: 1, binSymbol: 'C1', isInUse: false });
    expect(createBin(2, { category: 1, binSymbol: 'C2' }).errors[0]?.kind).toBe('conflict');
  });

  it.each([
    [1, 1],
    [2, 2],
    [3, 1],
    [4, 3],
    [5, 3],
    [6, 3],
  ])('区分 %i の上限は %i', (category, limit) => {
    for (let i = 1; i <= limit; i += 1) {
      expect(createBin(i, { category, binSymbol: `B${i}` }).ok).toBe(true);
    }
    expect(createBin(limit + 1, { category, binSymbol: 'BX' }).errors[0]?.kind).toBe('conflict');
  });
});

describe('計量ビンの修正', () => {
  it('識別子（ビン番号）は宛先の値を使い、ほかの項目を更新する', () => {
    createBin(1);
    const result = s.master.bins.update(
      1,
      binInput(9, { materialName: '更新後', decimalPlaces: 2 }) as never,
    );
    expect(result).toMatchObject({
      ok: true,
      value: { binNumber: 1, materialName: '更新後', decimalPlaces: 2 },
    });
  });

  it('対象がなければ not_found', () => {
    expect(s.master.bins.update(5, binInput(5) as never).errors[0]?.kind).toBe('not_found');
  });

  it('自分のビン記号・自分の区分は、重複・上限に数えない', () => {
    createBin(1, { category: 1, binSymbol: 'C1' });
    expect(s.master.bins.update(1, binInput(1, { category: 1, binSymbol: 'c1' }) as never).ok).toBe(
      true,
    );
  });

  it('ほかのビンのビン記号に変えると duplicate', () => {
    createBin(1);
    createBin(2);
    expect(s.master.bins.update(2, binInput(2, { binSymbol: 's1' }) as never).errors[0]?.kind).toBe(
      'duplicate',
    );
  });

  it('上限のある区分に変えると conflict', () => {
    createBin(1, { category: 1, binSymbol: 'C1' });
    createBin(2);
    expect(s.master.bins.update(2, binInput(2, { category: 1 }) as never).errors[0]?.kind).toBe(
      'conflict',
    );
  });
});

describe('小数桁を減らす警告（BR14.5）', () => {
  beforeEach(() => {
    seedBins(s.master, [
      binInput(3, { decimalPlaces: 2 }),
      binInput(4, { binSymbol: 'S2', decimalPlaces: 2 }),
    ]);
  });

  it('配合表単位量で使われているビンの小数桁を減らすと、成功に警告が付く', () => {
    s.master.mixes.create(
      mixInput({
        lines: [{ binNumber: 3, unitQuantity: '1.5', tableUnitQuantity: '1.5' }],
      }) as never,
    );
    const result = s.master.bins.update(3, binInput(3, { decimalPlaces: 1 }) as never);
    expect(result.ok).toBe(true);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      kind: 'bin_decimal_reduced',
      field: 'decimalPlaces',
      details: { byUsedBy: [{ usedBy: '配合表', count: 1 }] },
    });
    expect(s.master.reference.getBins([3]).value?.[0]?.decimalPlaces).toBe(1);
  });

  it('使われていないビンには、警告を付けない', () => {
    const result = s.master.bins.update(
      4,
      binInput(4, { binSymbol: 'S2', decimalPlaces: 0 }) as never,
    );
    expect(result).toMatchObject({ ok: true, warnings: [] });
  });

  it('小数桁を減らさない変更・増やす変更には、警告を付けない', () => {
    s.master.mixes.create(
      mixInput({
        lines: [{ binNumber: 3, unitQuantity: '1.5', tableUnitQuantity: '1.5' }],
      }) as never,
    );
    expect(
      s.master.bins.update(3, binInput(3, { decimalPlaces: 2, materialName: '変更' }) as never)
        .warnings,
    ).toEqual([]);
    expect(s.master.bins.update(3, binInput(3, { decimalPlaces: 4 }) as never).warnings).toEqual(
      [],
    );
  });

  it('出荷予定・出荷実績だけで使われているビンには、警告を付けない（旧システムと同じ）', () => {
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => [
        { usedBy: '出荷予定', count: 3 },
        { usedBy: '出荷実績', count: 1 },
      ]),
      ['Bin'],
    );
    expect(
      s.master.bins.update(4, binInput(4, { binSymbol: 'S2', decimalPlaces: 0 }) as never).warnings,
    ).toEqual([]);
  });

  it('動荷重で使われているときは警告が付く。件数は動荷重を先に並べる', () => {
    registerAll(
      s.guard,
      testGuard(s.db, 'u6', [], () => [{ usedBy: '動荷重', count: 2 }]),
      ['Bin'],
    );
    const result = s.master.bins.update(
      4,
      binInput(4, { binSymbol: 'S2', decimalPlaces: 0 }) as never,
    );
    expect(result.warnings[0]?.details).toEqual({ byUsedBy: [{ usedBy: '動荷重', count: 2 }] });
  });
});

describe('計量ビンの削除（BR14.4）', () => {
  it('使われていなければ削除できる', () => {
    createBin(1);
    expect(s.master.bins.delete(1).ok).toBe(true);
    expect(countRows(s.db, 'bins')).toBe(0);
  });

  it('対象がなければ not_found', () => {
    expect(s.master.bins.delete(1).errors[0]?.kind).toBe('not_found');
  });

  it('配合表単位量で使われていれば in_use（配合表・件数つき。使用を外す案内つき）', () => {
    seedBins(s.master);
    seedMix(s.master);
    const result = s.master.bins.delete(3);
    expect(result.errors[0]).toMatchObject({
      kind: 'in_use',
      message:
        'この計量ビンは配合表（1 件）で使われているため、削除できません。使わなくなったビンは『使用する』を外して登録してください。',
      details: { byUsedBy: [{ usedBy: '配合表', count: 1 }] },
    });
    expect(countRows(s.db, 'bins')).toBe(7);
  });

  it('使用を外したビンの行が残っているだけのときは、配合を保存し直す案内を足す', () => {
    seedBins(s.master);
    seedMix(s.master);
    s.master.bins.update(3, binInput(3, { binSymbol: 'S1', isInUse: false }) as never);
    const result = s.master.bins.delete(3);
    expect(result.errors[0]?.message).toContain('その配合を開いて、保存し直してください。');
    expect(result.errors[0]?.details).toMatchObject({ total: 1 });
  });

  it('配合を保存し直して行が消えれば、削除できる', () => {
    seedBins(s.master);
    seedMix(s.master);
    s.master.bins.update(3, binInput(3, { binSymbol: 'S1', isInUse: false }) as never);
    const saved = s.master.mixes.update('M001', mixInput({ lines: [] }) as never);
    expect(saved.ok).toBe(true);
    expect(s.master.bins.delete(3).ok).toBe(true);
  });

  it('動荷重・出荷実績・出荷予定・配合表の優先度で、先頭の種類から文を作る', () => {
    seedBins(s.master);
    seedMix(s.master);
    registerAll(
      s.guard,
      testGuard(s.db, 'u6', [], () => [
        { usedBy: '出荷予定', count: 5 },
        { usedBy: '動荷重', count: 2 },
        { usedBy: '出荷実績', count: 1 },
      ]),
      ['Bin'],
    );
    const result = s.master.bins.delete(3);
    expect(result.errors[0]?.message).toMatch(/^この計量ビンは動荷重（2 件）で使われているため/);
    expect(result.errors[0]?.details).toMatchObject({
      total: 9,
      byUsedBy: [
        { usedBy: '動荷重', count: 2 },
        { usedBy: '出荷実績', count: 1 },
        { usedBy: '出荷予定', count: 5 },
        { usedBy: '配合表', count: 1 },
      ],
    });
  });

  it('見張りは、取引の中で呼ばれる', () => {
    createBin(1);
    const guard = testGuard(s.db, 'u6', [], () => []);
    registerAll(s.guard, guard, ['Bin']);
    s.master.bins.update(1, binInput(1) as never);
    s.master.bins.delete(1);
    expect(guard.inTransaction).toEqual([true, true]);
  });
});

describe('使用状況の読み出し', () => {
  it('ビンの使用状況は、配合表の件数を返す。対象がなければ not_found', () => {
    seedBins(s.master);
    seedMix(s.master);
    expect(s.master.bins.usage(3).value).toEqual({
      total: 1,
      byUsedBy: [{ usedBy: '配合表', count: 1 }],
    });
    expect(s.master.bins.usage(1).value).toEqual({ total: 0, byUsedBy: [] });
    expect(s.master.bins.usage(13).errors[0]?.kind).toBe('not_found');
  });
});
