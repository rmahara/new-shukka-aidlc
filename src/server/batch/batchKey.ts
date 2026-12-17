import { formatNumbers } from '../plan/index.ts';
import type { BatchKey, SlipKey } from './types.ts';

/** 記録・知らせに出す伝票のキーの表記（例 `2026-12-01 001-01 2`）。 */
export function slipKeyText(key: SlipKey): string {
  return `${key.shipDate} ${formatNumbers(key.shipNo, key.branchNo)} ${key.slipNo}`;
}

/** 記録に出すバッチのキーの表記（伝票のキーにバッチ数を足す。例 `2026-12-01 001-01 2 3`）。 */
export function batchKeyText(key: BatchKey): string {
  return `${slipKeyText(key)} ${key.batchNo}`;
}

/** 宛先のバッチがないときの知らせ（BR52.5・BR53.1）。 */
export function batchNotFoundMessage(key: BatchKey): string {
  return `出荷日 ${key.shipDate} の出荷No ${formatNumbers(key.shipNo, key.branchNo)} の伝票No ${key.slipNo} のバッチ数 ${key.batchNo} がありません（ほかの利用者が削除したかもしれません）。`;
}

/** 登録する伝票がないときの知らせ（BR50.3）。 */
export function slipMissingMessage(key: SlipKey): string {
  return `出荷日 ${key.shipDate} の出荷No ${formatNumbers(key.shipNo, key.branchNo)} の伝票No ${key.slipNo} の出荷実績がありません（ほかの利用者が削除したかもしれません）。`;
}
