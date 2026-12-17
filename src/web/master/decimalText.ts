// 10 進の入力を、文字のまま扱う小さな部品。number には変換しない（T14）。

/** 先頭の不要な 0・小数の後ろの 0 を除いた形。数値でない文字は、前後の空白だけ除いて返す。 */
export function normalizeDecimalText(raw: string): string {
  const text = raw.trim();
  const match = /^(\d+)(?:\.(\d*))?$/.exec(text);
  if (match === null) return text;
  const integer = (match[1] ?? '').replace(/^0+(?=\d)/, '');
  const fraction = (match[2] ?? '').replace(/0+$/, '');
  return fraction === '' ? integer : `${integer}.${fraction}`;
}

/** 10 進の数値の一致（後ろの 0 は無視。空欄どうしは一致。空欄と値は不一致）。 */
export function sameDecimal(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = (a ?? '').trim();
  const right = (b ?? '').trim();
  if (left === '' || right === '') return left === right;
  return normalizeDecimalText(left) === normalizeDecimalText(right);
}

/** 空欄を null にする（API へ送る 10 進の値）。 */
export function blankToNull(value: string): string | null {
  const text = value.trim();
  return text === '' ? null : text;
}
