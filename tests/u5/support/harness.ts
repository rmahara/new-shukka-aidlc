import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../../src/server/app.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { AuthService } from '../../../src/server/identity/authService.ts';
import { PasswordService } from '../../../src/server/identity/passwordService.ts';
import { SessionStore } from '../../../src/server/identity/sessionStore.ts';
import { UserStore } from '../../../src/server/identity/userStore.ts';
import { createLogger } from '../../../src/server/logger.ts';
import {
  createSlipModule,
  createSlipUsagePort,
  registerSlipGuards,
} from '../../../src/server/slip/index.ts';
import type { SlipModule, SlipModuleHooks, SlipUsagePort } from '../../../src/server/slip/index.ts';
import { createWebRoot } from '../../u1/support/harness.ts';
import { createPlanOrThrow, setupPlan } from '../../u4/support/harness.ts';
import type { PlanSetup, SetupOptions as PlanSetupOptions } from '../../u4/support/harness.ts';

// テストの値は、架空のものだけ（NFR5.5）。実在の取引先名・単価・車両の番号は書かない。

export type Who = 'admin' | 'user' | 'none';

export interface SlipSetup extends PlanSetup {
  readonly slip: SlipModule;
  readonly slipPort: SlipUsagePort;
}

export interface SlipSetupOptions extends Omit<PlanSetupOptions, 'hooks'> {
  readonly hooks?: SlipModuleHooks;
}

/** 本物の SQLite に、u3・u4・u5 の部品一式を作る（データベースはモックにしない）。 */
export function setupSlip(options: SlipSetupOptions = {}): SlipSetup {
  const { hooks, ...planOptions } = options;
  const base = setupPlan(planOptions);
  const slipPort = createSlipUsagePort();
  const slip = createSlipModule(base.db, base.master, base.plan, slipPort, hooks);
  registerSlipGuards(base.port, slip);
  return { ...base, slip, slipPort };
}

export function slipInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    shipDate: '2026-12-01',
    shipNo: 1,
    branchNo: 1,
    vehicleNumber: 'TEST-01',
    quantity: '4',
    departureTime: '08:30',
    ...overrides,
  };
}

export interface CreatedSlip {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
  readonly dailySlipCount: number;
}

/** 伝票を登録し、振られた番号を返す（失敗なら例外）。 */
export function createSlipOrThrow(
  slip: SlipModule,
  overrides: Record<string, unknown> = {},
): CreatedSlip {
  const result = slip.slips.create(slipInput(overrides) as never);
  if (!result.ok || result.value === null) {
    throw new Error(`failed to create slip: ${JSON.stringify(result.errors)}`);
  }
  return result.value;
}

/** 予定 1 件と、その伝票 n 件を作る（予定は既定の出荷日・契約・配合）。 */
export function createPlanWithSlips(
  s: SlipSetup,
  count: number,
  planOverrides: Record<string, unknown> = {},
): { shipDate: string; shipNo: number; branchNo: number } {
  const plan = createPlanOrThrow(s.plan, planOverrides);
  for (let i = 0; i < count; i += 1) createSlipOrThrow(s.slip, { ...plan });
  return plan;
}

export function countRows(db: Db, table: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n: number }).n;
}

/** u5・u4 の表を空にする（外部キーの順序）。 */
export function resetSlipData(db: Db): void {
  db.exec('DELETE FROM slips');
  db.exec('DELETE FROM instruction_values');
  db.exec('DELETE FROM plans');
}

/** 同じファイルを開く第 2 の接続。待ち時間 0（すぐ SQLITE_BUSY にする）。 */
export function openSecondConnection(path: string): Database.Database {
  const second = new Database(path);
  second.pragma('busy_timeout = 0');
  return second;
}

/** 一時ファイルのデータベースのパスと、後始末。 */
export function tempDb(prefix = 'shukka-u5'): { path: string; cleanup: () => void } {
  const dir = mkdtempSync(join(tmpdir(), `${prefix}-`));
  return {
    path: join(dir, 'slips.db'),
    cleanup: () => rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  };
}

export interface SlipHarness extends SlipSetup {
  readonly app: FastifyInstance;
  readonly logLines: string[];
  readonly cookies: Readonly<Record<'admin' | 'user', string>>;
}

