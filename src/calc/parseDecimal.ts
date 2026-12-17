import { D, type Dec } from './decimalContext.ts';

// 受け付ける 10 進の文字の書式（NFR8.21）。指数表記・16 進・NaN・Infinity・空白・先頭の + ・先頭の不要な 0 は受けない。
const DECIMAL_FORMAT = /^-?(0|[1-9][0-9]*)(\.[0-9]+)?$/;
const LEADING_ZEROS = /^0+/;
export const MAX_DECIMAL_CHARS = 40;
export const MAX_SIGNIFICANT_DIGITS = 28;

export type DecimalTextCheck = 'ok' | 'format' | 'length' | 'digits';

/** 有効数字（先頭の 0 を除いた桁数）。書式の検査のあとに呼ぶ。 */
function countSignificantDigits(text: string): number {
  const digits = text.startsWith('-') ? text.slice(1) : text;
  const dot = digits.indexOf('.');
  if (digits.charCodeAt(0) !== 48) return dot < 0 ? digits.length : digits.length - 1; // 整数部が 0 でない
  // 整数部が 0: 小数部の先頭の 0 を除く（"0" だけなら 0 桁）
  return dot < 0 ? 0 : digits.slice(dot + 1).replace(LEADING_ZEROS, '').length;
}

/** 書式・長さ・有効数字を調べる。decimal.js には、この検査を通った文字だけを渡す。 */
export function checkDecimalText(text: string): DecimalTextCheck {
  if (text.length > MAX_DECIMAL_CHARS) return 'length';
  if (!DECIMAL_FORMAT.test(text)) return 'format';
  if (
    text.length > MAX_SIGNIFICANT_DIGITS &&
    countSignificantDigits(text) > MAX_SIGNIFICANT_DIGITS
  ) {
    return 'digits';
  }
  return 'ok';
}

// 同じ文字は同じ 10 進になる（Decimal は変えられない値）ので、変換した結果を覚えて使い回す。
// 順算は、同じビンの同じ値を、バッチの数だけ繰り返し変換するため。件数に上限を置き、超えたら全部捨てる。
const PARSE_CACHE_LIMIT = 4096;
const parseCache = new Map<string, Dec>();

/** 検査済みの文字を 10 進に変える。検査を通っていない文字は、実装の誤りなので、例外にする。 */
export function parseDecimal(text: string): Dec {
  const cached = parseCache.get(text);
  if (cached !== undefined) return cached;
  if (checkDecimalText(text) !== 'ok') {
    throw new Error('parseDecimal: 検査を通っていない文字が渡された');
  }
  const parsed = new D(text);
  if (parseCache.size >= PARSE_CACHE_LIMIT) parseCache.clear();
  parseCache.set(text, parsed);
  return parsed;
}

/** null と undefined は空欄。 */
export function parseNullable(text: string | null | undefined): Dec | null {
  return text === null || text === undefined ? null : parseDecimal(text);
}
