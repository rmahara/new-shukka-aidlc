import { beforeEach, describe, expect, it } from 'vitest';
import { binInput, contractInput, mixInput, seedBins, seedMix } from '../support/builders.ts';
import { createMasterModule } from '../../../src/server/master/index.ts';
import { setupModule } from '../support/moduleSetup.ts';
import { countExecutions } from '../support/queryCounter.ts';
import type { ModuleSetup } from '../support/moduleSetup.ts';

let s: ModuleSetup;

beforeEach(() => {
  s = setupModule();
});

const criteria = {
  cementThreshold: '1',
  admixtureThreshold: '2',
  waterThreshold: '1',
  fineAggregateThreshold: '3',
  coarseAggregateThreshold: '3',
  chemicalThreshold: '3',
  differenceDigits: 1,
};

describe('会社名・工場名（BR15.1・BR15.2）', () => {
  it('保存済みがなければ、会社名・工場名とも空の文字', () => {
    expect(s.master.settings.getCompany().value).toEqual({ companyName: '', factoryName: '' });
  });

  it('保存して読める。前後の空白は除く。保存し直すと上書きされる', () => {
    expect(
      s.master.settings.saveCompany({ companyName: ' テスト会社 ', factoryName: 'テスト工場' }).ok,
    ).toBe(true);
    expect(s.master.settings.getCompany().value).toEqual({
      companyName: 'テスト会社',
      factoryName: 'テスト工場',
    });
    s.master.settings.saveCompany({ companyName: 'テスト会社 2', factoryName: '' });
    expect(s.master.settings.getCompany().value).toEqual({
      companyName: 'テスト会社 2',
      factoryName: '',
    });
  });

  it('片方が空でも、両方空でも保存できる', () => {
    expect(s.master.settings.saveCompany({ companyName: '', factoryName: 'テスト工場' }).ok).toBe(
      true,
    );
    expect(s.master.settings.saveCompany({}).ok).toBe(true);
    expect(s.master.settings.getCompany().value).toEqual({ companyName: '', factoryName: '' });
  });

  it('50 文字を超えると invalid_input で、保存済みの値は変わらない', () => {
    s.master.settings.saveCompany({ companyName: 'テスト会社', factoryName: '' });
    const result = s.master.settings.saveCompany({
      companyName: 'あ'.repeat(51),
      factoryName: 'あ'.repeat(51),
    });
    expect(result.errors.map((e) => [e.kind, e.field, e.message])).toEqual([
      ['invalid_input', 'companyName', '会社名は 50 文字以内で入力してください。'],
      ['invalid_input', 'factoryName', '工場名は 50 文字以内で入力してください。'],
    ]);
    expect(s.master.settings.getCompany().value?.companyName).toBe('テスト会社');
  });
});

describe('合否判定基準・差の桁（BR15.3・BR15.4）', () => {
  it('保存済みがなければ、基準はすべて 0・差の桁 0', () => {
    expect(s.master.settings.getCriteria().value).toEqual({
      cementThreshold: '0',
      admixtureThreshold: '0',
      waterThreshold: '0',
      fineAggregateThreshold: '0',
      coarseAggregateThreshold: '0',
      chemicalThreshold: '0',
      differenceDigits: 0,
    });
  });

  it('保存して読める。値は文字のまま', () => {
    s.master.settings.saveCriteria({ ...criteria, waterThreshold: '0.25' });
    expect(s.master.settings.getCriteria().value).toEqual({ ...criteria, waterThreshold: '0.25' });
  });

  it('誤りは欄ごとにすべて集め、何も保存しない', () => {
    const result = s.master.settings.saveCriteria({
      ...criteria,
      cementThreshold: '',
      differenceDigits: 5,
    });
    expect(result.errors.map((e) => e.field)).toEqual(['cementThreshold', 'differenceDigits']);
    expect(s.master.settings.getCriteria().value?.cementThreshold).toBe('0');
  });
});

