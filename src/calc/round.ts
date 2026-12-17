import { D, type Dec } from './decimalContext.ts';

/** BR20.2 の丸め。0 から遠ざかる向きで、小数点以下 places 桁にする。丸めは、この関数だけを通す。 */
export function roundTo(value: Dec, places: number): Dec {
  return value.toDecimalPlaces(places, D.ROUND_HALF_UP);
}
