import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { unexpectedError, usageError } from './errors.ts';
import { checkIgnore } from './gitIgnore.ts';
import type { PathContext } from './paths.ts';

// 一時のフォルダ（根の local-data/ の下。Git が無視する）。作業が終わったら、成功・失敗・取消のどれでも消す。
// 強制終了で残ったものは、次の実行で知らせるだけで、自動では消さない（実データのコピーを確認なしに消さない）。

export const TEMP_PREFIX = '.u8-tmp-';

function localData(context: PathContext): string {
  return join(context.root, 'local-data');
}

/** 前回までに残った一時のフォルダの数。 */
export function countLeftovers(context: PathContext): number {
  try {
    return readdirSync(localData(context)).filter((name) => name.startsWith(TEMP_PREFIX)).length;
  } catch {
    return 0;
  }
}

function createDir(context: PathContext): string {
  // 実データのコピーを置く前に、local-data/ が Git に無視されていることを確かめる。無視されていない・判定できないなら拒否（終了コード 2）。
  if (checkIgnore(context.root, 'local-data/.u8-probe') !== 'ignored') {
    throw usageError('local-data', 'path');
  }
  mkdirSync(localData(context), { recursive: true });
  return mkdtempSync(join(localData(context), TEMP_PREFIX));
}

function removeDir(dir: string): void {
  rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 50 });
}

/** シグナルで止められても、一時のフォルダを消す。 */
function installSignalCleanup(dir: string): () => void {
  const handler = (signal: NodeJS.Signals): void => {
    try {
      removeDir(dir);
    } finally {
      process.exit(signal === 'SIGINT' ? 130 : 143);
    }
  };
  process.once('SIGINT', handler);
  process.once('SIGTERM', handler);
  return () => {
    process.removeListener('SIGINT', handler);
    process.removeListener('SIGTERM', handler);
  };
}

/** 作業が成功したあとの後始末の失敗は、想定外（4）にする。作業が失敗したときは、元の失敗を隠さない。 */
function finish(dir: string, failed: boolean): void {
  try {
    removeDir(dir);
  } catch {
    if (!failed) throw unexpectedError();
  }
}

export function withWorkspace<T>(context: PathContext, work: (dir: string) => T): T {
  const dir = createDir(context);
  const uninstall = installSignalCleanup(dir);
  let failed = true;
  try {
    const value = work(dir);
    failed = false;
    return value;
  } finally {
    uninstall();
    finish(dir, failed);
  }
}

export async function withWorkspaceAsync<T>(
  context: PathContext,
  work: (dir: string) => Promise<T>,
): Promise<T> {
  const dir = createDir(context);
  const uninstall = installSignalCleanup(dir);
  let failed = true;
  try {
    const value = await work(dir);
    failed = false;
    return value;
  } finally {
    uninstall();
    finish(dir, failed);
  }
}
