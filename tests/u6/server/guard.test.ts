import { afterEach, describe, expect, it } from 'vitest';
import { createBatchModule, registerBatchGuards } from '../../../src/server/batch/index.ts';
import { verifyGuardRegistrations } from '../../../src/server/master/index.ts';
import { createLogger } from '../../../src/server/logger.ts';
import {
  createSlipUsagePort,
  verifySlipPortRegistrations,
} from '../../../src/server/slip/index.ts';
import { countExecutions } from '../../u4/support/queryCounter.ts';
import {
  createBatchOrThrow,
  createSlipTarget,
  insertBatchDirect,
  insertSlipDirect,
  rowCount,
  setupBatch,
} from '../support/harness.ts';
import type { BatchSetup } from '../support/harness.ts';

// BR53.2・BR53.3（NFR7.39・NFR9.17・NFR8.56）。本物の見張りを本物の口に登録して使う。
const opened: BatchSetup[] = [];
afterEach(() => {
  while (opened.length > 0) opened.pop()?.db.close();
});

function setup(options: Parameters<typeof setupBatch>[0] = {}): BatchSetup {
  const s = setupBatch(options);
  opened.push(s);
  return s;
}

const line = (bin: number) => ({ binNumber: bin, settingValue: '1', measuredValue: '1' });

describe('ビンの見張り（u3 の口の Bin）', () => {
  it('件数は、明細の行数（バッチの数ではない）。「動荷重」として返し、0 件は返さない', () => {
    const s = setup();
    createSlipTarget(s);
    createBatchOrThrow(s.batch, { lines: [line(1), line(2)] });
    createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2, lines: [line(1)] });
    expect(s.batch.binGuard.countUsages('1')).toEqual([{ usedBy: '動荷重', count: 2 }]);
    expect(s.batch.binGuard.countUsages('2')).toEqual([{ usedBy: '動荷重', count: 1 }]);
    expect(s.batch.binGuard.countUsages('3')).toEqual([]);
    expect(s.batch.binGuard.registrant).toBe('u6');
    expect(s.batch.binGuard.usedByCategories).toEqual([{ usedBy: '動荷重', priority: 4 }]);
  });

  it.each([[''], ['abc'], ['0'], ['14'], ['-1'], ['1.5'], ['１']])(
    '読めないキー %j は、問い合わせをせず 0 件',
    (key) => {
      let counter: ReturnType<typeof countExecutions> | undefined;
      const s = setup({ prepareDb: (db) => (counter = countExecutions(db)) });
      counter?.reset();
      expect(s.batch.binGuard.countUsages(key)).toEqual([]);
      expect(counter?.count()).toBe(0);
    },
  );

  it('数えは 1 回の問い合わせで、データを変えない', () => {
    let counter: ReturnType<typeof countExecutions> | undefined;
    const s = setup({ prepareDb: (db) => (counter = countExecutions(db)) });
    createSlipTarget(s);
    createBatchOrThrow(s.batch);
    const before = [rowCount(s.db, 'batches'), rowCount(s.db, 'batch_lines')];
    counter?.reset();
    s.batch.binGuard.countUsages('1');
    expect(counter?.count()).toBe(1);
    expect([rowCount(s.db, 'batches'), rowCount(s.db, 'batch_lines')]).toEqual(before);
  });

  it('本物の登録で、動荷重の明細があるビンの削除が in_use になる。なければ削除できる', () => {
    const s = setup();
    createSlipTarget(s);
    createBatchOrThrow(s.batch, { lines: [line(1)] });
    const denied = s.master.bins.delete(1);
    expect(denied.errors[0]?.kind).toBe('in_use');
    expect(denied.errors[0]?.message).toContain('動荷重');
    expect(rowCount(s.db, 'bins')).toBe(7);
    expect(s.master.bins.delete(2).errors[0]?.kind).not.toBe('in_use');
  });

  it('u3 の口の登録者は、u4 と u6（Bin だけ）。起動の確認が通る', () => {
    const s = setup();
    expect(s.guard.registrants()).toEqual({ Contract: ['u4'], Mix: ['u4'], Bin: ['u4', 'u6'] });
    const lines: string[] = [];
    const logger = createLogger('info', { write: (l: string) => void lines.push(l) });
    expect(verifyGuardRegistrations(s.guard, logger, ['u4', 'u6'])).toMatchObject({ missing: [] });
  });
});

