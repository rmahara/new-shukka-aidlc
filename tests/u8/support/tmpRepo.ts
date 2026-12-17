import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// 一時のフォルダ。置き場所の検査（git check-ignore）を再現するための、一時の Git リポジトリも作れる。

export interface TmpDir {
  readonly root: string;
  cleanup(): void;
}

export function makeTmpDir(prefix = 'u8-test-'): TmpDir {
  const root = realpathSync.native(mkdtempSync(join(tmpdir(), prefix)));
  return { root, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}

/** `.gitignore` に local-data/ と data/ を持つ、一時の Git リポジトリ（根）。 */
export function makeTmpRepo(ignore: readonly string[] = ['local-data/', 'data/']): TmpDir {
  const dir = makeTmpDir('u8-repo-');
  execFileSync('git', ['init', '-q', dir.root], { stdio: 'ignore' });
  writeFileSync(join(dir.root, '.gitignore'), ignore.join('\n') + '\n');
  writeFileSync(join(dir.root, 'package.json'), '{}\n');
  mkdirSync(join(dir.root, 'local-data'), { recursive: true });
  return dir;
}

/** 根を持つ一時のフォルダ。local-data/ と data/ を無視する Git リポジトリ（一時のフォルダの作成の前に、無視の確認があるため）。 */
export function makeTmpRoot(): TmpDir {
  const dir = makeTmpDir('u8-root-');
  execFileSync('git', ['init', '-q', dir.root], { stdio: 'ignore' });
  writeFileSync(join(dir.root, '.gitignore'), 'local-data/\ndata/\n');
  writeFileSync(join(dir.root, 'package.json'), '{}\n');
  return dir;
}

/** 根を持つだけの一時のフォルダ（Git なし。local-data/ が無視されない場合の確認用）。 */
export function makeTmpRootWithoutGit(): TmpDir {
  const dir = makeTmpDir('u8-root-');
  writeFileSync(join(dir.root, 'package.json'), '{}\n');
  return dir;
}
