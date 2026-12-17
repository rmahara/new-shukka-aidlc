import { describe, expect, it } from 'vitest';
import { checkBatch } from '../../../src/web/batch/batchChecks.ts';
import { blankLines, padDecimal } from '../../../src/web/batch/batchLines.ts';
import type { BatchForm, BinInfo, LineForms } from '../../../src/web/batch/types.ts';
import { BINS } from './support.tsx';

const bins: BinInfo[] = BINS;
const form: BatchForm = {
  slipId: '1-1-1',
  batchNo: '1',
  dailyBatchCount: '1',
  weighTime: '08:30',
  batchVolume: '2',
};
const lines = (patch: LineForms = {}): LineForms => ({ ...blankLines(bins), ...patch });
const row = (settingValue: string, measuredValue: string, surfaceWaterRate = '') => ({
  settingValue,
  measuredValue,
  surfaceWaterRate,
});

describe('padDecimal（文字の操作だけ）', () => {
  it.each([
    ['5', 1, '5.0'],
    ['5.', 2, '5.00'],
    ['1.5', 2, '1.50'],
    ['1.5', 0, '1.5'],
    ['1.25', 1, '1.25'],
    ['abc', 1, 'abc'],
    ['-1', 1, '-1'],
    [' 7 ', 1, '7.0'],
    ['', 1, ''],
  ])('%j を小数 %i 桁 → %j', (text, places, expected) => {
    expect(padDecimal(text, places)).toBe(expected);
  });
});

describe('checkBatch', () => {
  it('正しい入力は誤りなし', () => {
    expect(checkBatch(form, bins, lines({ 1: row('100', '99') }), false)).toEqual([]);
  });

  it('バッチ単位の誤り（番号・時刻・練量）', () => {
    const issues = checkBatch(
      {
        ...form,
        slipId: '',
        batchNo: '100',
        dailyBatchCount: '0',
        weighTime: '',
        batchVolume: '100',
      },
      bins,
      lines({ 1: row('1', '1') }),
      false,
    );
    expect(issues.map((i) => i.field)).toEqual([
      'slipId',
      'batchNo',
      'dailyBatchCount',
      'weighTime',
      'batchVolume',
    ]);
  });

  it('修正では、伝票・バッチ数を検査しない', () => {
    const issues = checkBatch(
      { ...form, slipId: '', batchNo: '' },
      bins,
      lines({ 1: row('1', '1') }),
      true,
    );
    expect(issues).toEqual([]);
  });

  it('骨材でないビンの表面水率・対の欠け・桁の誤りを、ビンの欄に出す', () => {
    const issues = checkBatch(
      form,
      bins,
      lines({ 1: row('1', '1', '2'), 2: row('', '3'), 3: row('1', '1', '100') }),
      false,
    );
    expect(issues.map((i) => i.field)).toEqual([
      'line-1-surfaceWaterRate',
      'line-2-settingValue',
      'line-3-surfaceWaterRate',
    ]);
    expect(JSON.stringify(issues)).not.toContain('100');
  });

  it('修正で、保存済みと同じ値は、桁が変わったあとでも通す', () => {
    const saved = lines({ 1: row('1.50', '2') });
    expect(checkBatch(form, bins, lines({ 1: row('1.50', '2') }), true, saved)).toEqual([]);
    expect(
      checkBatch(form, bins, lines({ 1: row('1.60', '2') }), true, saved).map((i) => i.field),
    ).toEqual(['line-1-settingValue']);
  });
});
