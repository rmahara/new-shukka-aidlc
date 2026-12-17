import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  binInput,
  contractInput,
  mixInput,
  reflectedFineLines,
  seedBins,
  seedMix,
} from '../support/builders.ts';
import { call, createMasterHarness, resetMasterData } from '../support/harness.ts';
import type { MasterHarness } from '../support/harness.ts';
import { testGuard } from '../support/moduleSetup.ts';

let h: MasterHarness;

beforeAll(async () => {
  h = await createMasterHarness();
});

beforeEach(() => {
  resetMasterData(h.db);
});

const kinds = (body: { errors: { kind: string }[] }): string[] => body.errors.map((e) => e.kind);

describe('契約の操作（GET・POST・PUT・DELETE /api/contracts）', () => {
  it('登録 → 一覧 → 修正 → 削除の通しで、成功は 200 で Result の形', async () => {
    const created = await call(h, 'POST', '/api/contracts', 'admin', contractInput());
    expect(created.status).toBe(200);
    expect(created.body).toMatchObject({
      ok: true,
      errors: [],
      warnings: [],
      value: { contractCode: 'C0001' },
    });

    const list = await call(h, 'GET', '/api/contracts', 'user');
    expect(list.status).toBe(200);
    expect(list.body.value.map((c: { contractCode: string }) => c.contractCode)).toEqual(['C0001']);

    const updated = await call(
      h,
      'PUT',
      '/api/contracts/c0001',
      'admin',
      contractInput({ siteName: '更新後の現場' }),
    );
    expect(updated.status).toBe(200);
    expect(updated.body.value).toMatchObject({ contractCode: 'C0001', siteName: '更新後の現場' });

    const deleted = await call(h, 'DELETE', '/api/contracts/C0001');
    expect(deleted).toMatchObject({ status: 200, body: { ok: true, value: null } });
    expect((await call(h, 'GET', '/api/contracts')).body.value).toEqual([]);
  });

  it('入力の誤りは 400（欄ごとにすべて）', async () => {
    const result = await call(
      h,
      'POST',
      '/api/contracts',
      'admin',
      contractInput({ contractCode: '', siteName: '' }),
    );
    expect(result.status).toBe(400);
    expect(result.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'contractCode',
      'siteName',
    ]);
  });

  it('同じ値の登録を 2 回続けると、2 回目は 409 の duplicate（NFR2.2）', async () => {
    expect((await call(h, 'POST', '/api/contracts', 'admin', contractInput())).status).toBe(200);
    const second = await call(
      h,
      'POST',
      '/api/contracts',
      'admin',
      contractInput({ contractCode: 'c0001' }),
    );
    expect(second.status).toBe(409);
    expect(kinds(second.body)).toEqual(['duplicate']);
    expect(second.body.errors[0].details).toEqual({ existing: 'C0001' });
  });

  it('削除済みの対象の修正・削除は 404（NFR2.3）', async () => {
    await call(h, 'POST', '/api/contracts', 'admin', contractInput());
    await call(h, 'DELETE', '/api/contracts/C0001');
    expect((await call(h, 'PUT', '/api/contracts/C0001', 'admin', contractInput())).status).toBe(
      404,
    );
    expect((await call(h, 'DELETE', '/api/contracts/C0001')).status).toBe(404);
  });

  it('使用中の契約の削除は 409 の in_use。件数が details に入る', async () => {
    await call(h, 'POST', '/api/contracts', 'admin', contractInput());
    const guard = testGuard(h.db, 'u4', [], () => [{ usedBy: '出荷実績', count: 2 }]);
    h.guard.register('Contract', guard.guard);
    const result = await call(h, 'DELETE', '/api/contracts/C0001');
    expect(result.status).toBe(409);
    expect(result.body.errors[0]).toMatchObject({
      kind: 'in_use',
      message: 'この契約は出荷実績（2 件）で使われているため、削除できません。',
      details: { total: 2 },
    });
    expect(guard.inTransaction).toEqual([true]);
  });
});

