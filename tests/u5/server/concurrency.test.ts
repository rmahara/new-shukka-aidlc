import { afterEach, describe, expect, it } from 'vitest';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import {
  call,
  countRows,
  createSlipHarness,
  createSlipOrThrow,
  openSecondConnection,
  setupSlip,
  slipInput,
  tempDb,
} from '../support/harness.ts';
import type { SlipSetup } from '../support/harness.ts';
import { testSlipGuard } from '../support/testGuard.ts';

// scalability-design §2・§3: 同時の登録の 3 段（NFR2.7〜NFR2.9）。BR41.4・AC4.1.4。
const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function fileDb(): string {
  const temp = tempDb();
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

describe('①同じプロセスの並列の登録（直列の前提の確認。取引の効果の証明ではない）', () => {
  it('20 件の並列の登録が、同じ予定と別の予定にまたがって、すべて別の番号で成功する', async () => {
    const h = await createSlipHarness({ level: 'silent' });
    cleanups.push(() => void h.app.close());
    createPlanOrThrow(h.plan);
    createPlanOrThrow(h.plan, { mixNumber: 'M002' });
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        call(h, 'POST', '/api/slips', 'user', slipInput({ branchNo: (i % 2) + 1 })),
      ),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const slipNos = results.map((r) => `${r.body.value.branchNo}-${r.body.value.slipNo}`);
    expect(new Set(slipNos).size).toBe(20);
    const dailies = results.map((r) => r.body.value.dailySlipCount as number).sort((a, b) => a - b);
    expect(dailies).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(countRows(h.db, 'slips')).toBe(20);
  });
});

describe('②第 2 の接続で、取引の効果を確かめる（BEGIN IMMEDIATE が書き込みの権利を取っている間）', () => {
  it('確認のあと・挿入の前に、第 2 の接続は書き込めない（SQLITE_BUSY）。取引が終われば書ける', () => {
    const path = fileDb();
    const held: { second?: ReturnType<typeof openSecondConnection> } = {};
    const seen: (string | null)[] = [];
    const inTx: boolean[] = [];
    const s: SlipSetup = setupSlip({
      dbPath: path,
      hooks: {
        afterChecks: () => {
          seen.push(busyOnWrite(held.second as never));
          inTx.push(s.db.inTransaction);
        },
        beforeInsert: () => seen.push(busyOnWrite(held.second as never)),
      },
    });
    cleanups.push(() => s.db.close());
    held.second = openSecondConnection(path);
    cleanups.push(() => held.second?.close());
    createPlanOrThrow(s.plan);
    createSlipOrThrow(s.slip);
    expect(seen).toEqual(['SQLITE_BUSY', 'SQLITE_BUSY']);
    expect(inTx).toEqual([true]);
    expect(busyOnWrite(held.second)).toBeNull();
  });

  it('削除の取引の中の数えでも、第 2 の接続は書き込めない（見張りの中で db.inTransaction が真）', () => {
    const path = fileDb();
    const s = setupSlip({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecondConnection(path);
    cleanups.push(() => second.close());
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    const seen: (string | null)[] = [];
    const handle = testSlipGuard(s.db, () => {
      seen.push(busyOnWrite(second));
      return 0;
    });
    s.slipPort.register(handle.guard);
    expect(s.slip.slips.delete(key).ok).toBe(true);
    expect(seen).toEqual(['SQLITE_BUSY']);
    expect(handle.inTransaction).toEqual([true]);
  });

  it('afterChecks から同じ接続で入れ子の登録をすると、外側と内側が別の番号で成功する', () => {
    const results: { slipNo: number; dailySlipCount: number }[] = [];
    let nested = false;
    const s: SlipSetup = setupSlip({
      hooks: {
        afterChecks: () => {
          if (nested) return;
          nested = true;
          results.push(createSlipOrThrow(s.slip));
        },
      },
    });
    createPlanOrThrow(s.plan);
    results.push(createSlipOrThrow(s.slip));
    expect(results.map((r) => [r.slipNo, r.dailySlipCount])).toEqual([
      [1, 1],
      [2, 2],
    ]);
    expect(countRows(s.db, 'slips')).toBe(2);
  });

  it('beforeInsert から入れ子にすると、外側が conflict（採番の失敗）になって何も変わらない', () => {
    let nested = false;
    const s: SlipSetup = setupSlip({
      hooks: {
        beforeInsert: () => {
          if (nested) return;
          nested = true;
          createSlipOrThrow(s.slip);
        },
      },
    });
    createPlanOrThrow(s.plan);
    const result = s.slip.slips.create(slipInput() as never);
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toContain('もう一度登録してください');
    expect(countRows(s.db, 'slips')).toBe(0);
    expect(s.db.inTransaction).toBe(false);
  });
});

describe('③取引を使わない書き込みへの裏付け', () => {
  it('第 2 の接続が先に入れた最大の番号の次から振る（番号が重ならない）', () => {
    const path = fileDb();
    const s = setupSlip({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecondConnection(path);
    cleanups.push(() => second.close());
    createPlanOrThrow(s.plan);
    second.exec(
      "INSERT INTO slips VALUES ('2026-12-01', 1, 1, 1, 'C0001', 'M001', 5, 'TEST-01', '1.00', '08:00')",
    );
    const key = createSlipOrThrow(s.slip);
    expect([key.slipNo, key.dailySlipCount]).toEqual([2, 6]);
  });

  it('同じ主キー・同じ (出荷日・当日伝票累計台数) の直接の挿入は、制約が拒否する', () => {
    const path = fileDb();
    const s = setupSlip({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecondConnection(path);
    cleanups.push(() => second.close());
    createPlanOrThrow(s.plan);
    createSlipOrThrow(s.slip);
    expect(() =>
      second.exec(
        "INSERT INTO slips VALUES ('2026-12-01', 1, 1, 1, 'C0001', 'M001', 9, 'TEST-01', '1.00', '08:00')",
      ),
    ).toThrow(/UNIQUE/);
    expect(() =>
      second.exec(
        "INSERT INTO slips VALUES ('2026-12-01', 1, 1, 2, 'C0001', 'M001', 1, 'TEST-01', '1.00', '08:00')",
      ),
    ).toThrow(/UNIQUE/);
  });

  it('確認のあと・保存の前に、取引の中の直接の SQL で予定が消えると、登録は conflict（予定がない）。何も変わらない', () => {
    const path = fileDb();
    const s: SlipSetup = setupSlip({
      dbPath: path,
      hooks: {
        afterChecks: () => {
          s.db.exec('DELETE FROM plans'); // 同じ接続の取引の中の直接の SQL（外部キーの順序は伝票がないので問題なし）
        },
      },
    });
    cleanups.push(() => s.db.close());
    createPlanOrThrow(s.plan);
    const result = s.slip.slips.create(slipInput() as never);
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(countRows(s.db, 'slips')).toBe(0);
  });
});
