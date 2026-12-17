import { execFileSync } from 'node:child_process';
import { codeOf } from './errors.ts';

// git を呼ぶのは、このファイルだけ。引数は固定の配列で、シェルを通さない（NFR8.71）。

export type IgnoreState = 'ignored' | 'not-ignored' | 'unavailable';

const GIT_OPTIONS = {
  stdio: ['ignore', 'pipe', 'ignore'] as ['ignore', 'pipe', 'ignore'],
  windowsHide: true,
};

/** `git -C <cwd> check-ignore -q -- <path>`。0 なら無視されている、1 なら無視されていない。 */
export function checkIgnore(cwd: string, path: string): IgnoreState {
  try {
    execFileSync('git', ['-C', cwd, 'check-ignore', '-q', '--', path], GIT_OPTIONS);
    return 'ignored';
  } catch (error: unknown) {
    const status = (error as { status?: unknown }).status;
    if (codeOf(error) === undefined && status === 1) return 'not-ignored';
    return 'unavailable';
  }
}

/** dir が Git の作業ツリーの中か。git が使えないときも false（判定できない）。 */
export function isInsideWorkTree(dir: string): boolean {
  try {
    const out = execFileSync('git', ['-C', dir, 'rev-parse', '--is-inside-work-tree'], {
      ...GIT_OPTIONS,
      encoding: 'utf8',
    });
    return out.trim() === 'true';
  } catch {
    return false;
  }
}
