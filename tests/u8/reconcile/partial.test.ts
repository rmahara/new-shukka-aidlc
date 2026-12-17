import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runReconcileCli } from '../../../tools/reconcile/run.ts';
import { importInto, makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { sampleVehicleTruth, writeTruth } from '../support/handTruth.ts';
import { sampleShape } from '../support/legacyDb.ts';
import { capture } from '../support/runTool.ts';

// 36 伝票の見本のうち、6 伝票だけを控えた場合（全件ではない）。

let fixture: Fixture;
beforeAll(() => {
  fixture = makeFixture(sampleShape());
  importInto(fixture);
}, 60_000);
afterAll(() => fixture.cleanup());

function run(argv: string[]) {
  return capture(() => runReconcileCli(argv, {}, { context: fixture.context }));
}

describe('reconcile: 一部だけ比べたとき（FR9.3 は未達）', () => {
  it('差がなくても全件でないなら、終了コード 1。先頭の行は「FR9.3 は未達。比べた 6 / 36」', async () => {
    const truth = writeTruth(fixture.dir, sampleVehicleTruth(6));
    const result = await run(['--target', fixture.targetPath, '--truth', truth]);
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 6 / 36');
    expect(result.stdout).toContain('差: 0');
  });

  it('--allow-partial を付けると、終了コード 5。先頭の行は同じ', async () => {
    const truth = writeTruth(fixture.dir, sampleVehicleTruth(6), 'p2.json');
    const result = await run(['--target', fixture.targetPath, '--truth', truth, '--allow-partial']);
    expect(result.code).toBe(5);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 6 / 36');
  });

  it('--allow-partial でも、差があれば終了コード 1（差を隠さない）', async () => {
    const truth = sampleVehicleTruth(6);
    const first = truth.deliveryNotes[0]!;
    const wrong = {
      ...truth,
      deliveryNotes: [
        { ...first, items: { vehicleNumber: 'テスト車99' } },
        ...truth.deliveryNotes.slice(1),
      ],
    };
    const path = writeTruth(fixture.dir, wrong, 'p3.json');
    const result = await run(['--target', fixture.targetPath, '--truth', path, '--allow-partial']);
    expect(result.code).toBe(1);
  });

  it('36 伝票すべてを 1 項目ずつ控えても（complete なし）、0 にならない。「項目は一部のみ」が出て、先頭は未達の行', async () => {
    const path = writeTruth(fixture.dir, sampleVehicleTruth(36), 'all.json');
    const result = await run(['--target', fixture.targetPath, '--truth', path]);
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 36 / 36');
    expect(result.stdout).toContain('項目は一部のみ（36 伝票）');
    expect(result.stdout).toContain('差: 0');
  });

  it('同じ控えで --allow-partial なら、終了コード 5（項目が一部のみ）', async () => {
    const path = writeTruth(fixture.dir, sampleVehicleTruth(36), 'all2.json');
    const result = await run(['--target', fixture.targetPath, '--truth', path, '--allow-partial']);
    expect(result.code).toBe(5);
  });

  it('控えが 6 伝票に満たないときは、データの失敗（3）', async () => {
    const path = writeTruth(fixture.dir, sampleVehicleTruth(5), 'few.json');
    const result = await run(['--target', fixture.targetPath, '--truth', path]);
    expect(result.code).toBe(3);
  });
});
