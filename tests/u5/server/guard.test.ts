import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '../../../src/server/logger.ts';
import { startServer } from '../../../src/server/main.ts';
import type { RunningServer } from '../../../src/server/main.ts';
import {
  createSlipModule,
  createSlipUsagePort,
  SLIP_PORT_EXPECTED,
  SlipPortCheckError,
  SLIP_UNIT,
  verifySlipPortRegistrations,
} from '../../../src/server/slip/index.ts';
import { createWebRoot } from '../../u1/support/harness.ts';
import { createPlanOrThrow, seedBulkPlans } from '../../u4/support/harness.ts';
import { countExecutions } from '../../u4/support/queryCounter.ts';
import { countRows, createSlipOrThrow, seedBulkSlips, setupSlip } from '../support/harness.ts';
import { testSlipGuard } from '../support/testGuard.ts';

// BR43.2・BR43.3: u4 の口への見張りと、u5 の口。起動の確認（NFR7.31・NFR8.50）。

describe('BR43.2 u4 の口への見張り', () => {
  it('登録者 u5 が、u4 の口に登録されている', () => {
    const s = setupSlip();
    expect(s.port.registrants()).toEqual(['u5']);
  });

  it('伝票がある予定は、u4 が削除させない（in_use・出荷実績の件数つき）。伝票を消せば消せる', () => {
    const s = setupSlip();
    const plan = createPlanOrThrow(s.plan);
    const a = createSlipOrThrow(s.slip);
    const b = createSlipOrThrow(s.slip);
    const result = s.plan.plans.delete(plan);
    expect(result.errors[0]?.kind).toBe('in_use');
    expect(result.errors[0]?.message).toContain('出荷実績（2 件）');
    s.slip.slips.delete(a);
    s.slip.slips.delete(b);
    expect(s.plan.plans.delete(plan).ok).toBe(true);
  });

  it('契約・配合の使用状況に「出荷実績」の件数が出て、削除できない', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    createSlipOrThrow(s.slip);
    createSlipOrThrow(s.slip);
    const report = s.guard.usage('Contract', 'C0001').value;
    expect(report?.byUsedBy).toEqual([
      { usedBy: '出荷実績', count: 2 },
      { usedBy: '出荷予定', count: 1 },
    ]);
    expect(s.master.contracts.delete('C0001').errors[0]?.message).toContain('出荷実績（2 件）');
    expect(s.master.mixes.delete('M001').errors[0]?.kind).toBe('in_use');
  });

  it('読めないキー・範囲外のキーは、問い合わせをせず 0 件（例外にしない）', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupSlip({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    counter.run.reset();
    expect(s.slip.guard.countUsages('abc')).toEqual([]);
    expect(s.slip.guard.countUsages('2026-12-01/0/1')).toEqual([]);
    expect(s.slip.guard.countMany(['abc', 'x/y/z'])).toEqual([]);
    expect(counter.run.count()).toBe(0);
  });

  it('countUsages・countMany の件数は「出荷実績」。0 件は空。countMany は 1 回の問い合わせ（500 件ずつ）', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupSlip({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    const plans = seedBulkSlips(s.db, 501, 600);
    expect(s.slip.guard.countUsages('2030-01-01/1/1')).toEqual([{ usedBy: '出荷実績', count: 2 }]);
    expect(s.slip.guard.countUsages('2030-01-01/9/1')).toEqual([]);
    counter.run.reset();
    const keys = plans.slice(0, 50).map((p) => `${p.shipDate}/${p.shipNo}/${p.branchNo}`);
    expect(s.slip.guard.countMany(keys)).toEqual([{ usedBy: '出荷実績', count: 51 + 50 - 1 + 0 }]);
    expect(counter.run.count()).toBe(1);
    counter.run.reset();
    s.slip.guard.countMany(plans.map((p) => `${p.shipDate}/${p.shipNo}/${p.branchNo}`));
    expect(counter.run.count()).toBe(2);
  });

  it('契約の見張りの合計: 予定 1 + キーの集め 1 + countMany ⌈予定数 ÷ 500⌉ 回（u4 の呼び出し）', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupSlip({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    seedBulkPlans(s.db, 501);
    counter.run.reset();
    s.plan.guards.Mix.countUsages('M001'); // 配合 M001 の予定は 501 件
    expect(counter.run.count()).toBe(2 + 2);
  });

  it('見張りは読むだけ。前後でデータが変わらない', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    createSlipOrThrow(s.slip);
    const before = ['slips', 'plans'].map((t) => countRows(s.db, t));
    s.guard.usage('Contract', 'C0001');
    s.slip.guard.countUsages('2026-12-01/1/1');
    expect(['slips', 'plans'].map((t) => countRows(s.db, t))).toEqual(before);
  });
});

describe('BR43.3 u5 の口と起動の確認', () => {
  const makeLogger = () => {
    const lines: string[] = [];
    return { lines, logger: createLogger('info', { write: (l: string) => void lines.push(l) }) };
  };

  it('期待する登録者は u6 だけ。組み込みの一覧に u6 がなければ、登録がなくても失敗しない', () => {
    expect(SLIP_PORT_EXPECTED).toEqual(['u6']);
    const { lines, logger } = makeLogger();
    expect(
      verifySlipPortRegistrations(createSlipUsagePort(), logger, ['u4', 'u5']).missing,
    ).toEqual([]);
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      event: 'slip-port-check',
      level: 30,
      missing: [],
    });
  });

  it('u6 が組み込まれているのに登録がなければ、SlipPortCheckError（足りない名前を記録に出す）', () => {
    const { lines, logger } = makeLogger();
    expect(() => verifySlipPortRegistrations(createSlipUsagePort(), logger, ['u5', 'u6'])).toThrow(
      SlipPortCheckError,
    );
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({
      event: 'slip-port-check',
      level: 50,
      missing: ['u6'],
      registrants: [],
    });
  });

  it('成功側の対照: createSlipModule に u6 の代わりの見張りを登録すれば通る', () => {
    const s = setupSlip({ seed: false });
    const slip = createSlipModule(s.db, s.master, s.plan, createSlipUsagePort());
    slip.port.register(testSlipGuard(s.db, () => 0).guard);
    const { lines, logger } = makeLogger();
    expect(verifySlipPortRegistrations(slip.port, logger, ['u5', 'u6'])).toEqual({
      registrants: ['u6'],
      missing: [],
    });
    expect(JSON.parse(lines[0] ?? '{}')).toMatchObject({ registrants: ['u6'], missing: [] });
  });

  it('SLIP_UNIT は u5', () => {
    expect(SLIP_UNIT).toBe('u5');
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
    const dir = mkdtempSync(join(tmpdir(), 'shukka-u5-'));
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

  it('既定で起動でき、slip-port-check の行が出て、plan-port-check の registrants に u5 が含まれる', async () => {
    const lines: string[] = [];
    const running = await start({}, lines);
    cleanups.push(() => running.stop());
    const entries = lines.map((l) => JSON.parse(l));
    expect(entries.find((e) => e.event === 'slip-port-check')).toMatchObject({
      missing: [],
      registrants: ['u6'],
    });
    expect(entries.find((e) => e.event === 'plan-port-check')).toMatchObject({
      missing: [],
      registrants: ['u5'],
    });
    expect((await running.app.inject({ method: 'GET', url: '/api/slips' })).statusCode).toBe(401);
  }, 60000);

  it('既定の一覧で、伝票を持つ予定の削除が in_use になる（SLIP_UNIT の足し忘れの検出）', async () => {
    const lines: string[] = [];
    const running = await start({}, lines);
    cleanups.push(() => running.stop());
    const cookie = `sid=${running.sessions.create('user', 'general').sessionId}`;
    const headers = { cookie };
    // u1 の起動では、契約・配合のマスタが空なので、直接の SQL で予定と伝票を入れる。
    const { openDatabase } = await import('../../../src/server/db/database.ts');
    const db = openDatabase(running.config.dbPath);
    db.exec(
      "INSERT INTO contracts (contract_code, contractor_name, site_name) VALUES ('C0001', 'テスト施工', 'テスト現場');" +
        " INSERT INTO mixes (mix_number, mix_name, volume_surcharge) VALUES ('M001', 'テスト配合', '0');" +
        " INSERT INTO plans VALUES ('2026-12-01', 1, 1, 'C0001', 'M001', '1.00', '08:00', '');" +
        " INSERT INTO slips VALUES ('2026-12-01', 1, 1, 1, 'C0001', 'M001', 1, 'TEST-01', '4.00', '08:30');",
    );
    db.close();
    const res = await running.app.inject({
      method: 'DELETE',
      url: '/api/plans/2026-12-01/1/1',
      headers,
    });
    expect(res.statusCode).toBe(409);
    expect(res.json().errors[0].kind).toBe('in_use');
  }, 60000);

  it('u6 を組み込んだと宣言して、u6 の登録がなければ、起動が止まる（u3 の u6:Bin は先に登録する）', async () => {
    const lines: string[] = [];
    await expect(
      start(
        {
          builtInUnits: ['u4', 'u6'],
          registerGuards: (port) => {
            for (const registrant of ['u4', 'u6']) {
              const guard = { registrant, usedByCategories: [], countUsages: () => [] };
              for (const kind of ['Contract', 'Mix', 'Bin'] as const) port.register(kind, guard);
            }
          },
        },
        lines,
      ),
    ).rejects.toThrow(SlipPortCheckError);
    const entry = lines.map((l) => JSON.parse(l)).find((e) => e.event === 'slip-port-check');
    expect(entry.missing).toEqual(['u6']);
    expect(lines.some((l) => l.includes('"event":"app.start"'))).toBe(false);
  }, 60000);
});
