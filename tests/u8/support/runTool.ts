import { vi } from 'vitest';

// 道具の run 関数を呼び、標準出力・標準エラー・終了コードを集める（出力に値が出ないことの検査にも使う）。

export interface ToolRun {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
  /** 標準出力と標準エラーを合わせたもの。 */
  readonly all: string;
}

export async function capture(run: () => number | Promise<number>): Promise<ToolRun> {
  const out: string[] = [];
  const err: string[] = [];
  const log = vi.spyOn(console, 'log').mockImplementation((...args: unknown[]) => {
    out.push(args.map(String).join(' '));
  });
  const error = vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    err.push(args.map(String).join(' '));
  });
  try {
    const code = await run();
    const stdout = out.join('\n');
    const stderr = err.join('\n');
    return { code, stdout, stderr, all: stdout + '\n' + stderr };
  } finally {
    log.mockRestore();
    error.mockRestore();
  }
}
