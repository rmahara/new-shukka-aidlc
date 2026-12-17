import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '../../../src/server/logger.ts';
import { startServer } from '../../../src/server/main.ts';
import type { RunningServer } from '../../../src/server/main.ts';
import {
  BUILT_IN_UNITS,
  GuardCheckError,
  verifyGuardRegistrations,
} from '../../../src/server/master/index.ts';
import {
  PLAN_PORT_EXPECTED,
  PlanPortCheckError,
  createPlanUsagePort,
  verifyPlanPortRegistrations,
} from '../../../src/server/plan/index.ts';
import { createWebRoot } from '../../u1/support/harness.ts';
import {
  countRows,
  createPlanOrThrow,
  insertInstructionValue,
  seedBulkPlans,
  setupPlan,
} from '../support/harness.ts';
import { countExecutions } from '../support/queryCounter.ts';
import { testPlanGuard } from '../support/testGuard.ts';

// BR34.2・BR34.3: u3 の口への見張りの登録と、u4 の口。起動の確認（NFR7.24・NFR8.42）。

describe('BR34.2 契約・配合・ビンの見張り（u3 の口に u4 が登録する）', () => {
  it('登録者 u4 が、Contract・Mix・Bin に登録されている', () => {
    const s = setupPlan();
    expect(s.guard.registrants()).toEqual({ Contract: ['u4'], Mix: ['u4'], Bin: ['u4'] });
  });

  it('予定で使われている契約・配合は、削除できない（出荷予定の件数つき）', () => {
    const s = setupPlan();
    createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { mixNumber: 'M002' });
    const contract = s.master.contracts.delete('C0001');
    expect(contract.errors[0]?.kind).toBe('in_use');
    expect(contract.errors[0]?.message).toContain('出荷予定（2 件）');
    expect(s.master.mixes.delete('M001').errors[0]?.kind).toBe('in_use');
    expect(s.master.mixes.delete('M003').ok).toBe(true);
    expect(s.master.contracts.delete('C0002').ok).toBe(true);
    expect(countRows(s.db, 'contracts')).toBe(2);
  });

  it('予定を消せば、契約・配合は削除できる', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan);
    s.plan.plans.delete(key);
    expect(s.master.contracts.delete('C0001').ok).toBe(true);
    expect(s.master.mixes.delete('M001').ok).toBe(true);
  });

  it('指示値の行があるビンは、使用中（出荷予定として数える）。ないビンは削除できる', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '337');
    const usage = s.guard.usage('Bin', '3').value;
    expect(usage?.byUsedBy).toEqual(expect.arrayContaining([{ usedBy: '出荷予定', count: 1 }]));
    expect(s.guard.checkDelete('Bin', '3').errors[0]?.kind).toBe('in_use');
    expect(s.guard.usage('Bin', '7').value?.byUsedBy ?? []).toEqual([]);
  });

  it('口で数えた伝票の件数が「出荷実績」として足され、出荷予定より先に出る（優先度）', () => {
    const s = setupPlan();
    const a = createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { mixNumber: 'M002' });
    s.port.register(testPlanGuard(s.db, (k) => (k === '2026-12-01/1/1' ? 3 : 0)).guard);
    const report = s.guard.usage('Contract', 'C0001').value;
    expect(report?.byUsedBy).toEqual([
      { usedBy: '出荷実績', count: 3 },
      { usedBy: '出荷予定', count: 2 },
    ]);
    expect(report?.total).toBe(5);
    expect(a.shipNo).toBe(1);
    expect(s.guard.checkDelete('Contract', 'C0001').errors[0]?.message).toContain(
      '出荷実績（3 件）',
    );
  });

  it('見張りは取引の中で呼ばれ（u3 の削除）、口の見張りも取引の中で呼ばれる', () => {
    const s = setupPlan();
    createPlanOrThrow(s.plan);
    const handle = testPlanGuard(s.db, () => 0);
    s.port.register(handle.guard);
    s.master.contracts.delete('C0001');
    expect(handle.inTransaction).toEqual([true]);
  });

  it('問い合わせの回数は、予定の数によらず一定（件数 1・キーの集め 1。501 件でも、口へは 1 回）', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupPlan({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    const keys = seedBulkPlans(s.db, 501);
    const handle = testPlanGuard(s.db, () => 0);
    s.port.register(handle.guard);
    // 契約 K000 の予定は 300 件・K001 は 201 件。
    counter.run.reset();
    s.plan.guards.Contract.countUsages('K000');
    expect(counter.run.count()).toBe(2);
    expect(handle.calls).toHaveLength(300);
    counter.run.reset();
    s.plan.guards.Mix.countUsages('M001');
    expect(counter.run.count()).toBe(2);
    expect(handle.calls.slice(300)).toHaveLength(501);
    counter.run.reset();
    s.plan.guards.Bin.countUsages('3');
    expect(counter.run.count()).toBe(1);
    expect(keys).toHaveLength(501);
  });

  it('予定のない契約は、キーを集めず、口も呼ばない', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupPlan({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    const handle = testPlanGuard(s.db, () => 1);
    s.port.register(handle.guard);
    counter.run.reset();
    expect(s.plan.guards.Contract.countUsages('C0003')).toEqual([]);
    expect(counter.run.count()).toBe(1);
    expect(handle.calls).toEqual([]);
  });

  it('見張りの前後で、データは変わらない', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '1');
    const before = ['plans', 'instruction_values', 'contracts', 'mixes', 'bins'].map((t) =>
      countRows(s.db, t),
    );
    s.guard.usage('Contract', 'C0001');
    s.guard.usage('Mix', 'M001');
    s.guard.usage('Bin', '3');
    expect(
      ['plans', 'instruction_values', 'contracts', 'mixes', 'bins'].map((t) => countRows(s.db, t)),
    ).toEqual(before);
  });

  it('見張りが例外を出すと、u3 の削除は失敗し、何も削除されない（安全側）', () => {
    const s = setupPlan();
    createPlanOrThrow(s.plan);
    s.port.register({
      registrant: 'u5',
      countUsages: () => [],
      countMany: () => {
        throw new Error('テスト用の失敗');
      },
    });
    expect(() => s.master.contracts.delete('C0001')).toThrow();
    expect(countRows(s.db, 'contracts')).toBe(3);
  });
});

