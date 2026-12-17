import { describe, expect, it } from 'vitest';
import type { DeliveryNote, UnitWeighingReport } from '../../../src/shared/report.ts';
import { createReportHarness, createSlipTarget, get } from '../support/harness.ts';
import type { ReportHarness } from '../support/harness.ts';

// AC2.4.2・AC2.4.4（会社名・工場名の印字）。値はすべて架空。期待の文字は、ここに直接書く。
//  納入書の companyFactoryName ＝ 会社名と工場名を、空でないものだけ全角の空白（U+3000）でつなぐ。
//  単位量計量印字記録の companyName ＝ 会社名のみ（工場名は印字しない）。
//  設定の口（u3）は、前後の空白を除いて保存する。最大 50 文字。

const DELIVERY = '/api/reports/delivery-note/2026-12-01/1/1/1';
const WEIGH = '/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2026-12-01';
const FW = '　';

async function setup(company: { companyName?: string; factoryName?: string }) {
  const h = await createReportHarness({ level: 'silent' });
  const key = createSlipTarget(h);
  const saved = h.master.settings.saveCompany(company);
  expect(saved.ok).toBe(true);
  return { h, key };
}

async function printed(h: ReportHarness): Promise<{ note: string; weigh: string }> {
  const d = await get(h, DELIVERY);
  expect(d.status).toBe(200);
  const w = await get(h, WEIGH);
  expect(w.status).toBe(200);
  return {
    note: (d.body.value as DeliveryNote).companyFactoryName,
    weigh: (w.body.value as UnitWeighingReport).companyName,
  };
}

describe('会社名・工場名の印字（AC2.4.2）', () => {
  it('変更して登録すると、納入書も単位量計量印字記録も、変更後の値になる（変更前の値は出ない）', async () => {
    const { h } = await setup({ companyName: 'テスト会社', factoryName: 'テスト工場' });
    expect(await printed(h)).toEqual({ note: `テスト会社${FW}テスト工場`, weigh: 'テスト会社' });

    expect(
      h.master.settings.saveCompany({ companyName: '変更後会社', factoryName: '変更後工場' }).ok,
    ).toBe(true);
    const after = await printed(h);
    expect(after).toEqual({ note: `変更後会社${FW}変更後工場`, weigh: '変更後会社' });
    expect(after.note).not.toContain('テスト会社');
    expect(after.weigh).not.toContain('テスト会社');
  });

  it('未設定なら、どちらも空の文字', async () => {
    const h = await createReportHarness({ level: 'silent' });
    createSlipTarget(h);
    expect(await printed(h)).toEqual({ note: '', weigh: '' });
  });
});

describe('片方だけ・両方・両方空（AC2.4.4）', () => {
  const cases: readonly [string, string, string, string, string][] = [
    ['両方ある', 'テスト会社', 'テスト工場', `テスト会社${FW}テスト工場`, 'テスト会社'],
    ['会社名だけ', 'テスト会社', '', 'テスト会社', 'テスト会社'],
    ['工場名だけ', '', 'テスト工場', 'テスト工場', ''],
    ['両方空', '', '', '', ''],
    ['空白だけの工場名は空として扱う', 'テスト会社', '   ', 'テスト会社', 'テスト会社'],
  ];
  it.each(cases)('%s', async (_name, company, factory, note, weigh) => {
    const { h } = await setup({ companyName: company, factoryName: factory });
    expect(await printed(h)).toEqual({ note, weigh });
  });
});

describe('名前の端（そのまま印字され、加工されない）', () => {
  it('50 文字（設定の口が許す最大）の名前を、切らずに印字する', async () => {
    const company = 'あ'.repeat(50);
    const factory = 'Ｂ'.repeat(50);
    const { h } = await setup({ companyName: company, factoryName: factory });
    const r = await printed(h);
    expect(r.note).toBe(`${company}${FW}${factory}`);
    expect(r.note).toHaveLength(101);
    expect(r.weigh).toBe(company);
  });

  it('前後の空白は、保存のときに除かれ、印字に残らない。名前の中の空白は残る', async () => {
    const { h } = await setup({ companyName: '  テスト 会社  ', factoryName: '　テスト工場　' });
    expect(await printed(h)).toEqual({ note: `テスト 会社${FW}テスト工場`, weigh: 'テスト 会社' });
  });

  it('全角の英数字・記号・HTML の記号を含む名前を、そのまま印字する', async () => {
    const company = '（株）テストＡ＆Ｂ <b>"1"</b>';
    const factory = '第１工場・東／西 #1';
    const { h } = await setup({ companyName: company, factoryName: factory });
    expect(await printed(h)).toEqual({ note: `${company}${FW}${factory}`, weigh: company });
  });
});

describe('複数の伝票', () => {
  it('すべての納入書に、同じ会社名・工場名が印字される', async () => {
    const { h } = await setup({ companyName: 'テスト会社', factoryName: 'テスト工場' });
    const second = h.slip.slips.create({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      vehicleNumber: 'TEST-02',
      quantity: '3.5',
      departureTime: '09:00',
    } as never);
    expect(second.ok).toBe(true);
    for (const no of [1, 2]) {
      const r = await get(h, `/api/reports/delivery-note/2026-12-01/1/1/${no}`);
      expect(r.status).toBe(200);
      expect((r.body.value as DeliveryNote).companyFactoryName).toBe(`テスト会社${FW}テスト工場`);
    }
    const w = await get(h, WEIGH);
    expect((w.body.value as UnitWeighingReport).slipCount).toBe(2);
    expect((w.body.value as UnitWeighingReport).companyName).toBe('テスト会社');
  });
});
