import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import {
  call,
  countRows,
  createPlanHarness,
  createPlanOrThrow,
  planInput,
  setupPlan,
} from '../support/harness.ts';
import type { PlanHarness } from '../support/harness.ts';

// scalability-design §2: 同時の登録の 3 段（NFR2.4・NFR2.6）。BR31.3。
const cleanups: (() => void)[] = [];
afterEach(() => {
  while (cleanups.length > 0) cleanups.pop()?.();
});

function tempDbPath(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shukka-u4-conc-'));
  cleanups.push(() =>
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  );
  return join(dir, 'plans.db');
}

/** 同じファイルを開く第 2 の接続。待ち時間 0（すぐ SQLITE_BUSY にする）。 */
function openSecond(path: string): Database.Database {
  const second = new Database(path);
  second.pragma('busy_timeout = 0');
  cleanups.push(() => second.close());
  return second;
}

function busyOnWrite(second: Database.Database): string | null {
  try {
    second.exec('BEGIN IMMEDIATE');
    second.exec('ROLLBACK');
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? 'UNKNOWN';
  }
}

describe('①同じプロセスの並列の登録（直列の前提の確認。取引の効果の証明ではない）', () => {
  it('20 件の並列の登録が、すべて別の番号で成功する', async () => {
    const h: PlanHarness = await createPlanHarness({ level: 'silent' });
    cleanups.push(() => void h.app.close());
    for (let i = 0; i < 20; i += 1) {
      const code = `K${String(i).padStart(3, '0')}`;
      h.db
        .prepare(
          "INSERT INTO contracts (contract_code, contractor_name, site_name) VALUES (?, 'テスト施工', 'テスト現場')",
        )
        .run(code);
    }
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        call(
          h,
          'POST',
          '/api/plans',
          'user',
          planInput({ contractCode: `K${String(i).padStart(3, '0')}` }),
        ),
      ),
    );
    expect(results.every((r) => r.status === 200)).toBe(true);
    const numbers = results.map((r) => `${r.body.value.shipNo}-${r.body.value.branchNo}`);
    expect(new Set(numbers).size).toBe(20);
    expect(countRows(h.db, 'plans')).toBe(20);
  });

  it('同じ契約への並列の登録（配合ごと）も、枝番が重ならない', async () => {
    const s = setupPlan();
    const keys = ['M001', 'M002', 'M003'].map((mixNumber) =>
      createPlanOrThrow(s.plan, { mixNumber }),
    );
    expect(keys.map((k) => `${k.shipNo}-${k.branchNo}`)).toEqual(['1-1', '1-2', '1-3']);
  });
});

describe('②第 2 の接続で、取引の効果を確かめる（BEGIN IMMEDIATE が書き込みの権利を取っている間）', () => {
  it('確認のあと・挿入の前に、第 2 の接続は書き込めない（SQLITE_BUSY）。取引が終われば書ける', () => {
    const path = tempDbPath();
    const held: { second?: Database.Database } = {};
    const seen: (string | null)[] = [];
    const s = setupPlan({
      dbPath: path,
      hooks: {
        afterChecks: () => seen.push(busyOnWrite(held.second as Database.Database)),
        beforeInsert: () => seen.push(busyOnWrite(held.second as Database.Database)),
      },
    });
    cleanups.push(() => s.db.close());
    held.second = openSecond(path);
    createPlanOrThrow(s.plan);
    expect(seen).toEqual(['SQLITE_BUSY', 'SQLITE_BUSY']);
    expect(busyOnWrite(held.second as Database.Database)).toBeNull();
  });

  it('取引の外では、第 2 の接続は書ける（確かめ方の対照）', () => {
    const path = tempDbPath();
    const s = setupPlan({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecond(path);
    expect(busyOnWrite(second)).toBeNull();
  });
});

describe('③取引を使わない書き込みへの裏付け', () => {
  it('第 2 の接続が (出荷日・契約・配合) の同じ予定を先に入れると、登録は duplicate（既存の番号つき）', () => {
    const path = tempDbPath();
    const s = setupPlan({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecond(path);
    second.exec(
      "INSERT INTO plans VALUES ('2026-12-01', 5, 1, 'C0001', 'M001', '1.00', '08:00', '')",
    );
    const result = s.plan.plans.create(planInput() as never);
    expect(result.errors[0]?.kind).toBe('duplicate');
    expect(result.errors[0]?.details).toMatchObject({ existing: '005-01' });
    expect(countRows(s.db, 'plans')).toBe(1);
  });

  it('第 2 の接続が先に入れた最大の番号の次から振る（番号が重ならない）', () => {
    const path = tempDbPath();
    const s = setupPlan({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecond(path);
    second.exec(
      "INSERT INTO plans VALUES ('2026-12-01', 5, 1, 'C0002', 'M001', '1.00', '08:00', '')",
    );
    const key = createPlanOrThrow(s.plan);
    expect([key.shipNo, key.branchNo]).toEqual([6, 1]);
  });

  it('同じ出荷日・出荷No・枝番の直接の挿入は、制約が拒否する（表に対する直接の SQL）', () => {
    const path = tempDbPath();
    const s = setupPlan({ dbPath: path });
    cleanups.push(() => s.db.close());
    const second = openSecond(path);
    createPlanOrThrow(s.plan);
    expect(() =>
      second.exec(
        "INSERT INTO plans VALUES ('2026-12-01', 1, 1, 'C0002', 'M002', '1.00', '08:00', '')",
      ),
    ).toThrow(/UNIQUE/);
  });
});
