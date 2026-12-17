import { realpathSync, statSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { usageError } from './errors.ts';
import { checkIgnore, isInsideWorkTree } from './gitIgnore.ts';

// 置き場所の検査（NFR8.67・NFR8.70・NFR8.71）。実データのコピーを、リポジトリに入る場所へ置かせない。

export interface PathContext {
  /** リポジトリの根（package.json のあるフォルダ）。 */
  readonly root: string;
}

export interface PlaceCheck {
  readonly path: string;
  /** Git の無視を確かめたか。false のときは、要約に「無視の確認はしていない」を出す。 */
  readonly ignoreChecked: boolean;
}

/** 道具のファイルの位置から、リポジトリの根を決める（実行時の作業フォルダには頼らない）。 */
export function defaultContext(): PathContext {
  return { root: realpathSync.native(fileURLToPath(new URL('../../', import.meta.url))) };
}

/**
 * 実体のパス。存在するパスは realpath。存在しないパスは、親を realpath してからファイル名を足す。
 * 大文字小文字・`..`・シンボリックリンクは、この形で解く。
 */
export function resolveReal(path: string): string {
  const absolute = resolve(path);
  try {
    return realpathSync.native(absolute);
  } catch (error: unknown) {
    const parent = dirname(absolute);
    if (parent === absolute || (error as { code?: unknown }).code !== 'ENOENT') {
      throw usageError('path', 'path');
    }
    return join(resolveReal(parent), basename(absolute));
  }
}

function isInside(root: string, path: string): boolean {
  const rel = relative(root, path);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function nearestExistingDir(path: string): string {
  let current = dirname(path);
  for (;;) {
    try {
      if (statSync(current).isDirectory()) return current;
    } catch {
      // 存在しない: 親へ進む。
    }
    const parent = dirname(current);
    if (parent === current) return current;
    current = parent;
  }
}

const ALLOWED_TOP_FOLDERS: readonly string[] = ['local-data', 'data'];

function checkInsideRoot(root: string, real: string): PlaceCheck {
  const first = relative(root, real).split(sep)[0] ?? '';
  const under = relative(root, real).includes(sep);
  if (!ALLOWED_TOP_FOLDERS.includes(first) || !under) throw usageError('path', 'path');
  // 追跡される場所は拒否する。git が使えない（判定できない）ときも拒否（安全側）。
  if (checkIgnore(root, real) !== 'ignored') throw usageError('path', 'path');
  return { path: real, ignoreChecked: true };
}

function checkOutsideRoot(real: string): PlaceCheck {
  const dir = nearestExistingDir(real);
  if (!isInsideWorkTree(dir)) return { path: real, ignoreChecked: false };
  const state = checkIgnore(dir, real);
  if (state === 'not-ignored') throw usageError('path', 'path');
  return { path: real, ignoreChecked: state === 'ignored' };
}

/**
 * 許す場所: (a) リポジトリの外、または (b) 根の `local-data/`・`data/` の下（Git が無視する場所だけ）。
 * それ以外は終了コード 2。
 */
export function checkPlace(path: string, context: PathContext): PlaceCheck {
  const root = realpathSync.native(context.root);
  const real = resolveReal(path);
  return isInside(root, real) ? checkInsideRoot(root, real) : checkOutsideRoot(real);
}

function fold(path: string): string {
  return process.platform === 'win32' ? path.toLowerCase() : path;
}

/** 2 つのパスが、同じ実体を指すか。 */
export function samePath(a: string, b: string): boolean {
  return fold(resolveReal(a)) === fold(resolveReal(b));
}
