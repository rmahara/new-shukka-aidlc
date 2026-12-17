import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { D } from '../../src/calc/decimalContext.ts';
import { checkDecimalText, parseDecimal } from '../../src/calc/parseDecimal.ts';
import { roundTo } from '../../src/calc/round.ts';

// 丸めの境界・書式の検査・専用の 10 進の設定（BR20.1・BR20.2、NFR1.3・NFR1.4・NFR8.21）。
describe('roundTo（BR20.2: 0 から遠ざかる向き）', () => {
  it('…5 ちょうどは、0 から遠ざかる向きに丸める', () => {
    expect(roundTo(new D('0.5'), 0).toFixed()).toBe('1');
    expect(roundTo(new D('2.5'), 0).toFixed()).toBe('3');
    expect(roundTo(new D('175.595'), 1).toFixed()).toBe('175.6');
    expect(roundTo(new D('50.15'), 1).toFixed()).toBe('50.2');
  });

  it('負の数も、絶対値の大きい側へ丸める', () => {
    expect(roundTo(new D('-0.5'), 0).toFixed()).toBe('-1');
    expect(roundTo(new D('-2.345'), 2).toFixed()).toBe('-2.35');
  });

  it('5 に満たない端数は切り捨てる', () => {
    expect(roundTo(new D('2.4999'), 0).toFixed()).toBe('2');
    expect(roundTo(new D('-0.004'), 2).isZero()).toBe(true);
  });

  it('桁より少ない小数は、そのまま', () => {
    expect(roundTo(new D('1.5'), 3).toFixed()).toBe('1.5');
  });
});

describe('checkDecimalText（NFR8.21）', () => {
  it.each(['0', '7', '-3', '0.5', '-0.001', '123456789.123456789', '10'])(
    '受け付ける: %s',
    (text) => {
      expect(checkDecimalText(text)).toBe('ok');
    },
  );

  it.each([
    '1e5',
    '1E-3',
    '0x1f',
    'NaN',
    'Infinity',
    '-Infinity',
    '',
    ' 1',
    '1 ',
    '+1',
    '007',
    '00.5',
    '1.',
    '.5',
    '1,000',
    '１２',
  ])('書式の誤り: %j', (text) => {
    expect(checkDecimalText(text)).toBe('format');
  });

  it('末尾の改行も書式の誤り', () => {
    expect(checkDecimalText('1\n')).toBe('format');
  });

  it('有効数字は 28 桁まで（28 桁は通り、29 桁は失敗）', () => {
    expect(checkDecimalText('1'.repeat(28))).toBe('ok');
    expect(checkDecimalText('1'.repeat(29))).toBe('digits');
    expect(checkDecimalText(`0.${'1'.repeat(28)}`)).toBe('ok');
    expect(checkDecimalText(`0.${'1'.repeat(29)}`)).toBe('digits');
  });

  it('文字の長さは 40 文字まで', () => {
    expect(checkDecimalText(`0.${'0'.repeat(37)}1`)).toBe('ok'); // 40 文字、有効数字 1 桁
    expect(checkDecimalText(`0.${'0'.repeat(38)}1`)).toBe('length'); // 41 文字
  });
});

describe('parseDecimal と専用の設定（T16）', () => {
  it('検査を通っていない文字は、例外にする（実装の誤り）', () => {
    expect(() => parseDecimal('1e5')).toThrow();
  });

  it('有効数字 28 桁の値を、そのまま持つ', () => {
    const text = '1234567890123456789012345678';
    expect(parseDecimal(text).toFixed()).toBe(text);
  });

  it('ほかの Decimal の設定を変えても、u2 の結果は変わらない', () => {
    const other = Decimal.clone({ precision: 5, rounding: Decimal.ROUND_DOWN });
    other.set({ precision: 3, rounding: Decimal.ROUND_FLOOR });
    Decimal.set({ precision: 4, rounding: Decimal.ROUND_FLOOR });
    try {
      expect(new D(1).div(3).toFixed()).toBe('0.3333333333333333333333333333');
      expect(roundTo(new D('2.5'), 0).toFixed()).toBe('3');
    } finally {
      Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP });
    }
  });
});
