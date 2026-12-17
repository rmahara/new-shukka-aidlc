const STATE_CHANGING_METHODS: ReadonlySet<string> = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** 開発のときの Vite の既定のアドレス（画面を配り、/api を渡してくる）。 */
export const VITE_DEV_PORT = 5173;

/**
 * 許可する Origin（NFR8.8）。設定があればそれだけ。なければ、同じポートの localhost と
 * 127.0.0.1 の両方と、開発のときの Vite のアドレス。
 */
export function defaultAllowedOrigins(port: number): readonly string[] {
  const ports = [port, VITE_DEV_PORT];
  return ports.flatMap((p) => [`http://localhost:${p}`, `http://127.0.0.1:${p}`]);
}

/**
 * 状態を変える操作で、Origin の見出しがあれば、許可した Origin だけ受ける。
 * 見出しがなければ受ける（inject・u8・道具。ブラウザは状態を変える要求に Origin を付ける）。
 */
export function isOriginAllowed(
  method: string,
  origin: string | undefined,
  allowed: readonly string[],
): boolean {
  if (!STATE_CHANGING_METHODS.has(method.toUpperCase())) return true;
  if (origin === undefined) return true;
  return allowed.includes(origin);
}
