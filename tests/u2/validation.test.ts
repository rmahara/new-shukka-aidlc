import { describe, expect, it } from 'vitest';
import {
  assignColumns,
  computeBackward,
  computeDeliveryNoteItems,
  computeForward,
  formatDecimal,
  judge,
  reflectMixUnitQuantities,
  type ReflectInput,
} from '../../src/calc/index.ts';
import { D } from '../../src/calc/decimalContext.ts';
import { formatFixed, serializeDecimal } from '../../src/calc/formatDecimal.ts';
import { bad, criteria, problemsOf, rb, valueOf } from './support/builders.ts';

const fields = (problems: readonly { field: string }[]): string[] => problems.map((p) => p.field);

// 入力の検査の 3 段階（NFR8.21・BR20.4）と、失敗の文（NFR8.22）。
describe('段階①: 量の上限', () => {
  it('ビン 13 個は通り、14 個は、中身を読まずに失敗にする', () => {
    const make = (count: number): ReflectInput => ({
      bins: Array.from({ length: count }, (_, i) => rb(i + 1, 1, 0, null, '1')),
    });
    expect(reflectMixUnitQuantities(make(13)).ok).toBe(true);
    const failed = problemsOf(reflectMixUnitQuantities(make(14)));
    expect(fields(failed)).toEqual(['bins']);
  });

  it('上限を超えたら、ほかの誤りは集めない（上限だけを返す）', () => {
    const input = bad<ReflectInput>({
      bins: Array.from({ length: 14 }, () => rb(99, 9, 9, 'x', 'y')),
    });
    expect(fields(problemsOf(reflectMixUnitQuantities(input)))).toEqual(['bins']);
  });

  it('バッチ 200 件・伝票 200 件・呼び方 200 文字の内側と外側', () => {
    const batches = (n: number) =>
      Array.from({ length: n }, () => ({ batchVolume: '1', measured: [] }));
    const back = (n: number) =>
      computeBackward({ bins: [], batches: batches(n), volumeSurcharge: '1' });
    expect(back(200).ok).toBe(true);
    expect(fields(problemsOf(back(201)))).toEqual(['batches']);

    const slips = (n: number) =>
      Array.from({ length: n }, (_, i) => ({
        slipKey: `S${i}`,
        quantity: '1',
        departureTime: null,
        runningCount: i,
      }));
    const note = (n: number, mixName: string) =>
      computeDeliveryNoteItems({
        targetSlipKey: 'S0',
        slips: slips(n),
        mixName,
        mixTableValues: [],
      });
    expect(note(200, 'あ'.repeat(200)).ok).toBe(true);
    expect(fields(problemsOf(note(201, 'x')))).toEqual(['slips']);
    expect(fields(problemsOf(note(1, 'あ'.repeat(201))))).toEqual(['mixName']);
  });

  it('一覧でないものも失敗にする', () => {
    expect(fields(problemsOf(reflectMixUnitQuantities(bad({ bins: 'x' }))))).toEqual(['bins']);
    expect(fields(problemsOf(reflectMixUnitQuantities(bad(null))))).toEqual(['input']);
  });
});

describe('段階②: 10 進の文字', () => {
  it.each(['1e5', '0x1f', 'NaN', 'Infinity', ' 1', '+1', '007', '', '１'])(
    '書式の誤りを、項目ごとに集める: %j',
    (text) => {
      const failed = problemsOf(reflectMixUnitQuantities({ bins: [rb(1, 1, 0, text, text)] }));
      expect(fields(failed)).toEqual(['bins[0].ratio', 'bins[0].unitQuantity']);
    },
  );

  it('数値（number）を渡しても、失敗にする', () => {
    const input = bad<ReflectInput>({ bins: [{ ...rb(1, 1, 0, null, null), unitQuantity: 5 }] });
    expect(fields(problemsOf(reflectMixUnitQuantities(input)))).toEqual(['bins[0].unitQuantity']);
  });

  it('有効数字 28 桁は通り、29 桁は失敗。文字の長さは 40 文字まで', () => {
    const ok = reflectMixUnitQuantities({ bins: [rb(1, 1, 0, null, '1'.repeat(28))] });
    expect(valueOf(ok).tableUnitQuantities[0]?.tableUnitQuantity).toBe('1'.repeat(28));
    const digits = reflectMixUnitQuantities({ bins: [rb(1, 1, 0, null, '1'.repeat(29))] });
    expect(fields(problemsOf(digits))).toEqual(['bins[0].unitQuantity']);
    const long = reflectMixUnitQuantities({ bins: [rb(1, 1, 0, null, `0.${'0'.repeat(40)}1`)] });
    expect(fields(problemsOf(long))).toEqual(['bins[0].unitQuantity']);
  });
});

