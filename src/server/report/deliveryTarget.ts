import { parseSlipKey } from '../slip/index.ts';
import type { SlipKey } from '../slip/index.ts';

// 納入書の宛先（パスの 4 つの値）の検査（BR65.1）。u5 の parseSlipKey と同じ形（実在する日付・範囲）。

export const INVALID_DELIVERY_TARGET_MESSAGE =
  '納入書を出す伝票の指定が正しくありません。出荷日（yyyy-MM-dd）・出荷No・枝番・伝票No を指定してください。';

const PARTS = ['shipDate', 'shipNo', 'branchNo', 'slipNo'] as const;

/** 4 つの値が、それぞれ「/」を含まず、伝票のキーとして読めること。読めなければ null。 */
export function parseDeliveryTarget(
  params: Readonly<Record<string, string | undefined>>,
): SlipKey | null {
  const values: string[] = [];
  for (const name of PARTS) {
    const value = Object.hasOwn(params, name) ? params[name] : undefined;
    if (typeof value !== 'string' || value.includes('/')) return null;
    values.push(value);
  }
  return parseSlipKey(values.join('/'));
}
