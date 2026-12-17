import { mkdirSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ToolError } from '../../../tools/common/errors.ts';
import { EXIT } from '../../../tools/common/exitCodes.ts';
import { checkPlace, resolveReal, samePath } from '../../../tools/common/paths.ts';
import { makeTmpDir, makeTmpRepo } from '../support/tmpRepo.ts';
import type { TmpDir } from '../support/tmpRepo.ts';

const cleanups: TmpDir[] = [];
function track(dir: TmpDir): TmpDir {
  cleanups.push(dir);
  return dir;
}
afterEach(() => {
  for (const c of cleanups.splice(0)) c.cleanup();
});

function refusedCode(run: () => unknown): number | undefined {
  try {
    run();
  } catch (error: unknown) {
    return error instanceof ToolError ? error.exitCode : undefined;
  }
  return undefined;
}

describe('置き場所の検査（根の中）', () => {
  it.each(['src/x.db', 'tests/x.db', 'tools/x.db', 'aidlc/x.db', 'x.db'])(
    '禁止の場所 %s は、終了コード 2 で拒否される',
    (place) => {
      const repo = track(makeTmpRepo());
      expect(refusedCode(() => checkPlace(join(repo.root, place), { root: repo.root }))).toBe(
        EXIT.usage,
      );
    },
  );

  it('`..` で禁止の場所へ抜ける指定も、拒否される', () => {
    const repo = track(makeTmpRepo());
    const sneaky = join(repo.root, 'local-data', '..', 'src', 'x.db');
    expect(refusedCode(() => checkPlace(sneaky, { root: repo.root }))).toBe(EXIT.usage);
  });

  it('local-data/ の下で、Git が無視する場所は通る', () => {
    const repo = track(makeTmpRepo());
    const place = checkPlace(join(repo.root, 'local-data', 'x.db'), { root: repo.root });
    expect(place.ignoreChecked).toBe(true);
  });

  it('data/ の下も通る', () => {
    const repo = track(makeTmpRepo());
    expect(checkPlace(join(repo.root, 'data', 'x.db'), { root: repo.root }).ignoreChecked).toBe(
      true,
    );
  });

  it('local-data/ の下でも、git check-ignore が 0 でない場所は拒否される', () => {
    const repo = track(makeTmpRepo(['unrelated/']));
    expect(
      refusedCode(() => checkPlace(join(repo.root, 'local-data', 'x.db'), { root: repo.root })),
    ).toBe(EXIT.usage);
  });

  it('local-data/ そのもの（フォルダ）は拒否される', () => {
    const repo = track(makeTmpRepo());
    expect(refusedCode(() => checkPlace(join(repo.root, 'local-data'), { root: repo.root }))).toBe(
      EXIT.usage,
    );
  });

  it('git が使えない（PATH が空）ときは、根の中を拒否する。使えるときは通る', () => {
    const repo = track(makeTmpRepo());
    const place = join(repo.root, 'local-data', 'x.db');
    expect(checkPlace(place, { root: repo.root }).ignoreChecked).toBe(true);
    const saved = process.env['PATH'];
    process.env['PATH'] = '';
    try {
      expect(refusedCode(() => checkPlace(place, { root: repo.root }))).toBe(EXIT.usage);
    } finally {
      process.env['PATH'] = saved;
    }
  });

  it('シンボリックリンクで禁止の場所へ向けた指定は、拒否される', (ctx) => {
    const repo = track(makeTmpRepo());
    mkdirSync(join(repo.root, 'src'));
    try {
      symlinkSync(join(repo.root, 'src'), join(repo.root, 'local-data', 'link'), 'junction');
    } catch {
      ctx.skip(); // 作れない環境では飛ばす（飛ばしたことは、実行結果に残る）。
      return;
    }
    expect(
      refusedCode(() =>
        checkPlace(join(repo.root, 'local-data', 'link', 'x.db'), { root: repo.root }),
      ),
    ).toBe(EXIT.usage);
  });
});

describe('置き場所の検査（根の外）', () => {
  it('どの作業ツリーにも入らない場所は、通る。ただし無視の確認はしていない', () => {
    const repo = track(makeTmpRepo());
    const outside = track(makeTmpDir());
    const place = checkPlace(join(outside.root, 'x.db'), { root: repo.root });
    expect(place.ignoreChecked).toBe(false);
  });

  it('別の Git 作業ツリーの中で、無視されていない場所は、拒否される', () => {
    const repo = track(makeTmpRepo());
    const other = track(makeTmpRepo());
    expect(refusedCode(() => checkPlace(join(other.root, 'tracked.db'), { root: repo.root }))).toBe(
      EXIT.usage,
    );
  });

  it('別の Git 作業ツリーの中でも、無視される場所は通る', () => {
    const repo = track(makeTmpRepo());
    const other = track(makeTmpRepo());
    const place = checkPlace(join(other.root, 'local-data', 'x.db'), { root: repo.root });
    expect(place.ignoreChecked).toBe(true);
  });
});

describe('実体のパス・同一パス', () => {
  it('存在しないパスは、親を実体にしてファイル名を足す', () => {
    const dir = track(makeTmpDir());
    expect(resolveReal(join(dir.root, 'a', 'b', 'x.db'))).toBe(join(dir.root, 'a', 'b', 'x.db'));
  });

  it('同じ実体を指す 2 つの書き方は、同一パスになる', () => {
    const dir = track(makeTmpDir());
    mkdirSync(join(dir.root, 'a'));
    expect(samePath(join(dir.root, 'a', 'x.db'), join(dir.root, 'a', '..', 'a', 'x.db'))).toBe(
      true,
    );
    expect(samePath(join(dir.root, 'a', 'x.db'), join(dir.root, 'a', 'y.db'))).toBe(false);
  });
});
