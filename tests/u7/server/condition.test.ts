import { describe, expect, it } from 'vitest';
import {
  PRINT_CRITERIA_MESSAGE,
  QUERY_LENGTH_MESSAGE,
  QUERY_SHAPE_MESSAGE,
  SHIP_DATE_ORDER_MESSAGE,
  SHIP_NO_FORM_MESSAGE,
  SHIP_NO_ORDER_MESSAGE,
  SHIP_NO_RANGE_MESSAGE,
  parseUnitWeighingQuery,
  shipDateMessage,
} from '../../../src/server/report/condition.ts';
import {
  INVALID_DELIVERY_TARGET_MESSAGE,
  parseDeliveryTarget,
} from '../../../src/server/report/deliveryTarget.ts';

const BASE = { shipDateFrom: '2026-12-01', shipDateTo: '2026-12-31' };

function issuesOf(query: unknown): { field: string; message: string }[] {
  const parsed = parseUnitWeighingQuery(query);
  if (parsed.ok) throw new Error('誤りがあるはず');
  return [...parsed.issues];
}

describe('parseUnitWeighingQuery（BR61.1）', () => {
  it('正しい入力は、条件になる。出荷No は空欄、printCriteria の省略は true', () => {
    const parsed = parseUnitWeighingQuery(BASE);
    expect(parsed).toEqual({
      ok: true,
      value: { ...BASE, shipNoFrom: '', shipNoTo: '', printCriteria: true },
    });
  });

  it('前後の空白を除く。出荷No の 3 つの形・printCriteria=false を受け付ける', () => {
    const parsed = parseUnitWeighingQuery({
      shipDateFrom: ' 2026-12-01 ',
      shipDateTo: '2026-12-01',
      shipNoFrom: ' 001 ',
      shipNoTo: '001-01-02',
      printCriteria: 'false',
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        shipDateFrom: '2026-12-01',
        shipDateTo: '2026-12-01',
        shipNoFrom: '001',
        shipNoTo: '001-01-02',
        printCriteria: false,
      },
    });
  });

  it.each([
    ['範囲外の年', { ...BASE, shipDateFrom: '1999-12-01' }],
    ['存在しない日付', { ...BASE, shipDateFrom: '2026-02-30' }],
    ['形の誤り', { ...BASE, shipDateFrom: '2026/12/01' }],
    ['空', { ...BASE, shipDateFrom: '' }],
    ['欠けている', { shipDateTo: '2026-12-31' }],
  ])('出荷日（開始）が誤り: %s', (_name, query) => {
    expect(issuesOf(query)).toEqual([
      { field: 'shipDateFrom', message: shipDateMessage('出荷日（開始）') },
    ]);
  });

  it('終了の日付の誤りは、終了の欄の誤り', () => {
    expect(issuesOf({ ...BASE, shipDateTo: 'abc' })).toEqual([
      { field: 'shipDateTo', message: shipDateMessage('出荷日（終了）') },
    ]);
  });

  it('型違い（配列・同じ項目が 2 回）は、その欄の誤り', () => {
    expect(issuesOf({ ...BASE, shipDateFrom: ['2026-12-01', '2026-12-02'] })).toEqual([
      { field: 'shipDateFrom', message: QUERY_SHAPE_MESSAGE },
    ]);
    expect(issuesOf({ ...BASE, shipNoFrom: ['001', '002'] })).toEqual([
      { field: 'shipNoFrom', message: QUERY_SHAPE_MESSAGE },
    ]);
  });

  it('33 文字は、前後の空白を除く前に数えて、その欄の誤り 1 件', () => {
    const long = '1'.repeat(33);
    expect(issuesOf({ ...BASE, shipNoTo: long })).toEqual([
      { field: 'shipNoTo', message: QUERY_LENGTH_MESSAGE },
    ]);
    expect(issuesOf({ ...BASE, shipDateTo: ` ${'1'.repeat(32)}` })).toEqual([
      { field: 'shipDateTo', message: QUERY_LENGTH_MESSAGE },
    ]);
  });

  it.each(['1', '0001', '001-1', '001-01-02-03', 'a01', '001_01', '１２３'])(
    '出荷No の形の誤り: %s',
    (text) => {
      expect(issuesOf({ ...BASE, shipNoFrom: text })).toEqual([
        { field: 'shipNoFrom', message: SHIP_NO_FORM_MESSAGE },
      ]);
    },
  );

  it.each(['000', '001-00', '001-100', '001-01-000', '000-01'])(
    '形は正しいが範囲外の出荷No は、その端の欄の誤り（範囲の文）: %s',
    (text) => {
      expect(issuesOf({ ...BASE, shipNoTo: text })).toEqual([
        { field: 'shipNoTo', message: SHIP_NO_RANGE_MESSAGE },
      ]);
    },
  );

  it('開始と終了の逆転: 日付は shipDateFrom、出荷No は shipNoFrom', () => {
    expect(issuesOf({ shipDateFrom: '2026-12-02', shipDateTo: '2026-12-01' })).toEqual([
      { field: 'shipDateFrom', message: SHIP_DATE_ORDER_MESSAGE },
    ]);
    expect(issuesOf({ ...BASE, shipNoFrom: '003', shipNoTo: '002' })).toEqual([
      { field: 'shipNoFrom', message: SHIP_NO_ORDER_MESSAGE },
    ]);
  });

  it('出荷No は、短い方の長さまでの文字で比べる（002-01 と 002 は誤りにしない）', () => {
    expect(parseUnitWeighingQuery({ ...BASE, shipNoFrom: '002-01', shipNoTo: '002' }).ok).toBe(
      true,
    );
    expect(parseUnitWeighingQuery({ ...BASE, shipNoFrom: '002-02', shipNoTo: '002-01' }).ok).toBe(
      false,
    );
  });

  it.each(['1', 'TRUE', '', 'yes'])('printCriteria=%j は誤り', (text) => {
    expect(issuesOf({ ...BASE, printCriteria: text })).toEqual([
      { field: 'printCriteria', message: PRINT_CRITERIA_MESSAGE },
    ]);
  });

  it('誤りが複数あれば、全欄を集めて返す', () => {
    const issues = issuesOf({
      shipDateFrom: 'x',
      shipDateTo: 'y',
      shipNoFrom: 'z',
      shipNoTo: '0',
      printCriteria: '1',
    });
    expect(issues.map((i) => i.field)).toEqual([
      'shipDateFrom',
      'shipDateTo',
      'shipNoFrom',
      'shipNoTo',
      'printCriteria',
    ]);
  });

  it('誤りの文に、入力された値が含まれない', () => {
    const secret = 'テスト入力-SECRET';
    const issues = issuesOf({ shipDateFrom: secret, shipDateTo: secret, shipNoFrom: secret });
    expect(JSON.stringify(issues)).not.toContain('SECRET');
  });

  it('基準・差の桁の項目と、知らない項目は無視する（`__proto__` も読まない）', () => {
    const query = JSON.parse(
      '{"shipDateFrom":"2026-12-01","shipDateTo":"2026-12-01","cementThreshold":"9","differenceDigits":"2","__proto__":{"printCriteria":"false"}}',
    ) as unknown;
    const parsed = parseUnitWeighingQuery(query);
    expect(parsed).toEqual({
      ok: true,
      value: {
        shipDateFrom: '2026-12-01',
        shipDateTo: '2026-12-01',
        shipNoFrom: '',
        shipNoTo: '',
        printCriteria: true,
      },
    });
  });

  it('query が object でなくても例外にならない', () => {
    expect(parseUnitWeighingQuery(undefined).ok).toBe(false);
    expect(parseUnitWeighingQuery('x').ok).toBe(false);
  });
});

describe('parseDeliveryTarget（BR65.1）', () => {
  const ok = { shipDate: '2026-12-01', shipNo: '1', branchNo: '2', slipNo: '3' };

  it('正しい 4 つの値は、伝票のキーになる', () => {
    expect(parseDeliveryTarget(ok)).toEqual({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 2,
      slipNo: 3,
    });
  });

  it.each([
    ['日付が実在しない', { ...ok, shipDate: '2026-02-30' }],
    ['出荷No が範囲外', { ...ok, shipNo: '0' }],
    ['枝番が範囲外', { ...ok, branchNo: '100' }],
    ['伝票No が範囲外', { ...ok, slipNo: '1000' }],
    ['数字でない', { ...ok, slipNo: 'x' }],
    ['「/」を含む', { ...ok, shipNo: '1/1' }],
    ['欠けている', { shipDate: '2026-12-01', shipNo: '1', branchNo: '2' }],
  ])('読めない: %s', (_name, params) => {
    expect(parseDeliveryTarget(params)).toBeNull();
  });

  it('誤りの文は固定', () => {
    expect(INVALID_DELIVERY_TARGET_MESSAGE).not.toContain('2026');
  });
});
