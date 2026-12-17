import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { runReconcileCli } from '../../../tools/reconcile/run.ts';
import { importInto, makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { completeSmallTruth, smallTruth, writeTruth } from '../support/handTruth.ts';
import { capture } from '../support/runTool.ts';

// 実サーバー（127.0.0.1・ランダムなパスワード・空の webRoot）を一時のコピーで起動して、HTTP で突き合わせる。

let fixture: Fixture;

beforeAll(() => {
  fixture = makeFixture();
  importInto(fixture);
  return () => fixture.cleanup();
}, 60_000);

function argvOf(truthPath: string, extra: string[] = []): string[] {
  return ['--target', fixture.targetPath, '--truth', truthPath, ...extra];
}

function run(argv: string[]) {
  return capture(() => runReconcileCli(argv, {}, { context: fixture.context }));
}

describe('reconcile: 手で控えた正解データとの突き合わせ（全件）', () => {
  it('全伝票・全項目（complete: true）で、すべて一致すれば、終了コード 0。先頭の行は「全件を比べた（1 / 1）」', async () => {
    const result = await run(argvOf(writeTruth(fixture.dir, completeSmallTruth())));
    expect(result.code).toBe(0);
    expect(result.stdout.split('\n')[0]).toBe('全件を比べた（1 / 1）');
    expect(result.stdout).toContain('差: 0');
    expect(result.stdout).not.toContain('項目は一部のみ');
  });

  it('一部の行だけを控えた（complete なし）なら、差がなくても 0 にならず、終了コード 1', async () => {
    const result = await run(argvOf(writeTruth(fixture.dir, smallTruth(), 'part.json')));
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 1 / 1');
    expect(result.stdout).toContain('項目は一部のみ（1 伝票）');
  });

  it('complete: true の控えに、値のある項目の漏れがあれば、missing-in-truth の差で終了コード 1', async () => {
    const truth = completeSmallTruth();
    const note = truth.deliveryNotes[0]!;
    const items = Object.fromEntries(
      Object.entries(note.items).filter(([name]) => name !== 'vehicleNumber'),
    );
    const result = await run(
      argvOf(
        writeTruth(fixture.dir, { ...truth, deliveryNotes: [{ ...note, items }] }, 'drop.json'),
      ),
    );
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('[missing-in-truth]');
    expect(result.stdout).toContain('vehicleNumber');
  });

  it('値が 1 つ違えば、終了コード 1。差の一覧は、期待と実測と注意の行を出す', async () => {
    const truth = smallTruth();
    const note = truth.deliveryNotes[0]!;
    const wrong = {
      ...truth,
      deliveryNotes: [{ ...note, items: { ...note.items, vehicleNumber: 'テスト車9' } }],
    };
    const result = await run(argvOf(writeTruth(fixture.dir, wrong, 'wrong.json')));
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('この出力には、実在のデータが含まれうる。コミットしない');
    expect(result.stdout).toContain('delivery-note vehicleNumber 期待=テスト車9 実測=テスト車1');
    expect(result.stdout).toContain('差: 1');
  });

  it('--report を付ければ、全件の差がファイルに入り、同じファイルを 2 回目は上書きせず終了コード 2', async () => {
    const truth = smallTruth();
    const note = truth.deliveryNotes[0]!;
    const wrong = {
      ...truth,
      deliveryNotes: [{ ...note, items: { ...note.items, volumeText: '4.5' } }],
    };
    const truthPath = writeTruth(fixture.dir, wrong, 'wrong2.json');
    const report = join(fixture.dir, 'diff.txt');
    const first = await run(argvOf(truthPath, ['--report', report]));
    expect(first.code).toBe(1);
    const text = readFileSync(report, 'utf8');
    expect(text.split('\n')[0]).toBe('この出力には、実在のデータが含まれうる。コミットしない');
    expect(text).toContain('期待=4.5 実測=4.50');
    const second = await run(argvOf(truthPath, ['--report', report]));
    expect(second.code).toBe(2);
    expect(readFileSync(report, 'utf8')).toBe(text);
  });

  it('旧システムの伝票が取り込み先にない（キー違い）ときは、missing-in-new の差で、終了コード 1', async () => {
    const truth = smallTruth();
    const note = truth.deliveryNotes[0]!;
    const missing = {
      ...truth,
      deliveryNotes: [{ ...note, key: { ...note.key, slipNo: 7 } }],
      unitWeighing: [],
      declared: { ...truth.declared, unitWeighingSlips: 0, unitWeighingRows: 0 },
    };
    const result = await run(argvOf(writeTruth(fixture.dir, missing, 'missing.json')));
    expect(result.code).toBe(1);
    expect(result.stdout).toContain('[missing-in-new]');
  });

  it('終了後に、一時のフォルダもコピーも残らない', async () => {
    await run(argvOf(writeTruth(fixture.dir, smallTruth())));
    const dir = join(fixture.context.root, 'local-data');
    expect(existsSync(dir) ? readdirSync(dir) : []).toEqual([]);
  });
});
