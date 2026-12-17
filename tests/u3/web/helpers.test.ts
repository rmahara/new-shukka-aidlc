import { describe, expect, it } from 'vitest';
import {
  optionalInteger,
  partitionErrors,
  requiredCode,
} from '../../../src/web/master/clientChecks.ts';
import type { FieldIssue } from '../../../src/web/master/clientChecks.ts';
import {
  blankToNull,
  normalizeDecimalText,
  sameDecimal,
} from '../../../src/web/master/decimalText.ts';
import { changedRows, reflectConfirmMessage } from '../../../src/web/master/mixRules.ts';
import { initialMixState, isDirty, mixReducer } from '../../../src/web/master/mixState.ts';

describe('decimalText（10 進の入力を、文字のまま扱う）', () => {
  it('先頭の不要な 0 と、小数の後ろの 0 を除く。数値でない文字は、そのまま', () => {
    expect(normalizeDecimalText('007')).toBe('7');
    expect(normalizeDecimalText('0.50')).toBe('0.5');
    expect(normalizeDecimalText('337.000')).toBe('337');
    expect(normalizeDecimalText('0')).toBe('0');
    expect(normalizeDecimalText(' 1e3 ')).toBe('1e3');
  });

  it('sameDecimal: 後ろの 0 は無視。空欄どうしは一致。空欄と値は不一致。28 桁も文字のまま比べる', () => {
    expect(sameDecimal('337', '337.0')).toBe(true);
    expect(sameDecimal('', null)).toBe(true);
    expect(sameDecimal('', '0')).toBe(false);
    expect(sameDecimal('1234567890123456789.12345678', '1234567890123456789.123456780')).toBe(true);
    expect(sameDecimal('1234567890123456789.12345678', '1234567890123456789.12345679')).toBe(false);
  });

  it('blankToNull: 空欄は null、ほかは前後の空白を除く', () => {
    expect(blankToNull('  ')).toBeNull();
    expect(blankToNull(' 12.50 ')).toBe('12.50');
  });
});

describe('clientChecks', () => {
  it('requiredCode: 必須・文字数・半角英数字とハイフン', () => {
    const run = (value: string): FieldIssue[] => {
      const issues: FieldIssue[] = [];
      requiredCode(issues, 'contractCode', '契約コード', value, 10);
      return issues;
    };
    expect(run('')).toHaveLength(1);
    expect(run('C-0001')).toHaveLength(0);
    expect(run('12345678901')[0]?.message).toContain('10 文字以内');
    expect(run('ＣＣ')[0]?.message).toContain('半角英数字');
  });

  it('optionalInteger: 空欄は null。形の誤りは issues に足す。先頭の 0 は直して整数にする', () => {
    const issues: FieldIssue[] = [];
    expect(optionalInteger(issues, 'slump', 'スランプ', '', 3)).toBeNull();
    expect(optionalInteger(issues, 'slump', 'スランプ', '007', 3)).toBe(7);
    expect(issues).toHaveLength(0);
    expect(optionalInteger(issues, 'slump', 'スランプ', '1234', 3)).toBeNull();
    expect(optionalInteger(issues, 'slump', 'スランプ', '-1', 3)).toBeNull();
    expect(issues).toHaveLength(2);
  });

  it('partitionErrors: 画面に欄がある誤りと、それ以外（欄なし・知らない欄）に分ける', () => {
    const e = (field: string) => ({
      kind: 'invalid_input' as const,
      field,
      message: field,
      details: {},
    });
    const parts = partitionErrors([e('a'), e(''), e('zzz')], (f) => f === 'a');
    expect(parts.fieldErrors.map((x) => x.field)).toEqual(['a']);
    expect(parts.general.map((x) => x.field)).toEqual(['', 'zzz']);
  });
});

describe('mixState・mixRules', () => {
  it('比率・単位量の変更で「未反映」、反映で「反映済み」。見出しの変更では変わらない', () => {
    let s = initialMixState();
    expect(s.reflected).toBe(true);
    expect(isDirty(s)).toBe(false);
    s = mixReducer(s, { type: 'header', field: 'mixName', value: 'テスト' });
    expect(s.reflected).toBe(true);
    expect(isDirty(s)).toBe(true);
    s = mixReducer(s, { type: 'line', binNumber: 1, field: 'ratio', value: '60' });
    expect(s.reflected).toBe(false);
    s = mixReducer(s, { type: 'reflected', tables: [{ binNumber: 1, tableUnitQuantity: '337' }] });
    expect(s.reflected).toBe(true);
    expect(s.lines[1]).toEqual({ ratio: '60', unitQuantity: '', tableUnitQuantity: '337' });
  });

  it('reset は、入力を空に戻し、一覧の選択の印を進める', () => {
    const s = mixReducer(initialMixState(), { type: 'header', field: 'mixName', value: 'x' });
    const r = mixReducer(s, { type: 'reset' });
    expect(r.header.mixName).toBe('');
    expect(r.tableKey).toBe(s.tableKey + 1);
  });

  it('changedRows: 表示中の配合表単位量とも、単位量とも違う行だけ', () => {
    let s = initialMixState();
    s = mixReducer(s, { type: 'line', binNumber: 1, field: 'unitQuantity', value: '843' });
    s = mixReducer(s, { type: 'line', binNumber: 2, field: 'unitQuantity', value: '295' });
    const rows = changedRows(
      [
        { binNumber: 1, tableUnitQuantity: '337' },
        { binNumber: 2, tableUnitQuantity: '295.0' },
        { binNumber: 3, tableUnitQuantity: null },
      ],
      s,
    );
    expect(rows.map((r) => r.binNumber)).toEqual([1]);
  });

  it('reflectConfirmMessage: 空欄になる行は「（空欄）」と出す', () => {
    const bin = {
      binNumber: 1,
      category: 4,
      materialName: 'テスト',
      binSymbol: 'S1',
      decimalPlaces: 0,
      isInUse: true,
    };
    expect(reflectConfirmMessage([{ binNumber: 1, tableUnitQuantity: null }], [bin])).toContain(
      'S1: （空欄）',
    );
  });
});
