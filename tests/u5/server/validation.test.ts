import { describe, expect, it } from 'vitest';
import {
  validateCreateInput,
  validateUpdateInput,
} from '../../../src/server/slip/validateSlipInput.ts';
import { parseSlipTarget } from '../../../src/server/slip/slipTarget.ts';
import { slipInput } from '../support/harness.ts';

// BR40.2: 入力の検査。誤りは欄ごとにすべて集める。メッセージは旧システムの文。

function issuesOf(input: Record<string, unknown>) {
  const result = validateCreateInput(input as never);
  return result.ok ? [] : result.issues;
}

describe('BR40.2 登録の検査', () => {
  it('正しい入力は、製造量が小数 2 桁にそろい、予定のキーが取り出される', () => {
    const result = validateCreateInput(
      slipInput({ quantity: ' 4 ', vehicleNumber: ' TEST-01 ' }) as never,
    );
    expect(result).toEqual({
      ok: true,
      value: {
        plan: { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 },
        vehicleNumber: 'TEST-01',
        quantity: '4.00',
        departureTime: '08:30',
      },
    });
  });

  it('すべて空なら、欄ごとの誤りがすべて集まる', () => {
    expect(issuesOf({}).map((i) => i.field)).toEqual([
      'shipDate',
      'shipNo',
      'branchNo',
      'vehicleNumber',
      'quantity',
      'departureTime',
    ]);
    expect(issuesOf({}).find((i) => i.field === 'vehicleNumber')?.message).toBe(
      '車番を入力してください。',
    );
  });

  it('車番は 10 文字まで', () => {
    expect(issuesOf(slipInput({ vehicleNumber: 'ABCDEFGHIJ' }))).toEqual([]);
    expect(issuesOf(slipInput({ vehicleNumber: 'ABCDEFGHIJK' }))[0]?.message).toBe(
      '車番は 10 文字以内で入力してください。',
    );
  });

  it.each([
    ['0', '製造量は 0 より大きい値を入力してください。'],
    ['0.00', '製造量は 0 より大きい値を入力してください。'],
    ['100', '製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['1.234', '製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['-1', '製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['１２', '製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['1e1', '製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['1,5', '製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
  ])('製造量 %j は誤り', (quantity, message) => {
    const issues = issuesOf(slipInput({ quantity }));
    expect(issues).toEqual([{ field: 'quantity', message }]);
  });

  it.each([
    ['0.01', '0.01'],
    ['4', '4.00'],
    ['04.5', '4.50'],
    ['99.99', '99.99'],
  ])('製造量 %j は %j にそろう', (quantity, expected) => {
    const result = validateCreateInput(slipInput({ quantity }) as never);
    expect(result.ok && result.value.quantity).toBe(expected);
  });

  it.each([['24:00'], ['29:00'], ['8:30'], ['08:60'], ['abc']])('発時刻 %j は誤り', (time) => {
    expect(issuesOf(slipInput({ departureTime: time }))).toEqual([
      { field: 'departureTime', message: '発時刻は HH:mm（00:00〜23:59）で入力してください。' },
    ]);
  });

  it.each([['00:00'], ['23:59']])('発時刻 %j は正しい', (time) => {
    expect(issuesOf(slipInput({ departureTime: time }))).toEqual([]);
  });

  it('予定のキーの形の誤り（日付・出荷No・枝番）', () => {
    expect(issuesOf(slipInput({ shipDate: '2026-02-30' })).map((i) => i.field)).toEqual([
      'shipDate',
    ]);
    expect(issuesOf(slipInput({ shipNo: 0 })).map((i) => i.field)).toEqual(['shipNo']);
    expect(issuesOf(slipInput({ shipNo: 1000 })).map((i) => i.field)).toEqual(['shipNo']);
    expect(issuesOf(slipInput({ branchNo: 100 })).map((i) => i.field)).toEqual(['branchNo']);
    expect(issuesOf(slipInput({ branchNo: 1.5 })).map((i) => i.field)).toEqual(['branchNo']);
  });
});

describe('BR42.1 修正の検査（予定・番号は検査しない）', () => {
  it('3 項目だけを検査する。予定・番号があっても結果に入らない', () => {
    const result = validateUpdateInput({
      vehicleNumber: 'TEST-02',
      quantity: '5.5',
      departureTime: '09:00',
      shipNo: 99,
    } as never);
    expect(result).toEqual({
      ok: true,
      value: { vehicleNumber: 'TEST-02', quantity: '5.50', departureTime: '09:00' },
    });
  });

  it('誤りは欄ごとにすべて集める', () => {
    const result = validateUpdateInput({ quantity: '0' });
    expect(!result.ok && result.issues.map((i) => i.field)).toEqual([
      'vehicleNumber',
      'quantity',
      'departureTime',
    ]);
  });
});

describe('宛先の形（BR42.1）', () => {
  it('正しい宛先は整数にして返す', () => {
    expect(
      parseSlipTarget({ shipDate: '2026-12-01', shipNo: '001', branchNo: '01', slipNo: '2' }),
    ).toEqual({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 2 });
  });

  it.each([
    [{ shipDate: '2026-13-01', shipNo: '1', branchNo: '1', slipNo: '1' }],
    [{ shipDate: '2026-12-01', shipNo: '0', branchNo: '1', slipNo: '1' }],
    [{ shipDate: '2026-12-01', shipNo: '1', branchNo: '100', slipNo: '1' }],
    [{ shipDate: '2026-12-01', shipNo: '1', branchNo: '1', slipNo: '1000' }],
    [{ shipDate: '2026-12-01', shipNo: '1', branchNo: '1', slipNo: 'a' }],
    [{ shipDate: '2026-12-01', shipNo: '1', branchNo: '1' }],
  ])('形が違う宛先 %j は null', (params) => {
    expect(parseSlipTarget(params)).toBeNull();
  });
});
