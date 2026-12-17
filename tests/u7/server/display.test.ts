import { describe, expect, it } from 'vitest';
import {
  formatCriterion,
  formatDifference,
  formatJapaneseDate,
  formatSlashDate,
  shipNoText,
  slipKeyLog,
  slipLabel,
} from '../../../src/server/report/display.ts';
import { FORMULA_LINES, columnNameOf } from '../../../src/server/report/labels.ts';
import { slipWarnings } from '../../../src/server/report/warnings.ts';
import type { Bin } from '../../../src/server/master/index.ts';

describe('表示の文字（BR63.2・BR63.5）', () => {
  it.each([
    ['5', '+5%'],
    ['0', '0%'],
    ['0.0', '0.0%'],
    ['-0.0', '0.0%'],
    ['-3', '-3%'],
    ['-0.4', '-0.4%'],
    ['0.5', '+0.5%'],
    ['', ''],
  ])('差 %j は %j', (input, expected) => {
    expect(formatDifference(input)).toBe(expected);
  });

  it('空欄（null）の差は空', () => {
    expect(formatDifference(null)).toBe('');
  });

  it.each([
    ['35', '±35%'],
    ['2.50', '±2.5%'],
    ['2.00', '±2%'],
    ['0', '±0%'],
    ['0.0', '±0%'],
    ['10', '±10%'],
  ])('基準 %j は %j（整数部の 0 は落とさない）', (input, expected) => {
    expect(formatCriterion(input)).toBe(expected);
  });

  it('日付は、日付の型を通さず、文字で作る（1 日ずれない）', () => {
    expect(formatSlashDate('2026-12-01')).toBe('2026/12/01');
    expect(formatJapaneseDate('2026-12-01')).toBe('2026年12月1日');
    expect(formatJapaneseDate('2026-01-31')).toBe('2026年1月31日');
    expect(formatSlashDate('x')).toBe('x');
    expect(formatJapaneseDate('x')).toBe('x');
  });

  it('出荷No は 3 桁-2 桁、伝票を示す文・記録のキー', () => {
    const key = { shipDate: '2026-12-01', shipNo: 1, branchNo: 2, slipNo: 3 };
    expect(shipNoText(1, 2)).toBe('001-02');
    expect(slipLabel(key)).toBe('出荷日 2026-12-01 の出荷No 001-02 の伝票No 3');
    expect(slipKeyLog(key)).toBe('2026-12-01 001-02 3');
  });

  it('計算式は 22 行。列見出しは、セメント・水に丸数字を付けない', () => {
    expect(FORMULA_LINES).toHaveLength(22);
    expect(columnNameOf(1, 1)).toBe('セメント');
    expect(columnNameOf(3, 1)).toBe('水');
    expect(columnNameOf(2, 2)).toBe('混和材②');
    expect(columnNameOf(5, 3)).toBe('粗骨材③');
    expect(columnNameOf(6, 1)).toBe('混和剤①');
  });
});

function bin(n: number, category: number, isInUse = true): Bin {
  return {
    binNumber: n,
    category,
    materialName: `テスト材料${n}`,
    binSymbol: `S${n}`,
    decimalPlaces: 0,
    isInUse,
  };
}

describe('出さなかったビンの警告（BR62.3）', () => {
  const slip = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 2 };
  const prefix = '出荷日 2026-12-01 の出荷No 001-01 の伝票No 2: ';

  it('3 種を、種類の順・ビン番号の順に並べ、行頭に伝票を示す文を付ける', () => {
    const bins = new Map([
      [3, bin(3, 4)],
      [5, bin(5, 4, false)],
      [9, bin(9, 5, false)],
    ]);
    const warnings = slipWarnings({
      slip,
      batchBins: [3, 5, 7, 9],
      placed: new Set<number>(),
      bins,
    });
    expect(warnings).toEqual([
      `${prefix}ビン 3（細骨材）は細骨材の列（3 列）に入りきらないため、帳票に出していません。`,
      `${prefix}ビン 5（細骨材）は計量ビンマスタで未使用のため、帳票に出していません。`,
      `${prefix}ビン 9（粗骨材）は計量ビンマスタで未使用のため、帳票に出していません。`,
      `${prefix}ビン 7 は計量ビンマスタにないため、帳票に出していません。`,
    ]);
  });

  it('列に入ったビンには出さない。区分が範囲外の使用中ビンは警告も値も出さない', () => {
    const bins = new Map([
      [1, bin(1, 1)],
      [2, bin(2, 9)],
    ]);
    expect(slipWarnings({ slip, batchBins: [1, 2], placed: new Set([1]), bins })).toEqual([]);
  });

  it('区分が範囲外の未使用ビンは、区分名なしの文', () => {
    const bins = new Map([[2, bin(2, 9, false)]]);
    expect(slipWarnings({ slip, batchBins: [2], placed: new Set<number>(), bins })).toEqual([
      `${prefix}ビン 2 は計量ビンマスタで未使用のため、帳票に出していません。`,
    ]);
  });
});
