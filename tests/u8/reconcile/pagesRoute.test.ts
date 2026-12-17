import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runReconcileCli } from '../../../tools/reconcile/run.ts';
import { importInto, makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { smallTruth, writeTruth } from '../support/handTruth.ts';
import { capture } from '../support/runTool.ts';

// ページ分けの比べ（補助の経路）。小さい例は 1 ページ（表の行 0〜38・計算式あり）。
// この期待は、画面の紙面の高さの規則（1 行 135・表の領域 9630）から出した: 38 行で 1 ページに収まる。

let fixture: Fixture;
beforeAll(() => {
  fixture = makeFixture();
  importInto(fixture);
}, 60_000);
afterAll(() => fixture.cleanup());

function run(argv: string[]) {
  return capture(() => runReconcileCli(argv, {}, { context: fixture.context }));
}

function withPages(pages: { rowFrom: number; rowTo: number; showFormula: boolean }[]) {
  const truth = smallTruth();
  return { ...truth, unitWeighing: [{ ...truth.unitWeighing[0]!, pages }] };
}

describe('reconcile: ページ分けの 2 方式（exact-integer と legacy-float32）', () => {
  it('正解にページ情報がなければ、比べず、その旨の固定の 1 行を出す', async () => {
    const path = writeTruth(fixture.dir, smallTruth());
    // 控えは一部の行だけ（complete なし）なので、差がなくても「全件」ではない（--allow-partial で 5）。
    const result = await run(['--target', fixture.targetPath, '--truth', path, '--allow-partial']);
    expect(result.code).toBe(5);
    expect(result.stdout).toContain(
      'ページ分け: 正解データにページ情報がないため、比べていません。',
    );
  });

  it('ページ情報が合えば、2 方式とも 1 伝票で一致', async () => {
    const path = writeTruth(
      fixture.dir,
      withPages([{ rowFrom: 0, rowTo: 38, showFormula: true }]),
      'pg1.json',
    );
    const result = await run(['--target', fixture.targetPath, '--truth', path, '--allow-partial']);
    expect(result.code).toBe(5);
    expect(result.stdout).toContain('差: 0');
    expect(result.stdout).toContain('ページ分けの一致: exact-integer 1・legacy-float32 1');
  });

  it('ページ情報が違えば、pages の差になり、終了コード 1', async () => {
    const path = writeTruth(
      fixture.dir,
      withPages([{ rowFrom: 0, rowTo: 20, showFormula: false }]),
      'pg2.json',
    );
    const result = await run(['--target', fixture.targetPath, '--truth', path]);
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('pages pages 期待=0-20');
    expect(result.stdout).toContain('exact-integer: 0-38F');
  });
});
