import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  countLeftovers,
  TEMP_PREFIX,
  withWorkspace,
  withWorkspaceAsync,
} from '../../../tools/common/workspace.ts';
import { ToolError } from '../../../tools/common/errors.ts';
import { makeTmpRepo, makeTmpRoot, makeTmpRootWithoutGit } from '../support/tmpRepo.ts';
import type { TmpDir } from '../support/tmpRepo.ts';

let root: TmpDir | undefined;
afterEach(() => {
  root?.cleanup();
  root = undefined;
});

describe('一時のフォルダ', () => {
  it('local-data/ の下に作り、終わったら消す', () => {
    root = makeTmpRoot();
    let seen = '';
    withWorkspace({ root: root.root }, (dir) => {
      seen = dir;
      expect(dir.startsWith(join(root!.root, 'local-data'))).toBe(true);
      expect(existsSync(dir)).toBe(true);
    });
    expect(existsSync(seen)).toBe(false);
  });

  it('失敗しても消える（元の失敗は、そのまま投げ直される）', () => {
    root = makeTmpRoot();
    let seen = '';
    expect(() =>
      withWorkspace({ root: root!.root }, (dir) => {
        seen = dir;
        throw new Error('original');
      }),
    ).toThrowError('original');
    expect(existsSync(seen)).toBe(false);
  });

  it('非同期の作業でも、成功・失敗のどちらでも消える', async () => {
    root = makeTmpRoot();
    const seen: string[] = [];
    await withWorkspaceAsync({ root: root.root }, async (dir) => {
      seen.push(dir);
    });
    await expect(
      withWorkspaceAsync({ root: root.root }, async (dir) => {
        seen.push(dir);
        throw new Error('x');
      }),
    ).rejects.toThrowError('x');
    expect(seen.every((d) => !existsSync(d))).toBe(true);
  });

  it('local-data/ が Git に無視されていなければ、作る前に拒否する（終了コード 2・フォルダを作らない）', () => {
    root = makeTmpRepo(['data/']);
    let error: unknown;
    try {
      withWorkspace({ root: root.root }, () => undefined);
    } catch (e: unknown) {
      error = e;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).exitCode).toBe(2);
    expect(readdirSync(join(root.root, 'local-data'))).toEqual([]);
  });

  it('Git が使えない根（作業ツリーでない）でも、無視を確かめられないので拒否する（終了コード 2）', () => {
    root = makeTmpRootWithoutGit();
    let error: unknown;
    try {
      withWorkspace({ root: root.root }, () => undefined);
    } catch (e: unknown) {
      error = e;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).exitCode).toBe(2);
    expect(existsSync(join(root.root, 'local-data'))).toBe(false);
  });

  it('非同期の作業でも、local-data/ が無視されていなければ拒否する', async () => {
    root = makeTmpRepo(['data/']);
    await expect(
      withWorkspaceAsync({ root: root.root }, async () => undefined),
    ).rejects.toBeInstanceOf(ToolError);
  });

  it('残った一時のフォルダを数えるが、自動では消さない', () => {
    root = makeTmpRoot();
    const left = join(root.root, 'local-data', TEMP_PREFIX + 'old');
    mkdirSync(left, { recursive: true });
    expect(countLeftovers({ root: root.root })).toBe(1);
    withWorkspace({ root: root.root }, () => undefined);
    expect(existsSync(left)).toBe(true);
    expect(readdirSync(join(root.root, 'local-data'))).toEqual([TEMP_PREFIX + 'old']);
  });
});
