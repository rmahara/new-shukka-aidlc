import { describe, expect, it } from 'vitest';
import * as server from '../../../src/server/report/condition.ts';
import { WARNING_INTRO as SERVER_INTRO } from '../../../src/shared/report.ts';
import { INVALID_DELIVERY_TARGET_MESSAGE as _SERVER_TARGET } from '../../../src/server/report/deliveryTarget.ts';
import {
  SHIP_DATE_ORDER_MESSAGE,
  SHIP_NO_FORM_MESSAGE,
  SHIP_NO_ORDER_MESSAGE,
  SHIP_NO_RANGE_MESSAGE,
  WARNING_INTRO,
  checkCondition,
  checkCriteria,
} from '../../../src/web/report/reportChecks.ts';

void _SERVER_TARGET;

const BASE = {
  shipDateFrom: '2026-12-01',
  shipDateTo: '2026-12-05',
  shipNoFrom: '',
  shipNoTo: '',
  printCriteria: true,
};

describe('画面の検査の文は、サーバーの文と同じ（BR61.1）', () => {
  it('固定の文が一致する', () => {
    expect(SHIP_NO_FORM_MESSAGE).toBe(server.SHIP_NO_FORM_MESSAGE);
    expect(SHIP_NO_RANGE_MESSAGE).toBe(server.SHIP_NO_RANGE_MESSAGE);
    expect(SHIP_DATE_ORDER_MESSAGE).toBe(server.SHIP_DATE_ORDER_MESSAGE);
    expect(SHIP_NO_ORDER_MESSAGE).toBe(server.SHIP_NO_ORDER_MESSAGE);
    expect(WARNING_INTRO).toBe(SERVER_INTRO);
  });

  const cases: [string, Partial<typeof BASE>][] = [
    ['日付の形', { shipDateFrom: '2026/12/01' }],
    ['実在しない日付', { shipDateTo: '2026-02-30' }],
    ['年の範囲外', { shipDateFrom: '1999-12-01' }],
    ['日付の前後', { shipDateFrom: '2026-12-06' }],
    ['出荷No の形', { shipNoFrom: '1' }],
    ['出荷No の範囲外', { shipNoTo: '001-100' }],
    ['出荷No の前後', { shipNoFrom: '003', shipNoTo: '002' }],
    ['出荷No の短い方で比べる', { shipNoFrom: '002-02', shipNoTo: '002' }],
    ['正しい', { shipNoFrom: '001', shipNoTo: '001-01-02' }],
  ];
  it.each(cases)('画面とサーバーの判定が同じ: %s', (_n, change) => {
    const input = { ...BASE, ...change };
    const web = checkCondition(input);
    const srv = server.parseUnitWeighingQuery({
      shipDateFrom: input.shipDateFrom,
      shipDateTo: input.shipDateTo,
      shipNoFrom: input.shipNoFrom,
      shipNoTo: input.shipNoTo,
    });
    expect(web.ok).toBe(srv.ok);
    if (!web.ok && !srv.ok) {
      expect(web.errors.map((e) => [e.field, e.message])).toEqual(
        srv.issues.map((i) => [i.field, i.message]),
      );
    }
  });
});

describe('基準・差の桁の検査（管理者だけが保存。u3 の範囲）', () => {
  const ok = {
    cementThreshold: '1.5',
    admixtureThreshold: '0',
    waterThreshold: '10',
    fineAggregateThreshold: '2',
    coarseAggregateThreshold: '0',
    chemicalThreshold: '0',
    differenceDigits: '2',
  };
  it('正しい値は、差の桁を整数にして返す', () => {
    const checked = checkCriteria(ok);
    expect(checked.ok).toBe(true);
    expect(checked.value?.differenceDigits).toBe(2);
    expect(checked.value?.cementThreshold).toBe('1.5');
  });
  it.each([
    ['cementThreshold', '1.555'],
    ['waterThreshold', '1000'],
    ['fineAggregateThreshold', '-1'],
    ['chemicalThreshold', ''],
    ['differenceDigits', '3'],
    ['differenceDigits', ''],
  ])('%s=%j は欄の誤り', (field, value) => {
    const checked = checkCriteria({ ...ok, [field]: value });
    expect(checked.ok).toBe(false);
    expect(checked.errors.map((e) => e.field)).toContain(field);
  });
});
