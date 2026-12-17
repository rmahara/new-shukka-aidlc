import type { GeneratedPassword } from './identity/initialUsers.ts';

export interface TextSink {
  write(text: string): unknown;
}

/**
 * 乱数で作った初期パスワードを、待ち受けに成功したあとで、stderr へ 1 回だけ出す（BR1.2・NFR8.2）。
 * ログの仕組み（stdout）は通さない。環境変数から読んだパスワードは、ここに渡されない。
 */
export function printStartupNotice(
  generated: readonly GeneratedPassword[],
  stderr: TextSink = process.stderr,
): void {
  if (generated.length === 0) return;
  const lines = [
    '初期パスワードを作りました。今回だけ表示します。控えてください（ファイルや共有の場所に流さないこと）。',
    ...generated.map((g) => `  ${g.userName}: ${g.password}`),
    '',
  ];
  stderr.write(lines.join('\n'));
}
