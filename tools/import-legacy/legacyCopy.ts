import { chmodSync, copyFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { usageError } from '../common/errors.ts';

// 旧 DB の扱い。旧 DB を SQLite で開かない（開くと横のファイルを作る・書き換えるおそれがある）。
// 横に `-wal`・`-journal` があるときは、書き込み途中のコピーなので、何もせず止める（NFR8.69）。

const SIDECARS = ['-wal', '-journal'] as const;

export function assertLegacyFile(legacyPath: string): void {
  let isFile: boolean;
  try {
    isFile = statSync(legacyPath).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) throw usageError('legacy', 'path');
}

export function assertNoSidecars(legacyPath: string): void {
  for (const suffix of SIDECARS) {
    if (existsSync(legacyPath + suffix)) throw usageError('legacy', 'usage');
  }
}

/** 本体を、バイト列のまま、一時のフォルダへコピーする。コピーは書き込める属性にする（後始末のため）。 */
export function copyLegacy(legacyPath: string, workDir: string): string {
  const dest = join(workDir, 'legacy-copy.db');
  copyFileSync(legacyPath, dest);
  chmodSync(dest, 0o666);
  return dest;
}
