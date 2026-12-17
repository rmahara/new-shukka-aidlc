import { afterEach, describe, expect, it } from 'vitest';
import { BatchStore } from '../../../src/server/batch/batchStore.ts';
import { batchWriteTransaction } from '../../../src/server/batch/batchTransaction.ts';
import { LineStore } from '../../../src/server/batch/lineStore.ts';
import { BatchReference } from '../../../src/server/batch/reference.ts';
import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { countExecutions } from '../../u4/support/queryCounter.ts';
import { hasFullScan, planOf, recordExecutions } from '../../u4/support/explain.ts';
import { insertBatchDirect, insertSlipDirect, rowCount, setupBatch } from '../support/harness.ts';
import type { BatchSetup, CreatedBatchKey } from '../support/harness.ts';
import { ok } from '../../../src/shared/result.ts';

// scalability-design §1・§3、performance-design §3: 保存の層（NFR9.15〜NFR9.18・NFR2.12）。
const dbs: Db[] = [];
afterEach(() => {
  while (dbs.length > 0) dbs.pop()?.close();
});

interface Fixture {
  readonly s: BatchSetup;
  readonly batches: BatchStore;
  readonly lines: LineStore;
}

function fixture(prepare?: (db: Db) => void): Fixture {
  const s = setupBatch(prepare === undefined ? {} : { prepareDb: prepare });
  dbs.push(s.db);
  return { s, batches: new BatchStore(s.db), lines: new LineStore(s.db) };
}

const key = (shipNo: number, slipNo: number, batchNo: number): CreatedBatchKey => ({
  shipDate: '2026-12-01',
  shipNo,
  branchNo: 1,
  slipNo,
  batchNo,
});

function addSlipAndBatch(f: Fixture, k: CreatedBatchKey, daily: number, time = '08:30'): void {
  insertSlipDirect(f.s.db, k, daily);
  insertBatchDirect(f.s.db, k, daily, time);
}