describe('配合の操作（/api/mixes）', () => {
  beforeEach(() => seedBins(h.master));

  it('反映 → 登録 → 一覧 → 修正 → 削除の通し', async () => {
    const reflected = await call(h, 'POST', '/api/mixes/reflect', 'admin', {
      lines: [
        { binNumber: 3, ratio: '40', unitQuantity: '843' },
        { binNumber: 4, ratio: '35' },
        { binNumber: 5, ratio: '25' },
      ],
    });
    expect(reflected.status).toBe(200);
    expect(reflected.body.value.tableUnitQuantities.slice(2, 5)).toEqual([
      { binNumber: 3, tableUnitQuantity: '337' },
      { binNumber: 4, tableUnitQuantity: '295' },
      { binNumber: 5, tableUnitQuantity: '211' },
    ]);
    expect((await call(h, 'GET', '/api/mixes')).body.value).toEqual([]);

    const created = await call(
      h,
      'POST',
      '/api/mixes',
      'admin',
      mixInput({ lines: reflectedFineLines() }),
    );
    expect(created.status).toBe(200);
    expect(
      created.body.value.lines.map((l: { tableUnitQuantity: string }) => l.tableUnitQuantity),
    ).toEqual(['337', '295', '211']);

    const list = await call(h, 'GET', '/api/mixes', 'user');
    expect(list.body.value[0].mix.mixNumber).toBe('M001');
    expect(list.body.value[0].lines).toHaveLength(3);

    const updated = await call(
      h,
      'PUT',
      '/api/mixes/m001',
      'admin',
      mixInput({ mixName: '更新後', lines: reflectedFineLines() }),
    );
    expect(updated.status).toBe(200);
    expect(updated.body.value.mix.mixName).toBe('更新後');

    expect((await call(h, 'DELETE', '/api/mixes/M001')).status).toBe(200);
    expect((await call(h, 'GET', '/api/mixes')).body.value).toEqual([]);
  });

  it('反映していない登録は 409 の conflict', async () => {
    const lines = reflectedFineLines().map((l) => ({ ...l, tableUnitQuantity: null }));
    const result = await call(h, 'POST', '/api/mixes', 'admin', mixInput({ lines }));
    expect(result.status).toBe(409);
    expect(result.body.errors[0]).toMatchObject({
      kind: 'conflict',
      message: '配合表単位量に反映してから登録してください。',
    });
  });

  it('反映で比率の合計が 100 でなければ 400。重複は 409。ビン別の行は 13 件まで（14 件は 400）', async () => {
    const bad = await call(h, 'POST', '/api/mixes/reflect', 'admin', {
      lines: [
        { binNumber: 3, ratio: '40', unitQuantity: '843' },
        { binNumber: 4, ratio: '35' },
      ],
    });
    expect(bad.status).toBe(400);
    seedMix(h.master);
    expect(
      (await call(h, 'POST', '/api/mixes', 'admin', mixInput({ lines: reflectedFineLines() })))
        .status,
    ).toBe(409);
    const many = Array.from({ length: 14 }, (_, i) => ({ binNumber: i + 1 }));
    expect((await call(h, 'POST', '/api/mixes/reflect', 'admin', { lines: many })).status).toBe(
      400,
    );
  });

  it('対象がなければ、修正・削除・使用状況は 404', async () => {
    expect((await call(h, 'PUT', '/api/mixes/M404', 'admin', mixInput())).status).toBe(404);
    expect((await call(h, 'DELETE', '/api/mixes/M404')).status).toBe(404);
    expect((await call(h, 'GET', '/api/mixes/M404/usage')).status).toBe(404);
  });

  it('使用状況と、使用中の配合の削除（409）', async () => {
    seedMix(h.master);
    h.guard.register(
      'Mix',
      testGuard(h.db, 'u4', [], () => [{ usedBy: '出荷予定', count: 4 }]).guard,
    );
    const usage = await call(h, 'GET', '/api/mixes/m001/usage', 'user');
    expect(usage).toMatchObject({
      status: 200,
      body: { value: { total: 4, byUsedBy: [{ usedBy: '出荷予定', count: 4 }] } },
    });
    const deleted = await call(h, 'DELETE', '/api/mixes/M001');
    expect(deleted.status).toBe(409);
    expect(kinds(deleted.body)).toEqual(['in_use']);
  });
});