describe('段階③: 範囲と関係', () => {
  it('複数の誤りを、1 回で全部返す（最初の 1 件で止めない）', () => {
    const input: ReflectInput = {
      bins: [
        rb(1, 1, 5, '101', '-1'), // 桁 5・比率 101・マイナスの単位量
        rb(1, 7, 0, null, null), // ビン番号の重複・区分 7
        rb(14, 1, 0, '-0.5', null), // ビン番号 14・マイナスの比率
      ],
    };
    const failed = problemsOf(reflectMixUnitQuantities(input));
    expect(fields(failed).sort()).toEqual(
      [
        'bins[0].decimalPlaces',
        'bins[0].ratio',
        'bins[0].unitQuantity',
        'bins[1].binNumber',
        'bins[1].category',
        'bins[2].binNumber',
        'bins[2].ratio',
      ].sort(),
    );
  });

  it('範囲の境界は通る（比率 0 と 100、桁 0 と 4、ビン番号 1 と 13、区分 1 と 6）', () => {
    const result = reflectMixUnitQuantities({
      bins: [rb(1, 1, 0, '0', '0'), rb(2, 1, 4, '100', '1'), rb(13, 6, 0, null, null)],
    });
    expect(result.ok).toBe(true);
  });

  it('assignColumns: 区分がない・usedInMix が真偽でないビンは失敗', () => {
    const failed = problemsOf(
      assignColumns(
        bad([
          { binNumber: 1, usedInMix: true },
          { binNumber: 2, category: 1, usedInMix: 'yes' },
        ]),
      ),
    );
    expect(fields(failed)).toEqual(['bins[0].category', 'bins[1].usedInMix']);
  });

  it('judge: 差の桁・基準・伝票の値の誤りを集める', () => {
    const failed = problemsOf(
      judge({
        bins: [],
        quantity: '10',
        volumeSurcharge: '1',
        criteria: criteria({ 1: '-1', 4: 'abc' }, 3),
      }),
    );
    expect(fields(failed).sort()).toEqual(
      ['criteria.differenceDigits', 'criteria.thresholds[1]', 'criteria.thresholds[4]'].sort(),
    );
  });

  it('computeBackward: bins にないビン番号・バッチ内の重複を失敗にする', () => {
    const failed = problemsOf(
      computeBackward({
        bins: [{ binNumber: 1, category: 1, decimalPlaces: 0 }],
        batches: [
          {
            batchVolume: '1',
            measured: [
              { binNumber: 2, value: '5', surfaceWaterRate: null },
              { binNumber: 1, value: '5', surfaceWaterRate: null },
              { binNumber: 1, value: '6', surfaceWaterRate: null },
            ],
          },
        ],
        volumeSurcharge: '1',
      }),
    );
    expect(fields(failed)).toEqual([
      'batches[0].measured[0].binNumber',
      'batches[0].measured[2].binNumber',
    ]);
  });

  it('computeDeliveryNoteItems: 識別子の重複・発時刻の形・累計台数・マイナスの製造量を失敗にする', () => {
    const failed = problemsOf(
      computeDeliveryNoteItems({
        targetSlipKey: 'A',
        slips: [
          { slipKey: 'A', quantity: '4', departureTime: '8:00', runningCount: 1 },
          { slipKey: 'A', quantity: '-1', departureTime: '24:00', runningCount: 1.5 },
        ],
        mixName: null,
        mixTableValues: [],
      }),
    );
    expect(fields(failed).sort()).toEqual(
      [
        'slips[0].departureTime',
        'slips[1].slipKey',
        'slips[1].quantity',
        'slips[1].departureTime',
        'slips[1].runningCount',
      ].sort(),
    );
  });

  it('computeForward: 容積割増・練量のマイナスは、失敗にしない（BR20.5）', () => {
    const result = computeForward({ bins: [], volumeSurcharge: '-1', batchVolume: '-2' });
    expect(result.ok).toBe(true);
  });
});

describe('失敗の文に、入力の値を入れない（NFR8.22）', () => {
  it('Problem.message は固定の文で、入力の文字を含まない', () => {
    const secret = '取引先ABC-9876';
    const failed = problemsOf(reflectMixUnitQuantities({ bins: [rb(1, 1, 0, secret, secret)] }));
    expect(failed.length).toBe(2);
    for (const problem of failed) {
      expect(problem.message).not.toContain(secret);
      expect(problem.message).not.toContain('9876');
    }
  });
});

describe('formatDecimal（BR27.1・T17）', () => {
  const text = (value: string | null, digits: number) => valueOf(formatDecimal(value, digits));

  it('桁 0〜4 の固定桁にする（末尾の 0 を残す）', () => {
    expect(text('2.5', 0)).toBe('3');
    expect(text('2.5', 1)).toBe('2.5');
    expect(text('2.5', 2)).toBe('2.50');
    expect(text('2.5', 3)).toBe('2.500');
    expect(text('2.5', 4)).toBe('2.5000');
  });

  it('0 から遠ざかる向きに丸める（正の数も負の数も）', () => {
    expect(text('1.005', 2)).toBe('1.01');
    expect(text('-1.005', 2)).toBe('-1.01');
  });

  it('空欄は空の文字', () => {
    expect(text(null, 2)).toBe('');
  });

  it('−0.004 を 2 桁にしても、−0.00 とは書かない', () => {
    expect(text('-0.004', 2)).toBe('0.00');
    expect(text('-0', 0)).toBe('0');
  });

  it('指数表記にならない', () => {
    expect(text('0.0000001', 4)).toBe('0.0000');
    expect(serializeDecimal(new D('0.0000001'))).toBe('0.0000001');
    expect(serializeDecimal(new D(`1${'0'.repeat(20)}`))).toBe(`1${'0'.repeat(20)}`);
    expect(formatFixed(new D(`1${'0'.repeat(20)}`), 2)).toBe(`1${'0'.repeat(20)}.00`);
  });

  it('serializeDecimal: 空欄は null のまま、0 と空欄を区別する', () => {
    expect(serializeDecimal(null)).toBeNull();
    expect(serializeDecimal(new D(0))).toBe('0');
    expect(serializeDecimal(new D('-0'))).toBe('0');
  });

  it('桁が 0〜4 の整数でないとき、値の書式が誤りのときは、例外にせず失敗にする', () => {
    for (const digits of [-1, 5, 1.5, Number.NaN]) {
      expect(fields(problemsOf(formatDecimal('1', digits)))).toEqual(['digits']);
    }
    expect(fields(problemsOf(formatDecimal('1e5', 2)))).toEqual(['value']);
    expect(fields(problemsOf(formatDecimal('x', 9)))).toEqual(['digits', 'value']);
  });
});