describe('保存と読み出し', () => {
  it('挿入したバッチを、1 件で読み出せる（練量は小数 2 桁の文字のまま）', () => {
    const f = fixture();
    insertSlipDirect(f.s.db, key(1, 1, 1), 1);
    f.batches.insert({
      ...key(1, 1, 1),
      dailyBatchCount: 3,
      weighTime: '09:15',
      batchVolume: '2.50',
    });
    expect(f.batches.get(key(1, 1, 1))).toEqual({
      ...key(1, 1, 1),
      dailyBatchCount: 3,
      weighTime: '09:15',
      batchVolume: '2.50',
    });
    expect(f.batches.get(key(1, 1, 2))).toBeUndefined();
  });

  it('UPDATE は、同じ行のまま更新し、明細を消さない（rowid が変わらない）', () => {
    const f = fixture();
    addSlipAndBatch(f, key(1, 1, 1), 1);
    const before = f.s.db.prepare('SELECT rowid FROM batches').get();
    const changed = f.batches.update(key(1, 1, 1), {
      dailyBatchCount: 7,
      weighTime: '10:00',
      batchVolume: '3.00',
    });
    expect(changed).toBe(1);
    expect(f.s.db.prepare('SELECT rowid FROM batches').get()).toEqual(before);
    expect(f.batches.get(key(1, 1, 1))?.dailyBatchCount).toBe(7);
    expect(rowCount(f.s.db, 'batch_lines')).toBe(1);
  });

  it('削除は、バッチと明細を一緒に消し、行数を返す', () => {
    const f = fixture();
    addSlipAndBatch(f, key(1, 1, 1), 1);
    expect(f.batches.delete(key(1, 1, 1))).toBe(1);
    expect(f.batches.delete(key(1, 1, 1))).toBe(0);
    expect(rowCount(f.s.db, 'batch_lines')).toBe(0);
  });

  it('1 日の一覧は、計量時刻・当日累計バッチ数・出荷No・枝番・伝票No・バッチ数の順（出荷No 10 以上は数値の順）', () => {
    const f = fixture();
    addSlipAndBatch(f, key(10, 1, 1), 1, '08:00');
    addSlipAndBatch(f, key(2, 1, 1), 2, '08:00');
    addSlipAndBatch(f, key(3, 1, 1), 3, '07:00');
    addSlipAndBatch(f, key(2, 1, 2), 10, '09:00');
    addSlipAndBatch(f, key(2, 1, 3), 9, '09:00');
    const order = f.batches.listByDate('2026-12-01').map((b) => [b.shipNo, b.batchNo]);
    expect(order).toEqual([
      [3, 1],
      [10, 1],
      [2, 1],
      [2, 3],
      [2, 2],
    ]);
    expect(f.batches.listByDate('2026-12-02')).toEqual([]);
  });

  it('当日累計バッチ数の重複の検査（出荷日ごと）と、最大の 2 つ', () => {
    const f = fixture();
    addSlipAndBatch(f, key(1, 1, 1), 4);
    addSlipAndBatch(f, key(1, 1, 5), 6);
    expect(f.batches.findByDailyCount('2026-12-01', 6)?.batchNo).toBe(5);
    expect(f.batches.findByDailyCount('2026-12-01', 5)).toBeUndefined();
    expect(f.batches.findByDailyCount('2026-12-02', 6)).toBeUndefined();
    expect(f.batches.maxBatchNo(key(1, 1, 1))).toBe(5);
    expect(f.batches.maxBatchNo(key(1, 2, 1))).toBeNull();
    expect(f.batches.maxDailyCount('2026-12-01')).toBe(6);
    expect(f.batches.maxDailyCount('2026-12-02')).toBeNull();
    expect(f.batches.countBySlip(key(1, 1, 1))).toBe(2);
  });

  it('明細の挿入・バッチごとに消す・ビンごとの数え', () => {
    const f = fixture();
    insertSlipDirect(f.s.db, key(1, 1, 1), 1);
    f.batches.insert({
      ...key(1, 1, 1),
      dailyBatchCount: 1,
      weighTime: '08:00',
      batchVolume: '1.00',
    });
    f.lines.insert(key(1, 1, 1), {
      binNumber: 3,
      settingValue: '5',
      measuredValue: '4.0',
      surfaceWaterRate: '2.5',
    });
    f.lines.insert(key(1, 1, 1), {
      binNumber: 1,
      settingValue: '9',
      measuredValue: '8',
      surfaceWaterRate: null,
    });
    expect(f.lines.listByBatch(key(1, 1, 1))).toEqual([
      { binNumber: 1, settingValue: '9', measuredValue: '8', surfaceWaterRate: null },
      { binNumber: 3, settingValue: '5', measuredValue: '4.0', surfaceWaterRate: '2.5' },
    ]);
    expect(f.lines.countByBin(3)).toBe(1);
    expect(f.lines.countByBin(2)).toBe(0);
    expect(f.lines.deleteByBatch(key(1, 1, 1))).toBe(2);
    expect(f.lines.listByBatch(key(1, 1, 1))).toEqual([]);
  });

  it('重複する明細の挿入は、StoreError（duplicate）に包まれる', () => {
    const f = fixture();
    addSlipAndBatch(f, key(1, 1, 1), 1);
    expect(() =>
      f.lines.insert(key(1, 1, 1), {
        binNumber: 1,
        settingValue: '1',
        measuredValue: '1',
        surfaceWaterRate: null,
      }),
    ).toThrow(expect.objectContaining({ name: 'StoreError', code: 'duplicate' }));
  });
});

describe('行値 IN の分割（C6 用。500 件ずつ）', () => {
  function slipKeys(
    count: number,
  ): { shipDate: string; shipNo: number; branchNo: number; slipNo: number }[] {
    return Array.from({ length: count }, (_, i) => ({
      shipDate: '2026-12-01',
      shipNo: (i % 999) + 1,
      branchNo: Math.floor(i / 999) + 1,
      slipNo: 1,
    }));
  }

  it.each([
    [0, 0],
    [1, 2],
    [500, 2],
    [501, 4],
  ])('キー %i 件で、問い合わせが %i 回（バッチ・明細が各 1 回ずつ）', (count, queries) => {
    const f = fixture();
    const counter = countExecutions(f.s.db);
    const reference = new BatchReference(new BatchStore(f.s.db), new LineStore(f.s.db));
    counter.reset();
    expect(reference.listBatchesOfSlips(slipKeys(count)).ok).toBe(true);
    expect(counter.count()).toBe(queries);
  });
});

