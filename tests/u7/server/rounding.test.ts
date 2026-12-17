import { describe, expect, it } from 'vitest';
import { formatDecimal } from '../../../src/calc/index.ts';
import { D as U2D } from '../../../src/calc/decimalContext.ts';
import { D, roundFixed, sumDecimals } from '../../../src/server/report/decimal.ts';
import { ReportCalcProblem } from '../../../src/server/report/errors.ts';

describe('10 進の部品（NFR1.12・NFR8.60）', () => {
  it('u2 の D と同じ設定（精度・丸め）を持つ', () => {
    expect(D.precision).toBe(U2D.precision);
    expect(D.rounding).toBe(U2D.rounding);
    expect(D).not.toBe(U2D); // 複製を 1 つだけ持つ（u2 のものを共有しない）
  });

  const samples = ['0.5', '2.5', '-0.5', '-0.0001', '0', '12345.67891', '1.00005', '0.00004'];
  it.each([0, 1, 2, 3, 4])('roundFixed は u2 の formatDecimal と、桁 %i で一致する', (digits) => {
    for (const text of samples) {
      const expected = formatDecimal(text, digits);
      expect(expected.ok).toBe(true);
      if (expected.ok) expect(roundFixed(text, digits, 'x')).toBe(expected.value);
    }
  });

  it('有効数字 28 桁の値でも一致する', () => {
    const text = '1234567890123456789012345.678';
    const expected = formatDecimal(text, 2);
    expect(expected.ok && roundFixed(text, 2, 'x')).toBe(expected.ok ? expected.value : null);
  });

  it('桁 5 は、0 から遠ざかる向きで丸める（手計算の期待）', () => {
    expect(roundFixed('1.000005', 5, 'x')).toBe('1.00001');
    expect(roundFixed('1.5', 5, 'x')).toBe('1.50000');
    expect(roundFixed('-0.000005', 5, 'x')).toBe('-0.00001');
    expect(roundFixed('-0.000004', 5, 'x')).toBe('0.00000'); // -0 は 0
    expect(roundFixed('0', 0, 'x')).toBe('0');
  });

  it('足し算は 2 進の浮動小数点の誤差を出さない（0.1 + 0.2）', () => {
    expect(sumDecimals(['0.1', '0.2'], 'x')).toBe('0.3');
    expect(sumDecimals(['0.10', null, '0.20'], 'x')).toBe('0.3');
    expect(sumDecimals(['1234567890.123456789', '0.000000001'], 'x')).toBe('1234567890.12345679');
  });

  it('値がなければ null。指数表記にしない', () => {
    expect(sumDecimals([null, null], 'x')).toBeNull();
    expect(sumDecimals([], 'x')).toBeNull();
    expect(sumDecimals(['0.0000001', '0.0000002'], 'x')).toBe('0.0000003');
  });

  it.each(['1e5x', '1e5', 'NaN', '1'.repeat(41), '', '-', '0x10', ' 1', '1,5'])(
    '壊れた値 %j は、値を含まない ReportCalcProblem になる',
    (text) => {
      for (const run of [
        () => sumDecimals(['1', text], 'bins[0].settingTotal'),
        () => roundFixed(text, 2, 'bins[0].value'),
      ]) {
        let caught: unknown;
        try {
          run();
        } catch (error: unknown) {
          caught = error;
        }
        expect(caught).toBeInstanceOf(ReportCalcProblem);
        const error = caught as ReportCalcProblem;
        expect(error.message).not.toContain(text === '' ? '\u0000' : text);
        expect(JSON.stringify(error.problems)).not.toContain(text === '' ? '\u0000' : text);
        expect(error.problems[0]?.field).toMatch(/^bins\[0\]/);
        expect((error as { cause?: unknown }).cause).toBeUndefined();
      }
    },
  );
});
