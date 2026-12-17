import { describe, expect, it } from 'vitest';
import {
  decimalCompare,
  decimalEquals,
  decimalShape,
  normalizeDecimalText,
} from '../../../src/server/db/decimalCodec.ts';

describe('normalizeDecimalText（先頭の不要な 0 を直す）', () => {
  it.each([
    ['007', '7'],
    ['0', '0'],
    ['000', '0'],
    ['00.5', '0.5'],
    ['0.50', '0.50'],
    ['100.3', '100.3'],
    ['1.015', '1.015'],
  ])('%s は %s になる', (input, expected) => {
    expect(normalizeDecimalText(input)).toBe(expected);
  });

  it.each([
    ['空', ''],
    ['符号', '-1'],
    ['先頭の +', '+1'],
    ['指数', '1e3'],
    ['全角', '１２'],
    ['カンマ', '1,000'],
    ['小数点だけ', '.'],
    ['小数点で終わる', '1.'],
    ['空白つき', ' 1'],
  ])('受け付けない: %s', (_name, input) => {
    expect(normalizeDecimalText(input)).toBeNull();
  });

  it('有効数字 28 桁は受け付け、29 桁は桁あふれ', () => {
    expect(normalizeDecimalText('1'.repeat(28))).toBe('1'.repeat(28));
    expect(normalizeDecimalText('1'.repeat(29))).toBeNull();
  });

  it('文字の長さが 40 を超えると受け付けない', () => {
    expect(normalizeDecimalText(`0.${'0'.repeat(40)}1`)).toBeNull();
  });
});

describe('decimalShape（整数部・小数部の桁数）', () => {
  it('桁数を返す', () => {
    expect(decimalShape('123.45')).toEqual({ integerDigits: 3, fractionDigits: 2 });
    expect(decimalShape('7')).toEqual({ integerDigits: 1, fractionDigits: 0 });
  });

  it('書式に合わなければ null', () => {
    expect(decimalShape('-1')).toBeNull();
  });
});

describe('decimalEquals（数値としての一致）', () => {
  it('337 と 337.0 は等しい', () => {
    expect(decimalEquals('337', '337.0')).toBe(true);
    expect(decimalEquals('0.50', '0.5')).toBe(true);
  });

  it('値が違えば等しくない', () => {
    expect(decimalEquals('337', '338')).toBe(false);
  });

  it('空欄どうしは等しい。片方だけ空欄なら等しくない', () => {
    expect(decimalEquals(null, null)).toBe(true);
    expect(decimalEquals(null, '0')).toBe(false);
    expect(decimalEquals('0', null)).toBe(false);
  });

  it('28 桁の値を正確に比べる（number では区別できない差）', () => {
    const a = '1234567890123456789012345678';
    const b = '1234567890123456789012345679';
    expect(decimalEquals(a, a)).toBe(true);
    expect(decimalEquals(a, b)).toBe(false);
  });

  it('書式に合わない文字は、何とも等しくない', () => {
    expect(decimalEquals('abc', 'abc')).toBe(false);
  });
});

describe('decimalCompare', () => {
  it('大小を返す', () => {
    expect(decimalCompare('1.5', '1.50')).toBe(0);
    expect(decimalCompare('2', '10')).toBe(-1);
    expect(decimalCompare('100.1', '100')).toBe(1);
  });

  it('書式に合わなければ null', () => {
    expect(decimalCompare('x', '1')).toBeNull();
  });
});