describe('実行計画（表そのものの全件の走査がない）', () => {
  it('一覧・1 件・重複の検査・最大・見張りの数え・C6 の文に、索引のない SCAN がない', () => {
    const f = fixture();
    const executed = recordExecutions(f.s.db);
    addSlipAndBatch(f, key(1, 1, 1), 1);
    const batches = new BatchStore(f.s.db);
    const lines = new LineStore(f.s.db);
    const reference = new BatchReference(batches, lines);
    executed.length = 0;
    batches.listByDate('2026-12-01');
    batches.get(key(1, 1, 1));
    batches.findByDailyCount('2026-12-01', 1);
    batches.maxBatchNo(key(1, 1, 1));
    batches.maxDailyCount('2026-12-01');
    batches.countBySlip(key(1, 1, 1));
    lines.listByBatch(key(1, 1, 1));
    lines.countByBin(1);
    reference.listBatchesOfSlips([key(1, 1, 1)]);
    expect(executed.length).toBeGreaterThanOrEqual(10);
    for (const e of [...executed]) {
      const details = planOf(f.s.db, e).filter((d) => d !== 'SCAN CONSTANT ROW');
      expect(hasFullScan(details), `${e.sql}\n${details.join('\n')}`).toBe(false);
    }
  });

  it('ビン番号の数えは、覆い索引 idx_batch_lines_bin_number で引く', () => {
    const f = fixture();
    const plan = f.s.db
      .prepare('EXPLAIN QUERY PLAN SELECT COUNT(*) AS n FROM batch_lines WHERE bin_number = ?')
      .all(1) as { detail: string }[];
    expect(plan.map((r) => r.detail).join('\n')).toMatch(
      /COVERING INDEX idx_batch_lines_bin_number/,
    );
  });
});

describe('batchWriteTransaction の変換（取引を使わない直接の SQL）', () => {
  it('一意・主キー違反は、duplicate（field なし）のまま。conflict にしない', () => {
    const f = fixture();
    addSlipAndBatch(f, key(1, 1, 1), 1);
    const result = batchWriteTransaction(f.s.db, () => {
      f.s.db
        .prepare("INSERT INTO batches VALUES ('2026-12-01', 1, 1, 1, 1, 9, '08:00', '1.00')")
        .run();
      return ok(null);
    });
    expect(result.errors[0]?.kind).toBe('duplicate');
    expect(result.errors[0]?.field).toBe('');
    expect(result.errors[0]?.message).not.toMatch(/UNIQUE|batches/);
  });

  it('外部キー違反は、conflict', () => {
    const f = fixture();
    const result = batchWriteTransaction(f.s.db, () => {
      f.s.db
        .prepare("INSERT INTO batches VALUES ('2026-12-01', 9, 1, 1, 1, 1, '08:00', '1.00')")
        .run();
      return ok(null);
    });
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).not.toMatch(/FOREIGN|slips/);
  });

  it('CHECK 違反は、変換せず投げる（unexpected）。表の名前を出さない', () => {
    const f = fixture();
    insertSlipDirect(f.s.db, key(1, 1, 1), 1);
    expect(() =>
      batchWriteTransaction(f.s.db, () => {
        f.s.db
          .prepare("INSERT INTO batches VALUES ('2026-12-01', 1, 1, 1, 1, 1, '08:00', '0.00')")
          .run();
        return ok(null);
      }),
    ).toThrow(
      expect.objectContaining({
        name: 'StoreError',
        code: 'constraint',
        message: 'データの保存に失敗しました',
      }),
    );
    expect(rowCount(f.s.db, 'batches')).toBe(0);
  });

  it('openDatabase / ensureSchema を直接使っても、同じ表が作れる', () => {
    const db = openDatabase(':memory:');
    dbs.push(db);
    ensureSchema(db);
    expect(rowCount(db, 'batches')).toBe(0);
  });
});
