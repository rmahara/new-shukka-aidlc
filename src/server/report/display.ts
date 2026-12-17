import { digitsToInt } from '../plan/index.ts';

// 表示のための文字の操作（BR63.2・BR63.4・BR63.5）。数値には直さない（Number を使わない）。

const NONZERO_DIGIT = /[1-9]/;

/** 差の表記。0 は符号なしで「0%」（桁があれば「0.0%」）、正は「+1%」、負は「-1%」。空欄は空の文字。 */
export function formatDifference(text: string | null): string {
  if (text === null || text === '') return '';
  if (!NONZERO_DIGIT.test(text)) return `${text.replace(/^-/, '')}%`;
  return text.startsWith('-') ? `${text}%` : `+${text}%`;
}

/** 合否判定基準の表記。「±」＋ 小数部の末尾の 0 を落とした値 ＋「%」（35 → 「±35%」、2.50 → 「±2.5%」）。 */
export function formatCriterion(threshold: string): string {
  const trimmed = threshold.includes('.')
    ? threshold.replace(/0+$/, '').replace(/\.$/, '')
    : threshold;
  return `±${trimmed === '' ? '0' : trimmed}%`;
}

/** `2026-12-01` → `2026/12/01`（日付の型を通さない。1 日ずれない）。形が違えばそのまま。 */
export function formatSlashDate(date: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date.replaceAll('-', '/') : date;
}

/** `2026-12-01` → `2026年12月1日`（月日はゼロ埋めなし）。形が違えばそのまま。 */
export function formatJapaneseDate(date: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (match === null) return date;
  const month = digitsToInt(match[2] ?? '');
  const day = digitsToInt(match[3] ?? '');
  if (month === null || day === null) return date;
  return `${match[1]}年${month}月${day}日`;
}

/** 出荷No-枝番（3 桁・2 桁。例 `001-01`）。 */
export function shipNoText(shipNo: number, branchNo: number): string {
  return `${String(shipNo).padStart(3, '0')}-${String(branchNo).padStart(2, '0')}`;
}

/** 伝票を示す文（失敗・警告の行頭。値は含まない）。例 `出荷日 2026-12-01 の出荷No 001-01 の伝票No 2`。 */
export function slipLabel(slip: {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}): string {
  return `出荷日 ${slip.shipDate} の出荷No ${shipNoText(slip.shipNo, slip.branchNo)} の伝票No ${slip.slipNo}`;
}

/** 記録に出す、伝票のキーの表記（例 `2026-12-01 001-01 2`。u5 の slipKeyText と同じ形）。 */
export function slipKeyLog(slip: {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}): string {
  return `${slip.shipDate} ${shipNoText(slip.shipNo, slip.branchNo)} ${slip.slipNo}`;
}
