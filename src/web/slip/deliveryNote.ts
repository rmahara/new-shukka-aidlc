import type { NavigateFunction } from 'react-router';
import type { SlipKey } from './types.ts';

/** 納入書の画面（u7 の S-5a）の経路。ここ 1 か所で決める。 */
export const DELIVERY_NOTE_PATH = '/reports/delivery-note';

/** 納入書の画面へ渡す、伝票のキーの付いた移り先（BR45.2。AC4.2.5）。 */
export function deliveryNoteTarget(key: SlipKey): string {
  const query = new URLSearchParams({
    shipDate: key.shipDate,
    shipNo: String(key.shipNo),
    branchNo: String(key.branchNo),
    slipNo: String(key.slipNo),
  });
  return `${DELIVERY_NOTE_PATH}?${query.toString()}`;
}

/**
 * 「納入書」ボタンの移り先。移り先は u7 の S-5a（納入書の画面）。
 * u5 は、伝票のキーを渡して開く操作だけを持つ。
 */
export function openDeliveryNote(key: SlipKey, navigate: NavigateFunction): void {
  void navigate(deliveryNoteTarget(key));
}
