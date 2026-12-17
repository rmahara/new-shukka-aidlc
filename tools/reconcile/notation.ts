import type { Truth } from './truthSchema.ts';

// 旧アプリの表記と、固定桁の文字の対応表（NFR7.58）。値を変えない正規化だけ。表にあるものだけを直し、
// 表にない違いは直さず、差として残す。何度かけても同じ結果になる（冪等）。

const FULL_WIDTH_DIGITS = '０１２３４５６７８９';

/** 対応表（1 文字ずつ）。 */
const CHAR_TABLE: Readonly<Record<string, string>> = {
  '．': '.',
  '－': '-',
  '−': '-',
  '％': '%',
  '：': ':',
  '，': ',',
};

const THOUSANDS = /^[0-9]{1,3}(,[0-9]{3})+(\.[0-9]+)?$/;

function mapChar(ch: string): string {
  const digit = FULL_WIDTH_DIGITS.indexOf(ch);
  if (digit >= 0) return String(digit);
  return CHAR_TABLE[ch] ?? ch;
}

/** 1 つの値を正規化する。前後の空白を除き、全角の数字・記号を半角にし、桁区切りのカンマを除く。 */
export function normalizeText(value: string): string {
  const half = [...value].map(mapChar).join('').trim();
  return THOUSANDS.test(half) ? half.replaceAll(',', '') : half;
}

function normalizeCells(cells: readonly string[]): string[] {
  return cells.map(normalizeText);
}

/** 正解データ全体を正規化した、新しい値を返す。 */
export function normalizeTruth(truth: Truth): Truth {
  return {
    ...truth,
    deliveryNotes: truth.deliveryNotes.map((note) => ({
      ...note,
      items: Object.fromEntries(
        Object.entries(note.items).map(([name, value]) => [name, normalizeText(value)]),
      ),
    })),
    unitWeighing: truth.unitWeighing.map((slip) => ({
      ...slip,
      rows: slip.rows.map((row) => ({ ...row, cells: normalizeCells(row.cells) })),
    })),
  };
}
