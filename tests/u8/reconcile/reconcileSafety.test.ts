import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runReconcileCli } from '../../../tools/reconcile/run.ts';
import { importInto, makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { completeSmallTruth, smallTruth, writeTruth } from '../support/handTruth.ts';
import { capture } from '../support/runTool.ts';

let fixture: Fixture;
beforeAll(() => {
  fixture = makeFixture();
  importInto(fixture);
}, 60_000);
afterAll(() => fixture.cleanup());

function run(argv: string[]) {
  return capture(() => runReconcileCli(argv, {}, { context: fixture.context }));
}

function fingerprint(path: string): string {
  const s = statSync(path);
  return (
    createHash('sha256').update(readFileSync(path)).digest('hex') +
    '|' +
    String(s.size) +
    '|' +
    String(s.mtimeMs)
  );
}

function leftovers(): string[] {
  const dir = join(fixture.context.root, 'local-data');
  return existsSync(dir) ? readdirSync(dir) : [];
}

const MARKER = 'ZZ-MARKER';

describe('reconcile: 安全の守り', () => {
  it('突き合わせの前後で、取り込み先のハッシュ・大きさ・変更時刻が同じ（コピーで動く）', async () => {
    const before = fingerprint(fixture.targetPath);
    const walBefore = existsSync(fixture.targetPath + '-wal');
    const result = await run([
      '--target',
      fixture.targetPath,
      '--truth',
      writeTruth(fixture.dir, completeSmallTruth(), 'safe.json'),
    ]);
    expect(result.code).toBe(0);
    expect(fingerprint(fixture.targetPath)).toBe(before);
    // 突き合わせが、取り込み先の横に -wal を新しく作らない（読み取り専用で開き、書く先はコピーだけ）。
    expect(existsSync(fixture.targetPath + '-wal')).toBe(walBefore);
    expect(leftovers()).toEqual([]);
  });

  it('正解データの source が許可の 3 つ以外なら、データの失敗（3）。値も出さず、一時のフォルダも作らない', async () => {
    const truth = smallTruth();
    const note = truth.deliveryNotes[0]!;
    const bad = {
      ...truth,
      source: 'new-system',
      deliveryNotes: [{ ...note, items: { ...note.items, vehicleNumber: MARKER } }],
    };
    const result = await run([
      '--target',
      fixture.targetPath,
      '--truth',
      writeTruth(fixture.dir, bad, 'src.json'),
    ]);
    expect(result.code).toBe(3);
    expect(result.stderr).toContain('[shape] truth.source');
    expect(result.all).not.toContain(MARKER);
    expect(leftovers()).toEqual([]);
  });

  it('取り込み先がない・取り込み先でないファイルは、終了コード 2', async () => {
    const truth = writeTruth(fixture.dir, smallTruth());
    const none = await run(['--target', join(fixture.dir, 'none.db'), '--truth', truth]);
    expect(none.code).toBe(2);
    const text = join(fixture.dir, 'not-db.db');
    writeFileSync(text, MARKER, 'utf8');
    const notDb = await run(['--target', text, '--truth', truth]);
    expect(notDb.code).toBe(2);
    expect(notDb.all).not.toContain(MARKER);
    expect(leftovers()).toEqual([]);
  });

  it('引数がなければ、使い方を出して終了コード 2', async () => {
    const result = await run([]);
    expect(result.code).toBe(2);
    expect(result.stdout).toContain('使い方: node tools/reconcile/main.ts');
  });

  it('2 つ目の控えが違えば、突き合わせずにデータの失敗（3）', async () => {
    const truth = smallTruth();
    const note = truth.deliveryNotes[0]!;
    const other = {
      ...truth,
      deliveryNotes: [{ ...note, items: { ...note.items, vehicleNumber: 'テスト車2' } }],
    };
    const result = await run([
      '--target',
      fixture.targetPath,
      '--truth',
      writeTruth(fixture.dir, truth),
      '--truth-recheck',
      writeTruth(fixture.dir, other, 'recheck.json'),
    ]);
    expect(result.code).toBe(3);
    expect(result.stderr).toContain('truth-recheck');
  });

  it('失敗の出力に、正解データの値（目印）が出ない', async () => {
    const truth = smallTruth();
    const bad = {
      ...truth,
      declared: { ...truth.declared, deliveryNotes: 9 },
      deliveryNotes: [{ ...truth.deliveryNotes[0]!, items: { vehicleNumber: MARKER } }],
    };
    const result = await run([
      '--target',
      fixture.targetPath,
      '--truth',
      writeTruth(fixture.dir, bad, 'm.json'),
    ]);
    expect(result.code).toBe(3);
    expect(result.all).not.toContain(MARKER);
  });
});
