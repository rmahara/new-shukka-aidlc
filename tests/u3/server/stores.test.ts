import { beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { BinStore } from '../../../src/server/master/binStore.ts';
import { ContractStore } from '../../../src/server/master/contractStore.ts';
import { MixStore } from '../../../src/server/master/mixStore.ts';
import { SettingsStore } from '../../../src/server/master/settingsStore.ts';
import { IN_CHUNK_SIZE } from '../../../src/server/master/sqlSupport.ts';
import {
  STORE_ERROR_MESSAGE,
  StoreError,
  mapStoreError,
} from '../../../src/server/master/storeError.ts';
import type { Bin, Contract, Mix } from '../../../src/server/master/types.ts';
import { countExecutions } from '../support/queryCounter.ts';

let db: Db;

beforeEach(() => {
  db = openDatabase(':memory:');
  ensureSchema(db);
});

const contract = (code: string, overrides: Partial<Contract> = {}): Contract => ({
  contractCode: code,
  contractorName: 'テスト施工',
  siteName: 'テスト現場',
  siteAddress: '',
  phone: '',
  remarks: '',
  ...overrides,
});

const mix = (number: string, overrides: Partial<Mix> = {}): Mix => ({
  mixNumber: number,
  mixName: 'テスト配合',
  designStrength: 21,
  slump: 15,
  maxAggregateSize: 20,
  cementType: 'N',
  volumeSurcharge: '1.015',
  fineAggregateRatio: null,
  remarks: '',
  ...overrides,
});

const bin = (n: number, symbol: string, overrides: Partial<Bin> = {}): Bin => ({
  binNumber: n,
  category: 4,
  materialName: 'テスト材料',
  binSymbol: symbol,
  decimalPlaces: 0,
  isInUse: true,
  ...overrides,
});

describe('ContractStore', () => {
  it('保存・読み出し・更新・削除ができる', () => {
    const store = new ContractStore(db);
    store.insert(contract('C0001'));
    expect(store.get('C0001')?.siteName).toBe('テスト現場');
    expect(store.update(contract('C0001', { siteName: 'テスト現場 2' }))).toBe(1);
    expect(store.get('C0001')?.siteName).toBe('テスト現場 2');
    expect(store.delete('C0001')).toBe(1);
    expect(store.get('C0001')).toBeUndefined();
  });

  it('大文字小文字を同一視して引き、保存済みの綴りで返す', () => {
    const store = new ContractStore(db);
    store.insert(contract('Ab-01'));
    expect(store.get('aB-01')?.contractCode).toBe('Ab-01');
  });

  it('一覧は契約コード順（大文字小文字を区別せず）', () => {
    const store = new ContractStore(db);
    ['b2', 'A1', 'a0', 'C3'].forEach((code) => store.insert(contract(code)));
    expect(store.list().map((c) => c.contractCode)).toEqual(['a0', 'A1', 'b2', 'C3']);
  });

  it('更新・削除の対象がなければ、件数は 0', () => {
    const store = new ContractStore(db);
    expect(store.update(contract('X'))).toBe(0);
    expect(store.delete('X')).toBe(0);
  });

  it('大文字小文字だけが違う重複は、duplicate の印をつけた StoreError になる', () => {
    const store = new ContractStore(db);
    store.insert(contract('C0001'));
    try {
      store.insert(contract('c0001'));
      expect.unreachable();
    } catch (error: unknown) {
      expect(error).toBeInstanceOf(StoreError);
      expect((error as StoreError).code).toBe('duplicate');
      expect((error as StoreError).message).toBe(STORE_ERROR_MESSAGE);
    }
  });
});

describe('MixStore', () => {
  it('見出しとビン別の値を保存し、読み出せる', () => {
    const store = new MixStore(db);
    store.insertHeader(mix('M001'));
    store.replaceLines('M001', [
      { binNumber: 3, ratio: '40', unitQuantity: '843', tableUnitQuantity: '337' },
      { binNumber: 4, ratio: null, unitQuantity: null, tableUnitQuantity: '295' },
    ]);
    expect(store.getHeader('m001')?.mixNumber).toBe('M001');
    expect(store.getLines('M001').map((l) => l.binNumber)).toEqual([3, 4]);
    expect(store.getLines('M001')[0]).toMatchObject({ ratio: '40', tableUnitQuantity: '337' });
  });

  it('ビン別の値は、入れ替えになる（古い行は残らない）', () => {
    const store = new MixStore(db);
    store.insertHeader(mix('M001'));
    store.replaceLines('M001', [
      { binNumber: 3, ratio: '10', unitQuantity: null, tableUnitQuantity: null },
    ]);
    store.replaceLines('M001', [
      { binNumber: 4, ratio: '20', unitQuantity: null, tableUnitQuantity: null },
    ]);
    expect(store.getLines('M001').map((l) => l.binNumber)).toEqual([4]);
  });

  it('見出しを更新できる。対象がなければ件数 0', () => {
    const store = new MixStore(db);
    store.insertHeader(mix('M001'));
    expect(store.updateHeader(mix('M001', { mixName: '変更後' }))).toBe(1);
    expect(store.getHeader('M001')?.mixName).toBe('変更後');
    expect(store.updateHeader(mix('M999'))).toBe(0);
  });

  it('配合を消すと、ビン別の値も消える', () => {
    const store = new MixStore(db);
    store.insertHeader(mix('M001'));
    store.replaceLines('M001', [
      { binNumber: 3, ratio: '10', unitQuantity: null, tableUnitQuantity: null },
    ]);
    expect(store.deleteHeader('M001')).toBe(1);
    expect(store.getLines('M001')).toEqual([]);
  });

  it('存在しない配合へのビン別の値は、StoreError（外部キー）', () => {
    const store = new MixStore(db);
    expect(() =>
      store.replaceLines('M404', [
        { binNumber: 1, ratio: null, unitQuantity: '1', tableUnitQuantity: null },
      ]),
    ).toThrow(StoreError);
  });

  it('一覧は配合番号順で、ビン別の値を配合ごとにまとめる。問い合わせは 2 回', () => {
    const store = new MixStore(db);
    ['M2', 'm1', 'M3'].forEach((n) => store.insertHeader(mix(n)));
    store.replaceLines('M2', [
      { binNumber: 1, ratio: null, unitQuantity: '5', tableUnitQuantity: '5' },
    ]);
    store.replaceLines('m1', [
      { binNumber: 2, ratio: null, unitQuantity: '6', tableUnitQuantity: '6' },
      { binNumber: 1, ratio: null, unitQuantity: '7', tableUnitQuantity: '7' },
    ]);
    const counter = countExecutions(db);
    const fresh = new MixStore(db);
    counter.reset();
    const list = fresh.listWithLines();
    expect(counter.count()).toBe(2);
    expect(list.map((m) => m.mix.mixNumber)).toEqual(['m1', 'M2', 'M3']);
    expect(list[0]?.lines.map((l) => l.binNumber)).toEqual([1, 2]);
    expect(list[2]?.lines).toEqual([]);
  });

  it('番号の一覧から、まとめて読む（IN）。個数が違っても、使い回した文で動く', () => {
    const store = new MixStore(db);
    ['M1', 'M2', 'M3'].forEach((n) => store.insertHeader(mix(n)));
    expect(store.listManyWithLines(['m1', 'M3']).map((m) => m.mix.mixNumber)).toEqual(['M1', 'M3']);
    expect(store.listManyWithLines(['M2']).map((m) => m.mix.mixNumber)).toEqual(['M2']);
    expect(store.listManyWithLines([])).toEqual([]);
  });

  it('IN は 500 件ずつに分ける（501 件で 2 回）', () => {
    const store = new ContractStore(db);
    const counter = countExecutions(db);
    const fresh = new ContractStore(db);
    store.insert(contract('K0'));
    const codes = Array.from({ length: IN_CHUNK_SIZE + 1 }, (_, i) => `K${i}`);
    counter.reset();
    const found = fresh.getMany(codes);
    expect(counter.count()).toBe(2);
    expect(found.map((c) => c.contractCode)).toEqual(['K0']);
    counter.reset();
    fresh.getMany(codes.slice(0, IN_CHUNK_SIZE));
    expect(counter.count()).toBe(1);
  });
});

describe('BinStore', () => {
  it('保存・読み出し・更新・削除ができる。一覧はビン番号順', () => {
    const store = new BinStore(db);
    store.insert(bin(3, 'S3'));
    store.insert(bin(1, 'C1', { category: 1 }));
    expect(store.list().map((b) => b.binNumber)).toEqual([1, 3]);
    expect(store.update(bin(3, 'S3', { decimalPlaces: 2, isInUse: false }))).toBe(1);
    expect(store.get(3)).toMatchObject({ decimalPlaces: 2, isInUse: false });
    expect(store.delete(3)).toBe(1);
    expect(store.get(3)).toBeUndefined();
  });

  it('使用中だけを返せる', () => {
    const store = new BinStore(db);
    store.insert(bin(1, 'S1'));
    store.insert(bin(2, 'S2', { isInUse: false }));
    expect(store.list(true).map((b) => b.binNumber)).toEqual([1]);
  });

  it('ビン記号は、大文字小文字を同一視して引ける。重複は duplicate の StoreError', () => {
    const store = new BinStore(db);
    store.insert(bin(1, 'Ab1'));
    expect(store.findBySymbol('aB1')?.binNumber).toBe(1);
    expect(() => store.insert(bin(2, 'AB1'))).toThrow(StoreError);
    try {
      store.insert(bin(2, 'AB1'));
    } catch (error: unknown) {
      expect((error as StoreError).code).toBe('duplicate');
    }
  });

  it('区分のビンの数は、自分を除き、使用を外したビンも数える', () => {
    const store = new BinStore(db);
    store.insert(bin(1, 'S1'));
    store.insert(bin(2, 'S2', { isInUse: false }));
    expect(store.countInCategory(4, 99)).toBe(2);
    expect(store.countInCategory(4, 1)).toBe(1);
    expect(store.countInCategory(1, 99)).toBe(0);
  });

  it('範囲外の値は、constraint の StoreError', () => {
    const store = new BinStore(db);
    try {
      store.insert(bin(14, 'X'));
      expect.unreachable();
    } catch (error: unknown) {
      expect((error as StoreError).code).toBe('constraint');
    }
  });

  it('番号の一覧から、まとめて読む', () => {
    const store = new BinStore(db);
    [1, 2, 3].forEach((n) => store.insert(bin(n, `S${n}`)));
    expect(store.getMany([3, 1, 9]).map((b) => b.binNumber)).toEqual([1, 3]);
  });
});

describe('SettingsStore', () => {
  it('保存済みがなければ undefined', () => {
    const store = new SettingsStore(db);
    expect(store.getCompany()).toBeUndefined();
    expect(store.getCriteria()).toBeUndefined();
  });

  it('会社名・工場名を、上書きして保存できる（1 行だけ）', () => {
    const store = new SettingsStore(db);
    store.saveCompany({ companyName: 'テスト会社', factoryName: 'テスト工場' });
    store.saveCompany({ companyName: 'テスト会社 2', factoryName: '' });
    expect(store.getCompany()).toEqual({ companyName: 'テスト会社 2', factoryName: '' });
    expect(
      (db.prepare('SELECT COUNT(*) AS n FROM company_settings').get() as { n: number }).n,
    ).toBe(1);
  });

  it('基準・差の桁を、文字のまま保存して読み出せる', () => {
    const store = new SettingsStore(db);
    const criteria = {
      cementThreshold: '1',
      admixtureThreshold: '2.50',
      waterThreshold: '1',
      fineAggregateThreshold: '3',
      coarseAggregateThreshold: '3',
      chemicalThreshold: '3',
      differenceDigits: 2,
    };
    store.saveCriteria(criteria);
    store.saveCriteria({ ...criteria, waterThreshold: '0.25' });
    expect(store.getCriteria()).toEqual({ ...criteria, waterThreshold: '0.25' });
  });
});

describe('mapStoreError（保存の例外を包む）', () => {
  it('元の message を引き継がない', () => {
    const original = Object.assign(
      new Error('UNIQUE constraint failed: contracts.contract_code = テスト施工'),
      {
        code: 'SQLITE_CONSTRAINT_UNIQUE',
      },
    );
    const wrapped = mapStoreError(original);
    expect(wrapped.message).toBe(STORE_ERROR_MESSAGE);
    expect(wrapped.message).not.toContain('テスト施工');
    expect(wrapped.cause).toBeUndefined();
    expect(wrapped.code).toBe('duplicate');
  });

  it('主キーの制約も duplicate。その他は unknown', () => {
    expect(
      mapStoreError(Object.assign(new Error('x'), { code: 'SQLITE_CONSTRAINT_PRIMARYKEY' })).code,
    ).toBe('duplicate');
    expect(mapStoreError(new Error('x')).code).toBe('unknown');
    expect(mapStoreError('文字').sqliteCode).toBe('UNKNOWN');
  });

  it('StoreError は、そのまま返す', () => {
    const error = new StoreError('constraint', 'SQLITE_CONSTRAINT_CHECK');
    expect(mapStoreError(error)).toBe(error);
  });
});
