import { describe, expect, it } from 'vitest';
import {
  validateCreateInput,
  validateUpdateInput,
} from '../../../src/server/plan/validatePlanInput.ts';
import { planInput } from '../support/harness.ts';

// BR30.2: 欄ごとの検査。誤りは項目ごとにすべて集める。数値の正解は、手で求めてここに直接書く。
function create(overrides: Record<string, unknown> = {}) {
  return validateCreateInput(planInput(overrides) as never);
}

function issuesOf(overrides: Record<string, unknown>): [string, string][] {
  const result = create(overrides);
  return result.ok ? [] : result.issues.map((i) => [i.field, i.message]);
}

describe('BR30.2 登録の入力の検査', () => {
  it('正しい入力は通り、前後の空白を除き、予定数量は小数 2 桁にそろう（12.5 → 12.50）', () => {
    const result = create({
      shipDate: ' 2026-12-01 ',
      plannedQuantity: ' 12.5 ',
      startTime: ' 08:30 ',
      remarks: ' 備考 ',
    });
    expect(result).toEqual({
      ok: true,
      value: {
        shipDate: '2026-12-01',
        contractCode: 'C0001',
        mixNumber: 'M001',
        plannedQuantity: '12.50',
        startTime: '08:30',
        remarks: '備考',
      },
    });
  });

  it.each([
    ['7', '7.00'],
    ['007.25', '7.25'],
    ['999.99', '999.99'],
    ['0.01', '0.01'],
    ['100', '100.00'],
  ])('予定数量 %s は %s にそろう', (input, expected) => {
    const result = create({ plannedQuantity: input });
    expect(result.ok && result.value.plannedQuantity).toBe(expected);
  });

  it('必須の項目が空なら、項目ごとに「〜を入力してください。」をすべて集める', () => {
    expect(
      issuesOf({
        shipDate: '',
        contractCode: ' ',
        mixNumber: '',
        plannedQuantity: '',
        startTime: '',
      }),
    ).toEqual([
      ['shipDate', '出荷日を入力してください。'],
      ['contractCode', '契約コードを入力してください。'],
      ['mixNumber', '配合番号を入力してください。'],
      ['plannedQuantity', '予定数量を入力してください。'],
      ['startTime', '開始時刻を入力してください。'],
    ]);
  });

  it.each([
    ['2026-02-30', '実在しない日'],
    ['2026-13-01', '月'],
    ['1999-12-31', '年が範囲外'],
    ['2100-01-01', '年が範囲外'],
    ['2026/12/01', '区切り'],
    ['26-12-01', '桁'],
    ['２０２６-12-01', '全角'],
  ])('出荷日 %s（%s）は誤り', (shipDate) => {
    expect(issuesOf({ shipDate })).toEqual([
      ['shipDate', '出荷日は 2000〜2099 年の実在する日付（yyyy-MM-dd）で入力してください。'],
    ]);
  });

  it('出荷日: うるう年の 2 月 29 日は通り、平年は誤り', () => {
    expect(issuesOf({ shipDate: '2028-02-29' })).toEqual([]);
    expect(issuesOf({ shipDate: '2027-02-29' })).toHaveLength(1);
  });

  it.each(['1000', '1.234', '-1', '1e2', '１２', '1,5', 'abc', '12.'])(
    '予定数量 %j は、桁・形の誤り',
    (plannedQuantity) => {
      expect(issuesOf({ plannedQuantity })).toEqual([
        ['plannedQuantity', '予定数量は整数 3 桁、小数 2 桁以内の数値で入力してください。'],
      ]);
    },
  );

  it.each(['0', '0.0', '0.00', '000'])(
    '予定数量 %j は「0 より大きい」の誤り',
    (plannedQuantity) => {
      expect(issuesOf({ plannedQuantity })).toEqual([
        ['plannedQuantity', '予定数量は 0 より大きい値を入力してください。'],
      ]);
    },
  );

  it.each(['24:00', '8:30', '08:60', '0830', '08:3', 'ab:cd', '０８:３０'])(
    '開始時刻 %j は誤り',
    (startTime) => {
      expect(issuesOf({ startTime })).toEqual([
        ['startTime', '開始時刻は HH:mm（00:00〜23:59）で入力してください。'],
      ]);
    },
  );

  it.each(['00:00', '23:59', '12:05'])('開始時刻 %s は通る', (startTime) => {
    expect(issuesOf({ startTime })).toEqual([]);
  });

  it('備考は 200 文字まで（201 文字は誤り）。コードは 10 文字まで', () => {
    expect(issuesOf({ remarks: 'あ'.repeat(200) })).toEqual([]);
    expect(issuesOf({ remarks: 'あ'.repeat(201) })).toEqual([
      ['remarks', '備考は 200 文字以内で入力してください。'],
    ]);
    expect(issuesOf({ contractCode: 'C'.repeat(11) })).toEqual([
      ['contractCode', '契約コードは 10 文字以内で入力してください。'],
    ]);
  });

  it('備考は省略できる（空の文字になる）', () => {
    const result = validateCreateInput({ ...planInput(), remarks: undefined } as never);
    expect(result.ok && result.value.remarks).toBe('');
  });
});

describe('BR33.1 修正の入力の検査', () => {
  it('出荷日・契約・配合は検査せず、出力にも含めない', () => {
    const result = validateUpdateInput({
      shipDate: 'でたらめ',
      contractCode: '',
      mixNumber: '',
      plannedQuantity: '5',
      startTime: '07:00',
    } as never);
    expect(result).toEqual({
      ok: true,
      value: { plannedQuantity: '5.00', startTime: '07:00', remarks: '' },
    });
  });

  it('3 項目の誤りは、すべて集める', () => {
    const result = validateUpdateInput({
      plannedQuantity: '',
      startTime: '',
      remarks: 'あ'.repeat(201),
    });
    expect(result.ok ? [] : result.issues.map((i) => i.field)).toEqual([
      'plannedQuantity',
      'startTime',
      'remarks',
    ]);
  });
});
