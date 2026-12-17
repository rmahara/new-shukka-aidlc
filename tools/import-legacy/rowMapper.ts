import {
  decimalShape,
  isPositiveDecimal,
  normalizeDecimalText,
  toFixedDecimalText,
} from '../../src/server/db/decimalCodec.ts';
import type { Problem, ReasonKind } from '../common/errors.ts';

// 1 行の変換に使う小さな部品。問題は、理由の種類と列の名前だけで表す（値を持たない）。10 進は文字のまま扱う。

export type SqlValue = string | number | null;
export type NewRow = Record<string, SqlValue>;
export type LegacyRow = Readonly<Record<string, unknown>>;

const DATE_FORM = /^20[0-9][0-9]-[0-1][0-9]-[0-3][0-9]$/;
const TIME_FORM = /^[0-2][0-9]:[0-5][0-9]$/;
const MAX_TIME = '23:59';
const KEY_FORM = /^[\x20-\x7e]{1,40}$/;

export interface DecimalSpec {
  readonly required: boolean;
  /** 小数の桁をそろえる桁数（足りないだけなら補正。丸めが要る値は失敗）。 */
  readonly places?: number;
  readonly maxInteger?: number;
  readonly maxFraction?: number;
  readonly positive?: boolean;
}

/** 行のキーの文字。短い ASCII だけを通し、それ以外は `?`（値を出さない）。 */
export function keyText(raw: LegacyRow, columns: readonly string[]): string {
  const parts = columns.map((c) => {
    const v = raw[c];
    const text = typeof v === 'number' ? String(v) : typeof v === 'string' ? v : '?';
    return KEY_FORM.test(text) ? text : '?';
  });
  return parts.join('/');
}

export class RowMapper {
  readonly problems: Problem[] = [];
  readonly padded: string[] = [];
  private readonly table: string;
  private readonly key: string;

  constructor(table: string, key: string) {
    this.table = table;
    this.key = key;
  }

  fail(column: string, reason: ReasonKind): void {
    this.problems.push({ table: this.table, column, key: this.key, reason });
  }

  text(column: string, v: unknown, required: boolean): string {
    if (v === null || v === undefined) {
      if (required) this.fail(column, 'null');
      else this.padded.push(this.table + '.' + column + ':null-to-empty');
      return '';
    }
    if (typeof v !== 'string') {
      this.fail(column, 'type');
      return '';
    }
    if (required && v === '') this.fail(column, 'null');
    return v;
  }

  int(column: string, v: unknown, min: number, max: number, required = true): number | null {
    if (v === null || v === undefined) {
      if (required) this.fail(column, 'null');
      return null;
    }
    if (typeof v !== 'number' || !Number.isInteger(v)) {
      this.fail(column, 'type');
      return null;
    }
    if (v < min || v > max) this.fail(column, 'range');
    return v;
  }

  date(column: string, v: unknown): string {
    const text = this.text(column, v, true);
    if (text !== '' && !DATE_FORM.test(text)) this.fail(column, 'shape');
    return text;
  }

  time(column: string, v: unknown): string {
    const text = this.text(column, v, true);
    if (text !== '' && (!TIME_FORM.test(text) || text > MAX_TIME)) this.fail(column, 'shape');
    return text;
  }

  /** 10 進の文字。空・NULL は、必須でなければ null。 */
  decimal(column: string, v: unknown, spec: DecimalSpec): string | null {
    if (v === null || v === undefined || v === '') {
      if (spec.required) this.fail(column, 'null');
      return null;
    }
    if (typeof v !== 'string') {
      this.fail(column, 'type');
      return null;
    }
    const fixed = this.fixPlaces(column, v, spec.places);
    if (fixed === null) return null;
    this.checkRange(column, fixed, spec);
    return fixed;
  }

  private fixPlaces(column: string, v: string, places: number | undefined): string | null {
    const shape = decimalShape(v);
    if (shape === null || normalizeDecimalText(v) === null) {
      this.fail(column, 'shape');
      return null;
    }
    if (places === undefined || shape.fractionDigits === places) return v;
    // 桁が足りないだけが補正。丸めが要る値（小数が長い）は失敗にする。
    const fixed = toFixedDecimalText(v, places);
    if (fixed === null) {
      this.fail(column, 'shape');
      return null;
    }
    this.padded.push(this.table + '.' + column);
    return fixed;
  }

  private checkRange(column: string, text: string, spec: DecimalSpec): void {
    const shape = decimalShape(text);
    if (shape === null) return;
    const tooLong =
      (spec.maxInteger !== undefined && shape.integerDigits > spec.maxInteger) ||
      (spec.maxFraction !== undefined && shape.fractionDigits > spec.maxFraction);
    if (tooLong || (spec.positive === true && !isPositiveDecimal(text))) {
      this.fail(column, 'range');
    }
  }
}