describe('下流への参照（C3・BR16.1）', () => {
  it('getContract: 大文字小文字を同一視して引く。なければ not_found', () => {
    s.master.contracts.create(contractInput({ contractCode: 'Ab-1' }) as never);
    expect(s.master.reference.getContract('aB-1').value?.contractCode).toBe('Ab-1');
    expect(s.master.reference.getContract('C9999')).toMatchObject({
      ok: false,
      errors: [{ kind: 'not_found' }],
    });
  });

  it('getMix: 配合と、保存されているすべてのビン別の値（使用を外したビンの行も含む）', () => {
    seedBins(s.master);
    seedMix(s.master);
    s.master.bins.update(5, binInput(5, { binSymbol: 'S3', isInUse: false }) as never);
    const result = s.master.reference.getMix('m001');
    expect(result.value?.mix.mixNumber).toBe('M001');
    expect(result.value?.lines.map((l) => l.binNumber)).toEqual([3, 4, 5]);
    expect(s.master.reference.getMix('M404').errors[0]?.kind).toBe('not_found');
  });

  it('listBins: onlyInUse が真のときは、使用中のビンだけ', () => {
    seedBins(s.master);
    s.master.bins.update(7, binInput(7, { category: 5, binSymbol: 'G2', isInUse: false }) as never);
    expect(s.master.reference.listBins().value).toHaveLength(7);
    expect(s.master.reference.listBins(true).value?.map((b) => b.binNumber)).toEqual([
      1, 2, 3, 4, 5, 6,
    ]);
  });

  it('getBins: ビン番号順に返す。1 つでも見つからなければ not_found（details.missing）', () => {
    seedBins(s.master);
    expect(s.master.reference.getBins([5, 3]).value?.map((b) => b.binNumber)).toEqual([3, 5]);
    expect(s.master.reference.getBins([3, 12]).errors[0]).toMatchObject({
      kind: 'not_found',
      details: { missing: [12] },
    });
  });

  it('getCompanySetting・getReportCriteria: 設定の読み出しと同じ値（未設定は初期値）', () => {
    expect(s.master.reference.getCompanySetting().value).toEqual({
      companyName: '',
      factoryName: '',
    });
    expect(s.master.reference.getReportCriteria().value?.differenceDigits).toBe(0);
    s.master.settings.saveCriteria(criteria);
    expect(s.master.reference.getReportCriteria().value).toEqual(criteria);
  });

  it('getMixesAndContracts: 配合と契約をまとめて読む。見つからないものは missing に出る', () => {
    seedBins(s.master);
    seedMix(s.master);
    seedMix(s.master, { mixNumber: 'M002', lines: [] });
    s.master.contracts.create(contractInput() as never);
    const result = s.master.reference.getMixesAndContracts(
      ['m001', 'M002', 'M404'],
      ['c0001', 'C9999'],
    );
    expect(result.value?.mixes.map((m) => [m.mix.mixNumber, m.lines.length])).toEqual([
      ['M001', 3],
      ['M002', 0],
    ]);
    expect(result.value?.contracts.map((c) => c.contractCode)).toEqual(['C0001']);
    expect(result.value?.missing).toEqual({ mixNumbers: ['M404'], contractCodes: ['C9999'] });
  });

  it('getMixesAndContracts の問い合わせは 3 回（配合の見出し・ビン別の値・契約。件数によらず）', () => {
    seedBins(s.master);
    for (const n of ['M001', 'M002', 'M003']) seedMix(s.master, { mixNumber: n });
    s.master.contracts.create(contractInput() as never);
    const counter = countExecutions(s.db);
    const module = createMasterModule(s.db, s.guard);
    counter.reset();
    module.reference.getMixesAndContracts(['M001', 'M002', 'M003'], ['C0001']);
    expect(counter.count()).toBe(3);
    counter.reset();
    module.reference.getMixesAndContracts(['M001'], ['C0001', 'C0002']);
    expect(counter.count()).toBe(3);
  });

  it('配合の見出しの値の型は、文字と整数と null（10 進は文字のまま）', () => {
    seedBins(s.master);
    s.master.mixes.create(mixInput({ designStrength: null, fineAggregateRatio: null }) as never);
    const mix = s.master.reference.getMix('M001').value?.mix;
    expect(mix).toMatchObject({
      designStrength: null,
      fineAggregateRatio: null,
      volumeSurcharge: '1.015',
    });
    expect(typeof mix?.volumeSurcharge).toBe('string');
  });
});
