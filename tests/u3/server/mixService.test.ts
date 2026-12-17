import { beforeEach, describe, expect, it } from 'vitest';
import {
  binInput,
  countRows,
  mixInput,
  reflectedFineLines,
  seedBins,
} from '../support/builders.ts';
import { registerAll, setupModule, testGuard } from '../support/moduleSetup.ts';
import type { ModuleSetup } from '../support/moduleSetup.ts';

let s: ModuleSetup;

beforeEach(() => {
  s = setupModule();
  seedBins(s.master);
});

const createMix = (overrides: Record<string, unknown> = {}) =>
  s.master.mixes.create(mixInput({ lines: reflectedFineLines(), ...overrides }) as never);
const updateMix = (number: string, overrides: Record<string, unknown> = {}) =>
  s.master.mixes.update(number, mixInput({ lines: reflectedFineLines(), ...overrides }) as never);
const tableValues = (number: string): Record<number, string | null> =>
  Object.fromEntries(
    (s.master.reference.getMix(number).value?.lines ?? []).map((l) => [
      l.binNumber,
      l.tableUnitQuantity,
    ]),
  );

describe('配合表単位量への反映（BR13.1。保存しない）', () => {
  const reflect = (lines: Record<string, unknown>[], mixNumber?: string) =>
    s.master.reflect.reflect({ lines, ...(mixNumber === undefined ? {} : { mixNumber }) } as never);

  it('細骨材 3 ビンの比率 40/35/25・先頭の単位量 843 → 337・295・211', () => {
    const result = reflect([
      { binNumber: 3, ratio: '40', unitQuantity: '843' },
      { binNumber: 4, ratio: '35' },
      { binNumber: 5, ratio: '25' },
    ]);
    expect(
      result.value?.tableUnitQuantities.filter((q) => q.binNumber >= 3 && q.binNumber <= 5),
    ).toEqual([
      { binNumber: 3, tableUnitQuantity: '337' },
      { binNumber: 4, tableUnitQuantity: '295' },
      { binNumber: 5, tableUnitQuantity: '211' },
    ]);
    expect(countRows(s.db, 'mix_bin_lines')).toBe(0);
  });

  it('使用中のすべてのビンが結果に出る。単位量だけのビンは、そのまま写る', () => {
    const result = reflect([
      { binNumber: 1, unitQuantity: '300' },
      { binNumber: 2, unitQuantity: '165.5' },
    ]);
    expect(result.value?.tableUnitQuantities.map((q) => q.binNumber)).toEqual([
      1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(result.value?.tableUnitQuantities.slice(0, 2)).toEqual([
      { binNumber: 1, tableUnitQuantity: '300' },
      { binNumber: 2, tableUnitQuantity: '165.5' },
    ]);
  });

  it('全ビンの単位量が空欄なら、全部が空欄', () => {
    const result = reflect([{ binNumber: 3, ratio: '40' }]);
    expect(result.value?.tableUnitQuantities.every((q) => q.tableUnitQuantity === null)).toBe(true);
  });

  it('比率の合計が 100 でない区分は、invalid_input（u2 の problems がそのまま errors になる）', () => {
    const result = reflect([
      { binNumber: 3, ratio: '40', unitQuantity: '843' },
      { binNumber: 4, ratio: '35' },
      { binNumber: 5, ratio: '20' },
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors[0]).toMatchObject({ kind: 'invalid_input', field: 'category 4' });
    expect(result.errors[0]?.message).toContain('比率の合計が 100 になっていません');
  });

  it('33.3＋33.3＋33.4 は 100 ちょうどとして通る', () => {
    const result = reflect([
      { binNumber: 3, ratio: '33.3', unitQuantity: '300' },
      { binNumber: 4, ratio: '33.3' },
      { binNumber: 5, ratio: '33.4' },
    ]);
    expect(result.ok).toBe(true);
  });

  it('先頭の不要な 0（007）は直してから u2 に渡す', () => {
    const result = reflect([{ binNumber: 1, unitQuantity: '007' }]);
    expect(result.value?.tableUnitQuantities[0]).toEqual({ binNumber: 1, tableUnitQuantity: '7' });
  });

  it('使用中でないビン・重複したビンは、ビン番号つきの欄名の invalid_input', () => {
    s.master.bins.update(7, binInput(7, { category: 5, binSymbol: 'G2', isInUse: false }) as never);
    const result = reflect([{ binNumber: 7, ratio: '10' }, { binNumber: 3 }, { binNumber: 3 }]);
    expect(result.errors.map((e) => [e.kind, e.field])).toEqual([
      ['invalid_input', 'bins.7.binNumber'],
      ['invalid_input', 'bins.3.binNumber'],
    ]);
  });

  it('修正の画面からの反映（配合番号つき）では、保存済みと同じ単位量は小数桁を超えていても通る', () => {
    createMix({
      lines: [{ binNumber: 2, unitQuantity: '165.5', tableUnitQuantity: '165.5' }],
    });
    s.master.bins.update(
      2,
      binInput(2, { category: 3, binSymbol: 'W1', decimalPlaces: 0 }) as never,
    );
    const lines = [{ binNumber: 2, unitQuantity: '165.5' }];
    expect(reflect(lines).ok).toBe(false);
    expect(reflect(lines, 'M001').ok).toBe(true);
  });
});

describe('配合の登録（BR12.1・BR12.2・BR12.4）', () => {
  it('反映済みの値で登録でき、配合表単位量は全桁の文字で保存される', () => {
    const result = createMix();
    expect(result.ok).toBe(true);
    expect(tableValues('M001')).toEqual({ 3: '337', 4: '295', 5: '211' });
    expect(s.master.mixes.list().value?.[0]?.mix.volumeSurcharge).toBe('1.015');
  });

  it('反映していない（配合表単位量が合わない）と conflict。何も保存しない', () => {
    const lines = reflectedFineLines();
    lines[1] = { binNumber: 4, ratio: '35', unitQuantity: null, tableUnitQuantity: '300' };
    const result = createMix({ lines });
    expect(result.errors[0]).toMatchObject({
      kind: 'conflict',
      message: '配合表単位量に反映してから登録してください。',
    });
    expect(countRows(s.db, 'mixes')).toBe(0);
    expect(countRows(s.db, 'mix_bin_lines')).toBe(0);
  });

  it('配合表単位量が空欄のまま（反映していない）でも conflict', () => {
    const lines = reflectedFineLines().map((l) => ({ ...l, tableUnitQuantity: null }));
    expect(createMix({ lines }).errors[0]?.kind).toBe('conflict');
  });

  it('配合表単位量の比べ方は、10 進の数値の一致（337.0 は 337 と一致する）', () => {
    const lines = reflectedFineLines();
    lines[0] = { ...lines[0], tableUnitQuantity: '337.0' };
    expect(createMix({ lines }).ok).toBe(true);
    expect(tableValues('M001')[3]).toBe('337');
  });

  it('同じ配合番号は duplicate（大文字小文字を同一視）。新規の操作は更新にならない', () => {
    createMix();
    const again = createMix({ mixNumber: 'm001', mixName: '別の配合' });
    expect(again.errors[0]).toMatchObject({
      kind: 'duplicate',
      field: 'mixNumber',
      message:
        '配合番号 M001 はすでに登録されています。その配合を直すときは、一覧から選んでください。',
    });
    expect(s.master.reference.getMix('M001').value?.mix.mixName).toBe('テスト配合 A');
  });

  it('見出し・ビン別の値の誤りは、欄ごとにすべて集める', () => {
    const result = createMix({
      mixNumber: '',
      mixName: '',
      volumeSurcharge: '0',
      lines: [{ binNumber: 3, ratio: '0', unitQuantity: 'x' }],
    });
    expect(result.errors.map((e) => e.field)).toEqual([
      'mixNumber',
      'mixName',
      'volumeSurcharge',
      'bins.3.ratio',
      'bins.3.unitQuantity',
    ]);
    expect(countRows(s.db, 'mixes')).toBe(0);
  });

  it('反映の途中の失敗（比率の合計が 100 でない）は invalid_input', () => {
    const lines = reflectedFineLines();
    lines[2] = { binNumber: 5, ratio: '20', unitQuantity: null, tableUnitQuantity: '211' };
    expect(createMix({ lines }).errors[0]).toMatchObject({
      kind: 'invalid_input',
      field: 'category 4',
    });
  });

  it('すべて空欄の行は、作らない', () => {
    createMix({
      lines: [
        ...reflectedFineLines(),
        { binNumber: 6, ratio: null, unitQuantity: null, tableUnitQuantity: null },
      ],
    });
    expect(Object.keys(tableValues('M001'))).toEqual(['3', '4', '5']);
  });

  it('行のない配合（見出しだけ）も登録できる', () => {
    expect(createMix({ mixNumber: 'M002', lines: [] }).ok).toBe(true);
    expect(s.master.reference.getMix('M002').value?.lines).toEqual([]);
  });

  it('先頭の不要な 0 を直して保存する（容積割増 01.5 → 1.5、単位量 0843 → 843）', () => {
    const lines = reflectedFineLines();
    lines[0] = { ...lines[0], unitQuantity: '0843' };
    createMix({ volumeSurcharge: '01.5', lines });
    expect(s.master.reference.getMix('M001').value?.mix.volumeSurcharge).toBe('1.5');
    expect(s.master.reference.getMix('M001').value?.lines[0]?.unitQuantity).toBe('843');
  });
});

describe('配合の修正（BR10.4・BR12.2・BR12.4 のただし書き）', () => {
  beforeEach(() => {
    createMix();
  });

  it('見出しとビン別の値を更新できる（配合番号は宛先の値）', () => {
    const lines = [
      { binNumber: 3, ratio: '50', unitQuantity: '800', tableUnitQuantity: '400' },
      { binNumber: 4, ratio: '50', unitQuantity: null, tableUnitQuantity: '400' },
    ];
    const result = updateMix('m001', { mixNumber: 'M999', mixName: '更新後', lines });
    expect(result.ok).toBe(true);
    expect(result.value?.mix).toMatchObject({ mixNumber: 'M001', mixName: '更新後' });
    expect(tableValues('M001')).toEqual({ 3: '400', 4: '400' });
  });

  it('対象がなければ not_found', () => {
    expect(updateMix('M404').errors[0]?.kind).toBe('not_found');
  });

  it('比率・単位量を変え、反映していなければ conflict。保存済みは変わらない', () => {
    const lines = reflectedFineLines();
    lines[0] = { ...lines[0], unitQuantity: '900' };
    expect(updateMix('M001', { lines }).errors[0]?.kind).toBe('conflict');
    expect(tableValues('M001')).toEqual({ 3: '337', 4: '295', 5: '211' });
  });

  it('保存済みの比率・単位量と同じ入力なら、反映の検査をせず、保存済みの配合表単位量を残す', () => {
    const lines = reflectedFineLines().map((l) => ({ ...l, tableUnitQuantity: '999' }));
    const result = updateMix('M001', { mixName: '名前だけ変更', lines });
    expect(result.ok).toBe(true);
    expect(tableValues('M001')).toEqual({ 3: '337', 4: '295', 5: '211' });
    expect(s.master.reference.getMix('M001').value?.mix.mixName).toBe('名前だけ変更');
  });

  it('同じ入力でも、桁の書き方が違う（843.0）なら、数値の一致として扱う', () => {
    const lines = reflectedFineLines();
    lines[0] = { ...lines[0], unitQuantity: '843.0' };
    s.master.bins.update(3, binInput(3, { binSymbol: 'S1', decimalPlaces: 1 }) as never);
    expect(updateMix('M001', { lines }).ok).toBe(true);
    expect(tableValues('M001')[3]).toBe('337');
  });

  it('ビンの小数桁を減らしたあとも、保存済みの値のままなら、修正できる（誤りにしない）', () => {
    createMix({
      mixNumber: 'M002',
      lines: [{ binNumber: 2, unitQuantity: '165.5', tableUnitQuantity: '165.5' }],
    });
    s.master.bins.update(
      2,
      binInput(2, { category: 3, binSymbol: 'W1', decimalPlaces: 0 }) as never,
    );
    const result = updateMix('M002', {
      lines: [{ binNumber: 2, unitQuantity: '165.5', tableUnitQuantity: '165.5' }],
    });
    expect(result.ok).toBe(true);
    expect(s.master.reference.getMix('M002').value?.lines[0]?.tableUnitQuantity).toBe('165.5');
  });

  it('使用を外したビンの行は、配合を保存するときに消える（BR12.2・BR14.6）', () => {
    s.master.bins.update(5, binInput(5, { binSymbol: 'S3', isInUse: false }) as never);
    expect(Object.keys(tableValues('M001'))).toEqual(['3', '4', '5']);
    const lines = [
      { binNumber: 3, ratio: '60', unitQuantity: '500', tableUnitQuantity: '300' },
      { binNumber: 4, ratio: '40', unitQuantity: null, tableUnitQuantity: '200' },
    ];
    expect(updateMix('M001', { lines }).ok).toBe(true);
    expect(Object.keys(tableValues('M001'))).toEqual(['3', '4']);
  });

  it('使用に戻せば、行が残っている配合では、また出る', () => {
    s.master.bins.update(5, binInput(5, { binSymbol: 'S3', isInUse: false }) as never);
    s.master.bins.update(5, binInput(5, { binSymbol: 'S3', isInUse: true }) as never);
    expect(Object.keys(tableValues('M001'))).toEqual(['3', '4', '5']);
  });
});

describe('出荷実績がある配合の配合表単位量（BR12.5）', () => {
  const recordGuard = (count: number) =>
    testGuard(s.db, 'u4', [{ usedBy: '出荷実績', priority: 3 }], () => [
      { usedBy: '出荷実績', count },
    ]);

  beforeEach(() => {
    createMix();
  });

  it('登録済みの配合表単位量を空欄にして保存すると、in_use で拒否する', () => {
    registerAll(s.guard, recordGuard(3), ['Mix']);
    const lines = [{ binNumber: 3, ratio: null, unitQuantity: null, tableUnitQuantity: null }];
    const result = updateMix('M001', { lines });
    expect(result.errors[0]).toMatchObject({
      kind: 'in_use',
      message:
        '登録済みの配合表単位量を空欄にすると、その単位量は削除されます。この配合は出荷実績（3 件）で使われているため、配合表単位量を削除できません。',
    });
    expect(tableValues('M001')).toEqual({ 3: '337', 4: '295', 5: '211' });
  });

  it('出荷予定だけで使われている配合は、この制限を受けない', () => {
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [{ usedBy: '出荷予定', priority: 2 }], () => [
        { usedBy: '出荷予定', count: 2 },
      ]),
      ['Mix'],
    );
    expect(updateMix('M001', { lines: [] }).ok).toBe(true);
    expect(tableValues('M001')).toEqual({});
  });

  it('値を変えて反映し直す（空欄にしない）修正は、出荷実績があっても保存できる', () => {
    registerAll(s.guard, recordGuard(3), ['Mix']);
    const lines = [
      { binNumber: 3, ratio: '50', unitQuantity: '800', tableUnitQuantity: '400' },
      { binNumber: 4, ratio: '25', unitQuantity: null, tableUnitQuantity: '200' },
      { binNumber: 5, ratio: '25', unitQuantity: null, tableUnitQuantity: '200' },
    ];
    expect(updateMix('M001', { lines }).ok).toBe(true);
  });

  it('使用を外したビンの行が消えることは、この制限の対象にしない', () => {
    registerAll(s.guard, recordGuard(3), ['Mix']);
    s.master.bins.update(5, binInput(5, { binSymbol: 'S3', isInUse: false }) as never);
    const lines = [
      { binNumber: 3, ratio: '60', unitQuantity: '500', tableUnitQuantity: '300' },
      { binNumber: 4, ratio: '40', unitQuantity: null, tableUnitQuantity: '200' },
    ];
    expect(updateMix('M001', { lines }).ok).toBe(true);
  });

  it('登録（新規）には、この制限は掛からない', () => {
    registerAll(s.guard, recordGuard(3), ['Mix']);
    expect(createMix({ mixNumber: 'M002', lines: [] }).ok).toBe(true);
  });
});

describe('配合の削除（BR12.3）', () => {
  it('使われていなければ、ビン別の値と一緒に削除する', () => {
    createMix();
    expect(s.master.mixes.delete('m001').ok).toBe(true);
    expect(countRows(s.db, 'mixes')).toBe(0);
    expect(countRows(s.db, 'mix_bin_lines')).toBe(0);
  });

  it('対象がなければ not_found', () => {
    expect(s.master.mixes.delete('M404').errors[0]?.kind).toBe('not_found');
  });

  it('使用中なら、実績を先にした in_use。何も削除しない', () => {
    createMix();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => [
        { usedBy: '出荷予定', count: 5 },
        { usedBy: '出荷実績', count: 2 },
      ]),
      ['Mix'],
    );
    const result = s.master.mixes.delete('M001');
    expect(result.errors[0]).toMatchObject({
      kind: 'in_use',
      message: 'この配合は出荷実績（2 件）で使われているため、削除できません。',
    });
    expect(countRows(s.db, 'mixes')).toBe(1);
    expect(countRows(s.db, 'mix_bin_lines')).toBe(3);
  });

  it('使用状況を読める。対象がなければ not_found', () => {
    createMix();
    registerAll(
      s.guard,
      testGuard(s.db, 'u4', [], () => [{ usedBy: '出荷予定', count: 1 }]),
      ['Mix'],
    );
    expect(s.master.mixes.usage('m001').value).toEqual({
      total: 1,
      byUsedBy: [{ usedBy: '出荷予定', count: 1 }],
    });
    expect(s.master.mixes.usage('M404').errors[0]?.kind).toBe('not_found');
  });
});

