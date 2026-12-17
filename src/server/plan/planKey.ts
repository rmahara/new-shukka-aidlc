import type { PlanKey } from './types.ts';

// 予定のキーの文字: `{出荷日 yyyy-MM-dd}/{出荷No}/{枝番}`（数字は 0 埋めしない。例 `2026-12-01/1/1`。BR34.3）。
// 文字から整数への変換は、桁を 1 つずつ足して行う（number への変換関数を使わない。T14）。

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const KEY_PATTERN = /^(\d{4}-\d{2}-\d{2})\/(\d{1,3})\/(\d{1,2})$/;
const DAYS_IN_MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

/** 数字だけの文字を整数にする（桁を足す）。数字以外が混ざれば null。 */
export function digitsToInt(text: string): number | null {
  if (!/^[0-9]+$/.test(text)) return null;
  let value = 0;
  for (const char of text) value = value * 10 + (char.charCodeAt(0) - 48);
  return value;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** 実在する日付で、年が 2000〜2099 の `yyyy-MM-dd` か（BR30.2）。 */
export function isValidShipDate(text: string): boolean {
  const match = DATE_PATTERN.exec(text);
  if (match === null) return false;
  const year = digitsToInt(match[1] ?? '');
  const month = digitsToInt(match[2] ?? '');
  const day = digitsToInt(match[3] ?? '');
  if (year === null || month === null || day === null) return false;
  if (year < 2000 || year > 2099 || month < 1 || month > 12 || day < 1) return false;
  const limit = month === 2 && isLeapYear(year) ? 29 : (DAYS_IN_MONTH[month - 1] ?? 0);
  return day <= limit;
}

export function formatPlanKey(key: PlanKey): string {
  return `${key.shipDate}/${key.shipNo}/${key.branchNo}`;
}

/** 解析できない文字は、例外にせず null（口は数えない）。 */
export function parsePlanKey(text: string): PlanKey | null {
  const match = KEY_PATTERN.exec(text);
  if (match === null) return null;
  const shipDate = match[1] ?? '';
  const shipNo = digitsToInt(match[2] ?? '');
  const branchNo = digitsToInt(match[3] ?? '');
  if (!isValidShipDate(shipDate) || shipNo === null || branchNo === null) return null;
  if (shipNo < 1 || shipNo > 999 || branchNo < 1 || branchNo > 99) return null;
  return { shipDate, shipNo, branchNo };
}

/** 画面・記録に出す番号の表記（出荷No 3 桁・枝番 2 桁。例 `001-01`）。 */
export function formatNumbers(shipNo: number, branchNo: number): string {
  return `${String(shipNo).padStart(3, '0')}-${String(branchNo).padStart(2, '0')}`;
}

/** 宛先の予定がないときの知らせ（BR33.1）。 */
export function planNotFoundMessage(key: PlanKey): string {
  return `出荷日 ${key.shipDate} の出荷No ${formatNumbers(key.shipNo, key.branchNo)} の予定がありません（ほかの利用者が削除したかもしれません）。`;
}