describe('伝票の見張り（u5 の口）', () => {
  it('件数は、バッチの数（明細の行数ではない）。読めないキーは 0 件で、問い合わせをしない', () => {
    let counter: ReturnType<typeof countExecutions> | undefined;
    const s = setup({ prepareDb: (db) => (counter = countExecutions(db)) });
    createSlipTarget(s);
    createBatchOrThrow(s.batch, { lines: [line(1), line(2), line(3)] });
    createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2 });
    counter?.reset();
    expect(s.batch.slipGuard.countUsages('2026-12-01/1/1/1')).toEqual([
      { usedBy: '動荷重', count: 2 },
    ]);
    expect(counter?.count()).toBe(1);
    expect(s.batch.slipGuard.countUsages('2026-12-01/1/1/2')).toEqual([]);
    counter?.reset();
    for (const bad of ['', 'x', '2026-12-01/1/1', '2026-02-30/1/1/1', '2026-12-01/0/1/1']) {
      expect(s.batch.slipGuard.countUsages(bad)).toEqual([]);
    }
    expect(counter?.count()).toBe(0);
  });

  it('本物の登録で、バッチがある伝票の削除が in_use（動荷重 N バッチ）になる。消せば削除できる', () => {
    const s = setup();
    const target = createSlipTarget(s);
    const key = createBatchOrThrow(s.batch);
    createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2 });
    const denied = s.slip.slips.delete(target);
    expect(denied.errors[0]?.kind).toBe('in_use');
    expect(denied.errors[0]?.message).toContain('動荷重（2 バッチ）');
    s.batch.batches.delete(key);
    s.batch.batches.delete({ ...key, batchNo: 2 });
    expect(s.slip.slips.delete(target).ok).toBe(true);
  });

  it('u5 の口の登録者は u6 だけ。起動の確認が通る（成功側の対照）', () => {
    const s = setup();
    const lines: string[] = [];
    const logger = createLogger('info', { write: (l: string) => void lines.push(l) });
    expect(verifySlipPortRegistrations(s.slipPort, logger, ['u5', 'u6'])).toEqual({
      registrants: ['u6'],
      missing: [],
    });
  });

  it('別のモジュールを作って登録しても、見張りは u6 の 1 つずつ（Contract・Mix には登録しない）', () => {
    const s = setup();
    const port = createSlipUsagePort();
    registerBatchGuards(s.guard, port, createBatchModule(s.db, s.master, s.slip));
    expect(port.registrants()).toEqual(['u6']);
    expect(s.guard.registrants().Contract).toEqual(['u4']);
    expect(s.guard.registrants().Bin).toEqual(['u4', 'u6', 'u6']);
  });
});

describe('見張りと参照は読むだけ', () => {
  it('呼んでも、行の中身が変わらない', () => {
    const s = setup();
    createSlipTarget(s);
    insertSlipDirect(s.db, { shipDate: '2026-12-01', shipNo: 2, branchNo: 1, slipNo: 1 }, 2);
    createBatchOrThrow(s.batch);
    insertBatchDirect(
      s.db,
      { shipDate: '2026-12-01', shipNo: 2, branchNo: 1, slipNo: 1, batchNo: 1 },
      2,
    );
    const dump = (): unknown =>
      s.db.prepare('SELECT * FROM batch_lines ORDER BY 1,2,3,4,5,6').all();
    const before = dump();
    s.batch.binGuard.countUsages('1');
    s.batch.slipGuard.countUsages('2026-12-01/1/1/1');
    s.batch.reference.listBatchesOfSlips([
      { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1 },
    ]);
    expect(dump()).toEqual(before);
  });
});
