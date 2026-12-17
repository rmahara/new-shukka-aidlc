/**
 * ログイン後の戻り先の検査（BR1.10・NFR8.12）。サーバーと画面で同じ決まりを使う。
 * 「/」で始まり、「//」「\」「:」と制御文字を含まない、アプリの中の場所だけ受ける。
 * それ以外は undefined（捨てて、メニューへ移る）。
 */
export function sanitizeReturnTo(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length === 0) return undefined;
  if (!value.startsWith('/')) return undefined;
  if (value.startsWith('//') || value.includes('\\') || value.includes(':')) return undefined;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(value)) return undefined;
  return value;
}