export interface ApiResult {
  readonly status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、応答の JSON を自由に読む
  readonly body: any;
}

/** アプリまで組み立てる。Session は、ログインを通さず、直接作る（scrypt の時間を使わない）。 */
export async function createSlipHarness(
  options: SlipSetupOptions & { level?: 'info' | 'warn' | 'error' | 'silent' } = {},
): Promise<SlipHarness> {
  const setup = setupSlip(options);
  const sessions = new SessionStore();
  const logLines: string[] = [];
  const logger = createLogger(options.level ?? 'info', {
    write: (line: string) => {
      logLines.push(line);
    },
  });
  const auth = new AuthService({
    users: new UserStore(setup.db),
    sessions,
    passwords: await PasswordService.create(),
  });
  const app = await buildApp({
    logger,
    auth,
    sessions,
    allowedOrigins: ['http://localhost:3000'],
    webRoot: createWebRoot(),
    master: setup.master,
    plan: setup.plan,
    slip: setup.slip,
  });
  const cookies = {
    admin: `sid=${sessions.create('admin', 'administrator').sessionId}`,
    user: `sid=${sessions.create('user', 'general').sessionId}`,
  };
  return { ...setup, app, logLines, cookies };
}

export async function call(
  harness: SlipHarness,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  who: Who = 'user',
  payload?: unknown,
): Promise<ApiResult> {
  const response = await harness.app.inject({
    method,
    url,
    ...(who === 'none' ? {} : { headers: { cookie: harness.cookies[who] } }),
    ...(payload === undefined ? {} : { payload: payload as object }),
  });
  return { status: response.statusCode, body: response.json() };
}

/** 伝票を、表への直接の SQL で、大量に入れる（時間・実行計画・分割のテスト用）。予定 plans 件に、伝票 slips 件。 */
export function seedBulkSlips(
  db: Db,
  planCount: number,
  slipCount: number,
): { shipDate: string; shipNo: number; branchNo: number }[] {
  const days = 300;
  const addContract = db.prepare(
    "INSERT OR IGNORE INTO contracts (contract_code, contractor_name, site_name) VALUES (?, 'テスト施工', 'テスト現場')",
  );
  const addPlan = db.prepare(
    "INSERT INTO plans (ship_date, ship_no, branch_no, contract_code, mix_number, planned_quantity, start_time, remarks) VALUES (?, ?, 1, ?, 'M001', '10.00', '08:00', '')",
  );
  const addSlip = db.prepare(
    "INSERT INTO slips (ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time) VALUES (?, ?, 1, ?, ?, 'M001', ?, 'TEST-01', '4.00', ?)",
  );
  const dateOf = (i: number): string => {
    const m = String(Math.floor((i % days) / 28) + 1).padStart(2, '0');
    const d = String((i % 28) + 1).padStart(2, '0');
    return `2030-${m}-${d}`;
  };
  const plans: { shipDate: string; shipNo: number; branchNo: number }[] = [];
  const dailyCount = new Map<string, number>();
  const slipNos: number[] = [];
  db.transaction(() => {
    for (let c = 0; c <= Math.floor(planCount / days); c += 1) {
      addContract.run(`K${String(c).padStart(3, '0')}`);
    }
    for (let i = 0; i < planCount; i += 1) {
      const c = Math.floor(i / days);
      const key = { shipDate: dateOf(i), shipNo: c + 1, branchNo: 1 };
      addPlan.run(key.shipDate, key.shipNo, `K${String(c).padStart(3, '0')}`);
      plans.push(key);
      slipNos.push(0);
    }
    for (let i = 0; i < slipCount; i += 1) {
      const pi = i % planCount;
      const plan = plans[pi];
      if (plan === undefined) continue;
      slipNos[pi] = (slipNos[pi] ?? 0) + 1;
      const daily = (dailyCount.get(plan.shipDate) ?? 0) + 1;
      dailyCount.set(plan.shipDate, daily);
      const hour = String(i % 24).padStart(2, '0');
      const minute = String(i % 60).padStart(2, '0');
      addSlip.run(
        plan.shipDate,
        plan.shipNo,
        slipNos[pi],
        `K${String(plan.shipNo - 1).padStart(3, '0')}`,
        daily,
        `${hour}:${minute}`,
      );
    }
  })();
  return plans;
}
