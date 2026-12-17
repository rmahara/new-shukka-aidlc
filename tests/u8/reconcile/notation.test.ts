import { describe, expect, it } from 'vitest';
import { normalizeText, normalizeTruth } from '../../../tools/reconcile/notation.ts';
import { smallTruth } from '../support/handTruth.ts';

describe('notation: 旧アプリの表記の対応表（値を変えない正規化だけ）', () => {
  it.each([
    ['４．５０', '4.50'],
    ['１，２３４．５', '1234.5'],
    ['1,234', '1234'],
    ['－３．５', '-3.5'],
    ['  55.2  ', '55.2'],
    ['０．０％', '0.0%'],
    ['０９：００', '09:00'],
  ])('「%s」は「%s」になる', (input, expected) => {
    expect(normalizeText(input)).toBe(expected);
  });

  it('表にない違いは直さない（3.3 と 3.30 は別の値のまま。桁を足さない）', () => {
    expect(normalizeText('3.3')).toBe('3.3');
    expect(normalizeText('3.30')).toBe('3.30');
  });

  it('桁区切りに見えないカンマ（文字の一部）は、除かない', () => {
    expect(normalizeText('テスト,車')).toBe('テスト,車');
    expect(normalizeText('1,23')).toBe('1,23');
  });

  it('何度かけても同じ結果になる（冪等）', () => {
    for (const value of ['４，５６７．８９', 'テスト車１', '　x　', '1,234']) {
      expect(normalizeText(normalizeText(value))).toBe(normalizeText(value));
    }
    const once = normalizeTruth(smallTruth());
    expect(normalizeTruth(once)).toEqual(once);
  });

  it('正解データ全体を正規化しても、元のデータは変わらない（新しい値を返す）', () => {
    const original = smallTruth();
    const snapshot = JSON.stringify(original);
    normalizeTruth(original);
    expect(JSON.stringify(original)).toBe(snapshot);
  });
});
