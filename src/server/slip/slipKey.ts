import { digitsToInt, formatNumbers, isValidShipDate } from '../plan/index.ts';
import type { PlanKey, SlipKey } from './types.ts';

// 伝票のキーの文字: `{出荷日 yyyy-MM-dd}/{出荷No}/{枝番}/{伝票No}`（数字は 0 埋めしない。例 `2026-12-01/1/1/2`。BR43.3）。
// 文字から整数への変換は、u4 の digitsToInt（桁を足す）を使う。

const KEY_PATTERN = /^(\d{4}-\d{2}-\d{2})\/(\d{1,3})\/(\d{1,2})\/(\d{1,3})$/;

export function formatSlipKey(key: SlipKey): string {
  return `${key.shipDate}/${key.shipNo}/${key.branchNo}/${key.slipNo}`;
}

/** 解析できない文字は、例外にせず null（口は数えない）。 */
export function parseSlipKey(text: string): SlipKey | null {
  const match = KEY_PATTERN.exec(text);
  if (match === null) return null;
  const shipDate = match[1] ?? '';
  const shipNo = digitsToInt(match[2] ?? '');
  const branchNo = digitsToInt(match[3] ?? '');
  const slipNo = digitsToInt(match[4] ?? '');
  if (!isValidShipDate(shipDate) || shipNo === null || branchNo === null || slipNo === null) {
    return null;
  }
  if (shipNo < 1 || shipNo > 999 || branchNo < 1 || branchNo > 99) return null;
  if (slipNo < 1 || slipNo > 999) return null;
  return { shipDate, shipNo, branchNo, slipNo };
}

export function planKeyOf(key: SlipKey): PlanKey {
  return { shipDate: key.shipDate, shipNo: key.shipNo, branchNo: key.branchNo };
}

/** 記録・知らせに出すキーの表記（例 `2026-12-01 001-01 2`）。 */
export function slipKeyText(key: SlipKey): string {
  return `${key.shipDate} ${formatNumbers(key.shipNo, key.branchNo)} ${key.slipNo}`;
}

/** 宛先の伝票がないときの知らせ（BR42.1）。 */
export function slipNotFoundMessage(key: SlipKey): string {
  return `出荷日 ${key.shipDate} の出荷No ${formatNumbers(key.shipNo, key.branchNo)} の伝票No ${key.slipNo} がありません（ほかの利用者が削除したかもしれません）。`;
}
