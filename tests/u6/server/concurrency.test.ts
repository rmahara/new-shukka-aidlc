import { afterEach, describe, expect, it } from 'vitest';
import {
  batchInput,
  call,
  createBatchHarness,
  createBatchOrThrow,
  createSlipTarget,
  insertSlipDirect,
  openSecondConnection,
  rowCount,
  setupBatch,
  tempDb,
  updateInput,
} from '../support/harness.ts';
import type { BatchSetup } from '../support/harness.ts';

// scalability-design §2・§3: 同時の登録の 3 段（NFR2.12・NFR7.35〜NFR7.37）。
const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function fileDb(): string {
  const temp = tempDb('shukka-u6');
  cleanups.push(temp.cleanup);
  return temp.path;
}

function busyOnWrite(second: { exec: (sql: string) => unknown }): string | null {
  try {
    second.exec('BEGIN IMMEDIATE');
    second.exec('ROLLBACK');
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'UNKNOWN';
  }
}

describe('①同じプロセスの並列の登録（直列の前提の確認）', () => {
  it('20 件の並列の登録で、別のバッチ数・当日累計バッチ数は成功し、同じ番号は重複になる', async () => {
    const h = await createBatchHarness({ level: 'silent' });
    cleanups.push(() => void h.app.close());
    createSlipTarget(h);
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        call(
          h,
          'POST',
          '/api/batches',
          'user',
          batchInput({ batchNo: (i % 10) + 1, dailyBatchCount: (i % 10) + 1 }),
        ),
      ),
    );
    expect(results.filter((r) => r.status === 200)).toHaveLength(10);
    expect(results.filter((r) => r.status === 409)).toHaveLength(10);
    expect(rowCount(h.db, 'batches')).toBe(10);
    expect(rowCount(h.db, 'batch_lines')).toBe(20);
  });
});

describe('②第 2 の接続で、取引の効果を確かめる', () => {
  it('確認のあと・バッチの保存のあと・明細の前に、第 2 の接続は書き込めない（SQLITE_BUSY）。終われば書ける', () => {
    const path = fileDb();
    const held: { second?: ReturnType<typeof openSecondConnection> } = {};
    const seen: (string | null)[] = [];
    const inTx: boolean[] = [];
    const s: BatchSetup = setupBatch({
      dbPath: path,
      batchHooks: {
        afterChecks: () => {
          seen.push(busyOnWrite(held.second as never));
          inTx.push(s.db.inTransaction);
        },
        afterBatchWrite: () => seen.push(busyOnWrite(held.second as never)),
        beforeLineWrite: () => seen.push(busyOnWrite(held.second as never)),
      },
    });
    cleanups.push(() => s.db.close());
    held.second = openSecondConnection(path);
    cleanups.push(() => held.second?.close());
    createSlipTarget(s);
    createBatchOrThrow(s.batch);
    expect(seen).toEqual(Array(4).fill('SQLITE_BUSY'));
    expect(inTx).toEqual([true]);
    expect(busyOnWrite(held.second)).toBeNull();
  });

  it('修正・削除の取引の中でも、第 2 の接続は書き込めない', () => {
    const path = fileDb();
    const second = { current: undefined as ReturnType<typeof openSecondConnection> | undefined };
    const seen: (string | null)[] = [];
    const s: BatchSetup = setupBatch({
      dbPath: path,
      batchHooks: { afterChecks: () => seen.push(busyOnWrite(second.current as never)) },
    });
    cleanups.push(() => s.db.close());
    second.current = openSecondConnection(path);
    cleanups.push(() => second.current?.close());
    createSlipTarget(s);
    const key = createBatchOrThrow(s.batch);
    seen.length = 0;
    expect(s.batch.batches.update(key, updateInput() as never).ok).toBe(true);
    expect(seen).toEqual(['SQLITE_BUSY']);
    expect(s.batch.batches.delete(key).ok).toBe(true);
    expect(busyOnWrite(second.current)).toBeNull();
  });

  it('afterChecks から同じ接続で入れ子の登録をすると、外側が重複（field なし）になり、内側も含めて全部戻る', () => {
    let nested = false;
    const s: BatchSetup = setupBatch({
      batchHooks: {
        afterChecks: () => {
          if (nested) return;
          nested = true;
          createBatchOrThrow(s.batch);
        },
      },
    });
    cleanups.push(() => s.db.close());
    createSlipTarget(s);
    const result = s.batch.batches.create(batchInput() as never);
    expect(result.errors[0]).toMatchObject({ kind: 'duplicate', field: '' });
    expect(result.errors[0]?.message).toContain('表示を読み直してください');
    expect(rowCount(s.db, 'batches')).toBe(0);
    expect(s.db.inTransaction).toBe(false);
  });
});

describe('③取引を使わない書き込みへの裏付け', () => {
  it('第 2 の接続が先に入れたバッチと同じ主キー・同じ当日累計バッチ数の直接の挿入は、制約が拒否する', () => {
    const path = fileDb();
    const s = setupBatch({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecondConnection(path);
    cleanups.push(() => second.close());
    createSlipTarget(s);
    createBatchOrThrow(s.batch);
    expect(() =>
      second.exec("INSERT INTO batches VALUES ('2026-12-01', 1, 1, 1, 1, 9, '08:00', '1.00')"),
    ).toThrow(/UNIQUE/);
    expect(() =>
      second.exec("INSERT INTO batches VALUES ('2026-12-01', 1, 1, 1, 2, 1, '08:00', '1.00')"),
    ).toThrow(/UNIQUE/);
  });

  it('確認のあと、第 2 の接続が当日累計バッチ数を先に取ると（取引の外の書き込み）、制約が重複として拾い、何も残らない', () => {
    const path = fileDb();
    const second = { current: undefined as ReturnType<typeof openSecondConnection> | undefined };
    const s: BatchSetup = setupBatch({
      dbPath: path,
      batchHooks: {
        afterChecks: () => {
          // 同じ接続の取引の中で、確認を通ったあとに別の行が同じ番号を取った状況を、直接の SQL で作る。
          insertSlipDirect(s.db, { shipDate: '2026-12-01', shipNo: 2, branchNo: 1, slipNo: 1 }, 2);
          s.db.exec("INSERT INTO batches VALUES ('2026-12-01', 2, 1, 1, 1, 1, '08:00', '1.00')");
        },
      },
    });
    cleanups.push(() => s.db.close());
    second.current = openSecondConnection(path);
    cleanups.push(() => second.current?.close());
    createSlipTarget(s);
    const result = s.batch.batches.create(batchInput() as never);
    expect(result.errors[0]?.kind).toBe('duplicate');
    expect(rowCount(s.db, 'batches')).toBe(0);
    expect(rowCount(s.db, 'batch_lines')).toBe(0);
  });

  it('確認のあと、取引の中の直接の SQL で伝票が（バッチなしのうちに）消えると、登録は conflict。何も変わらない', () => {
    const s: BatchSetup = setupBatch({
      batchHooks: {
        afterChecks: () => {
          s.db.exec('DELETE FROM slips');
        },
      },
    });
    cleanups.push(() => s.db.close());
    createSlipTarget(s);
    const result = s.batch.batches.create(batchInput() as never);
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(rowCount(s.db, 'batches')).toBe(0);
  });
});