describe('BR34.3 起動の確認（u4 の口）', () => {
  const makeLogger = () => {
    const lines: string[] = [];
    return { lines, logger: createLogger('info', { write: (l: string) => void lines.push(l) }) };
  };

  it('期待する登録者は u5 だけ。組み込みの一覧に u5 がなければ、登録がなくても失敗しない', () => {
    expect(PLAN_PORT_EXPECTED).toEqual(['u5']);
    const { lines, logger } = makeLogger();
    expect(verifyPlanPortRegistrations(createPlanUsagePort(), logger, ['u4']).missing).toEqual([]);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      event: 'plan-port-check',
      level: 30,
      missing: [],
    });
  });

  it('u5 が組み込まれているのに登録がなければ、PlanPortCheckError（足りない名前を記録に出す）', () => {
    const { lines, logger } = makeLogger();
    expect(() => verifyPlanPortRegistrations(createPlanUsagePort(), logger, ['u4', 'u5'])).toThrow(
      PlanPortCheckError,
    );
    const entry = JSON.parse(lines[0] ?? '{}');
    expect(entry).toMatchObject({
      event: 'plan-port-check',
      level: 50,
      missing: ['u5'],
      registrants: [],
    });
  });

  it('u5 が登録されていれば通り、登録者の一覧を記録に出す', () => {
    const s = setupPlan({ seed: false });
    s.port.register(testPlanGuard(s.db, () => 0).guard);
    const { lines, logger } = makeLogger();
    const result = verifyPlanPortRegistrations(s.port, logger, ['u4', 'u5']);
    expect(result).toEqual({ registrants: ['u5'], missing: [] });
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ registrants: ['u5'], missing: [] });
  });

  it('u3 の確認は、u4 を組み込み済みとして、u4 の登録が揃っていれば通る', () => {
    const s = setupPlan({ seed: false });
    const { logger } = makeLogger();
    expect(BUILT_IN_UNITS).toEqual([]);
    expect(verifyGuardRegistrations(s.guard, logger, ['u4']).missing).toEqual([]);
  });
});

describe('起動の手順（main.ts）', () => {
  const cleanups: (() => Promise<void> | void)[] = [];
  afterEach(async () => {
    while (cleanups.length > 0) await cleanups.pop()?.();
  });

  function freePort(): Promise<number> {
    return new Promise((resolve, reject) => {
      const server = createServer();
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        const address = server.address();
        const port = typeof address === 'object' && address !== null ? address.port : 0;
        server.close(() => resolve(port));
      });
    });
  }

  async function start(
    options: Parameters<typeof startServer>[1],
    lines: string[],
  ): Promise<RunningServer> {
    const dir = mkdtempSync(join(tmpdir(), 'shukka-u4-'));
    cleanups.push(() =>
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
    );
    const webRoot = createWebRoot();
    cleanups.push(() => rmSync(webRoot, { recursive: true, force: true }));
    return startServer(
      {
        PORT: String(await freePort()),
        DB_PATH: join(dir, 'd.db'),
        LOG_LEVEL: 'info',
        ADMIN_PASSWORD: 'fixture-admin-pw-77',
        USER_PASSWORD: 'fixture-user-pw-88',
      },
      { webRoot, logDestination: { write: (l: string) => void lines.push(l) }, ...options },
    );
  }

  it('既定で起動でき、u4 の見張りが登録され、guard-check と plan-port-check の行が出る', async () => {
    const lines: string[] = [];
    const running = await start({}, lines);
    cleanups.push(() => running.stop());
    const entries = lines.map((l) => JSON.parse(l));
    expect(entries.find((e) => e.event === 'guard-check')).toMatchObject({
      missing: [],
      kinds: { Contract: ['u4'], Mix: ['u4'], Bin: ['u4', 'u6'] },
    });
    expect(entries.find((e) => e.event === 'plan-port-check')).toMatchObject({ missing: [] });
    const res = await running.app.inject({ method: 'GET', url: '/api/plans' });
    expect(res.statusCode).toBe(401);
  }, 60000);

  it('u5 を組み込んだと宣言して、u5 の登録がなければ、起動が止まる（待ち受けない）', async () => {
    const lines: string[] = [];
    await expect(
      start(
        {
          builtInUnits: ['u4', 'u5'],
          registerGuards: (port) => {
            const guard = { registrant: 'u4', usedByCategories: [], countUsages: () => [] };
            for (const kind of ['Contract', 'Mix', 'Bin'] as const) port.register(kind, guard);
          },
        },
        lines,
      ),
    ).rejects.toThrow(PlanPortCheckError);
    const entry = lines.map((l) => JSON.parse(l)).find((e) => e.event === 'plan-port-check');
    expect(entry.missing).toEqual(['u5']);
    expect(lines.some((l) => l.includes('"event":"app.start"'))).toBe(false);
  }, 60000);

  it('u3 の見張り（u4）が欠けると、u3 の確認で止まる', async () => {
    const lines: string[] = [];
    await expect(start({ builtInUnits: ['u4'] }, lines)).rejects.toThrow(GuardCheckError);
  }, 60000);
});