describe('計量ビンの操作（/api/bins）', () => {
  it('登録 → 一覧 → 修正 → 削除の通し', async () => {
    expect((await call(h, 'POST', '/api/bins', 'admin', binInput(1))).status).toBe(200);
    const list = await call(h, 'GET', '/api/bins', 'user');
    expect(list.body.value).toEqual([
      {
        binNumber: 1,
        category: 4,
        materialName: 'テスト材料1',
        binSymbol: 'S1',
        decimalPlaces: 0,
        isInUse: true,
      },
    ]);
    expect(
      (await call(h, 'PUT', '/api/bins/1', 'admin', binInput(1, { materialName: '更新後' }))).body
        .value.materialName,
    ).toBe('更新後');
    expect((await call(h, 'DELETE', '/api/bins/1')).status).toBe(200);
  });

  it('ビン記号の重複・区分の上限は 409、入力の誤りは 400', async () => {
    await call(h, 'POST', '/api/bins', 'admin', binInput(1, { category: 1, binSymbol: 'C1' }));
    const symbol = await call(h, 'POST', '/api/bins', 'admin', binInput(2, { binSymbol: 'c1' }));
    expect(symbol.status).toBe(409);
    expect(symbol.body.errors[0].kind).toBe('duplicate');
    const limit = await call(
      h,
      'POST',
      '/api/bins',
      'admin',
      binInput(2, { category: 1, binSymbol: 'C2' }),
    );
    expect(limit.status).toBe(409);
    expect(limit.body.errors[0].kind).toBe('conflict');
    const invalid = await call(h, 'POST', '/api/bins', 'admin', binInput(20, { decimalPlaces: 9 }));
    expect(invalid.status).toBe(400);
  });

  it('小数桁を減らして使用中のビンを保存すると、200 に警告が付く', async () => {
    seedBins(h.master, [binInput(3, { decimalPlaces: 2 })]);
    h.master.mixes.create(
      mixInput({
        lines: [{ binNumber: 3, unitQuantity: '1.5', tableUnitQuantity: '1.5' }],
      }) as never,
    );
    const result = await call(h, 'PUT', '/api/bins/3', 'admin', binInput(3, { decimalPlaces: 1 }));
    expect(result.status).toBe(200);
    expect(result.body.warnings).toHaveLength(1);
    expect(result.body.warnings[0]).toMatchObject({
      kind: 'bin_decimal_reduced',
      field: 'decimalPlaces',
    });
  });

  it('使用状況・使用中の削除（409）・見つからない（404）・ビン番号の形の誤り（404）', async () => {
    seedBins(h.master);
    seedMix(h.master);
    const usage = await call(h, 'GET', '/api/bins/3/usage', 'user');
    expect(usage.body.value).toEqual({ total: 1, byUsedBy: [{ usedBy: '配合表', count: 1 }] });
    const deleted = await call(h, 'DELETE', '/api/bins/3');
    expect(deleted.status).toBe(409);
    expect(deleted.body.errors[0].kind).toBe('in_use');
    expect((await call(h, 'GET', '/api/bins/13/usage')).status).toBe(404);
    expect((await call(h, 'PUT', '/api/bins/99', 'admin', binInput(1))).status).toBe(404);
    expect((await call(h, 'DELETE', '/api/bins/abc')).status).toBe(404);
    expect((await call(h, 'GET', '/api/bins/1e1/usage')).status).toBe(404);
  });
});

describe('設定の操作（/api/settings）', () => {
  it('会社名・工場名: 未設定は空。変更して読める。誤りは 400', async () => {
    expect((await call(h, 'GET', '/api/settings/company', 'user')).body.value).toEqual({
      companyName: '',
      factoryName: '',
    });
    const saved = await call(h, 'PUT', '/api/settings/company', 'admin', {
      companyName: 'テスト会社',
      factoryName: 'テスト工場',
    });
    expect(saved.status).toBe(200);
    expect((await call(h, 'GET', '/api/settings/company', 'user')).body.value).toEqual({
      companyName: 'テスト会社',
      factoryName: 'テスト工場',
    });
    expect(
      (await call(h, 'PUT', '/api/settings/company', 'admin', { companyName: 'あ'.repeat(51) }))
        .status,
    ).toBe(400);
  });

  it('合否判定基準: 未設定はすべて 0。変更して読める。誤りは 400', async () => {
    const initial = await call(h, 'GET', '/api/settings/report-criteria', 'user');
    expect(initial.body.value).toMatchObject({ cementThreshold: '0', differenceDigits: 0 });
    const body = {
      cementThreshold: '1',
      admixtureThreshold: '2',
      waterThreshold: '1',
      fineAggregateThreshold: '3',
      coarseAggregateThreshold: '3',
      chemicalThreshold: '3',
      differenceDigits: 1,
    };
    expect((await call(h, 'PUT', '/api/settings/report-criteria', 'admin', body)).status).toBe(200);
    expect((await call(h, 'GET', '/api/settings/report-criteria', 'user')).body.value).toEqual(
      body,
    );
    const invalid = await call(h, 'PUT', '/api/settings/report-criteria', 'admin', {
      ...body,
      cementThreshold: '',
    });
    expect(invalid.status).toBe(400);
    expect(invalid.body.errors[0].field).toBe('cementThreshold');
  });
});