describe('取引（NFR7.13・NFR7.14・NFR7.17）', () => {
  it('見張りは、保存・削除の取引の中で呼ばれる', () => {
    createMix();
    const guard = testGuard(s.db, 'u4', [{ usedBy: '出荷実績', priority: 3 }], () => []);
    registerAll(s.guard, guard, ['Mix']);
    updateMix('M001');
    s.master.mixes.delete('M001');
    expect(guard.inTransaction).toEqual([true, true]);
  });

  it('ビン別の値の保存の途中で失敗すると、見出しも残らない。そのあと同じ操作が成功する', () => {
    s.db.exec(
      "CREATE TRIGGER fail_line BEFORE INSERT ON mix_bin_lines BEGIN SELECT RAISE(ABORT, 'テスト施工 の値'); END",
    );
    expect(() => createMix()).toThrow('データの保存に失敗しました');
    expect(countRows(s.db, 'mixes')).toBe(0);
    expect(s.db.inTransaction).toBe(false);
    s.db.exec('DROP TRIGGER fail_line');
    expect(createMix().ok).toBe(true);
    expect(countRows(s.db, 'mix_bin_lines')).toBe(3);
  });

  it('修正の途中で失敗すると、見出しの変更も取り消される', () => {
    createMix();
    s.db.exec(
      "CREATE TRIGGER fail_line BEFORE INSERT ON mix_bin_lines BEGIN SELECT RAISE(ABORT, 'x'); END",
    );
    // 保存済みと同じ入力でも、ビン別の値は入れ替えるので、挿入で失敗する
    expect(() => updateMix('M001', { mixName: '変更したい名前' })).toThrow(
      'データの保存に失敗しました',
    );
    expect(s.master.reference.getMix('M001').value?.mix.mixName).toBe('テスト配合 A');
    expect(Object.keys(tableValues('M001'))).toEqual(['3', '4', '5']);
  });

  it('例外の message に、入力の値が入らない（StoreError）', () => {
    s.db.exec(
      "CREATE TRIGGER fail_line BEFORE INSERT ON mix_bin_lines BEGIN SELECT RAISE(ABORT, 'テスト施工 の値'); END",
    );
    try {
      createMix({ mixName: 'テスト会社名の値' });
      expect.unreachable();
    } catch (error: unknown) {
      const text = `${(error as Error).message}\n${(error as Error).stack ?? ''}`;
      expect(text).not.toContain('テスト施工');
      expect(text).not.toContain('テスト会社名の値');
      expect((error as Error).name).toBe('StoreError');
    }
  });
});
