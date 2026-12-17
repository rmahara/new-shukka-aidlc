import { digitsToInt, isValidShipDate } from '../plan/index.ts';
import type { SlipKey } from './types.ts';

export const INVALID_TARGET_MESSAGE =
  '宛先の形が正しくありません（出荷日は yyyy-MM-dd、出荷No は 1〜999、枝番は 1〜99、伝票No は 1〜999）。';

/**
 * 宛先（URL の出荷日・出荷No・枝番・伝票No）を、形の検査と、桁ごとの整数化（number への変換関数を使わない）で読む。
 * 形が違えば null（invalid_input）。形が正しくて伝票がなければ、呼ぶ側が not_found にする。
 */
export function parseSlipTarget(
  params: Readonly<Record<string, string | undefined>>,
): SlipKey | null {
  const shipDate = params['shipDate'] ?? '';
  const shipNo = digitsToInt(params['shipNo'] ?? '');
  const branchNo = digitsToInt(params['branchNo'] ?? '');
  const slipNo = digitsToInt(params['slipNo'] ?? '');
  if (!isValidShipDate(shipDate) || shipNo === null || branchNo === null || slipNo === null) {
    return null;
  }
  if (shipNo < 1 || shipNo > 999 || branchNo < 1 || branchNo > 99) return null;
  if (slipNo < 1 || slipNo > 999) return null;
  return { shipDate, shipNo, branchNo, slipNo };
}
