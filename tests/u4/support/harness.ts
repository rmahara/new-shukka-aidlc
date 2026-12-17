import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../../src/server/app.ts';
import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { AuthService } from '../../../src/server/identity/authService.ts';
import { PasswordService } from '../../../src/server/identity/passwordService.ts';
import { SessionStore } from '../../../src/server/identity/sessionStore.ts';
import { UserStore } from '../../../src/server/identity/userStore.ts';
import { createLogger } from '../../../src/server/logger.ts';
import { createDeletionGuardPort, createMasterModule } from '../../../src/server/master/index.ts';
import type { DeletionGuardPort, MasterModule } from '../../../src/server/master/index.ts';
import {
  createPlanModule,
  createPlanUsagePort,
  registerPlanGuards,
} from '../../../src/server/plan/index.ts';
import type { PlanModule, PlanModuleHooks, PlanUsagePort } from '../../../src/server/plan/index.ts';
import { contractInput, seedBins, seedMix } from '../../u3/support/builders.ts';
import { createWebRoot } from '../../u1/support/harness.ts';

// テストの値は、架空のものだけ（NFR5.4）。実在の取引先名・単価は書かない。

export type Who = 'admin' | 'user' | 'none';

export interface PlanSetup {
  readonly db: Db;
  readonly guard: DeletionGuardPort;
  readonly master: MasterModule;
  readonly port: PlanUsagePort;
  readonly plan: PlanModule;
}

export interface SetupOptions {
  /** 省略すればインメモリ。同時登録のテストだけ、一時ファイルのパスを渡す。 */
  readonly dbPath?: string;
  readonly hooks?: PlanModuleHooks;
  /** 契約・配合・ビンを入れるか（既定は入れる）。 */
  readonly seed?: boolean;
  /** データベースを開いた直後、部品を作る前に呼ぶ（準備した文を包むため）。 */
  readonly prepareDb?: (db: Db) => void;
}

/** 契約 C0001・C0002、配合 M001〜M003、ビン 1〜7 を入れる。 */
export function seedMasters(master: MasterModule): void {
  seedBins(master);
  seedMix(master);
  seedMix(master, { mixNumber: 'M002', mixName: 'テスト配合 B' });
  seedMix(master, { mixNumber: 'M003', mixName: 'テスト配合 C' });
  for (const code of ['C0001', 'C0002', 'C0003']) {
    const result = master.contracts.create(
      contractInput({ contractCode: code, siteName: `テスト現場${code}` }) as never,
    );
    if (!result.ok) throw new Error(`seed contract failed: ${JSON.stringify(result.errors)}`);
  }
}

/** 本物の SQLite に、u3・u4 の部品一式を作る（データベースはモックにしない）。 */
export function setupPlan(options: SetupOptions = {}): PlanSetup {
  const db = openDatabase(options.dbPath ?? ':memory:');
  ensureSchema(db);
  options.prepareDb?.(db);
  const guard = createDeletionGuardPort(db);
  const master = createMasterModule(db, guard);
  const port = createPlanUsagePort();
  const plan = createPlanModule(db, master, port, options.hooks);
  registerPlanGuards(guard, plan);
  if (options.seed !== false) seedMasters(master);
  return { db, guard, master, port, plan };
}

export function planInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    shipDate: '2026-12-01',
    contractCode: 'C0001',
    mixNumber: 'M001',
    plannedQuantity: '12.5',
    startTime: '08:30',
    remarks: 'テスト備考',
    ...overrides,
  };
}

/** 予定を登録し、振られたキーを返す（失敗なら例外）。 */
export function createPlanOrThrow(
  plan: PlanModule,
  overrides: Record<string, unknown> = {},
): { shipDate: string; shipNo: number; branchNo: number } {
  const result = plan.plans.create(planInput(overrides) as never);
  if (!result.ok || result.value === null) {
    throw new Error(`failed to create plan: ${JSON.stringify(result.errors)}`);
  }
  return result.value;
}

/** 指示値の行を直接入れる（画面・API からは入れられない。取り込み（u8）の代わり。BR36.2）。 */
export function insertInstructionValue(
  db: Db,
  key: { shipDate: string; shipNo: number; branchNo: number },
  binNumber: number,
  value: string,
): void {
  db.prepare(
    'INSERT INTO instruction_values (ship_date, ship_no, branch_no, bin_number, instruction_value) VALUES (?, ?, ?, ?, ?)',
  ).run(key.shipDate, key.shipNo, key.branchNo, binNumber, value);
}

export function countRows(db: Db, table: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n: number }).n;
}

/** u4 の表を空にする。 */
export function resetPlanData(db: Db): void {
  db.exec('DELETE FROM instruction_values');
  db.exec('DELETE FROM plans');
}

export interface PlanHarness extends PlanSetup {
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
export async function createPlanHarness(
  options: SetupOptions & { level?: 'info' | 'warn' | 'error' | 'silent' } = {},
): Promise<PlanHarness> {
  const setup = setupPlan(options);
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
  });
  const cookies = {
    admin: `sid=${sessions.create('admin', 'administrator').sessionId}`,
    user: `sid=${sessions.create('user', 'general').sessionId}`,
  };
  return { ...setup, app, logLines, cookies };
}

export async function call(
  harness: PlanHarness,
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

const BULK_DATES = 300;

function bulkDate(index: number): string {
  const month = String(Math.floor(index / 28) + 1).padStart(2, '0');
  const day = String((index % 28) + 1).padStart(2, '0');
  return `2030-${month}-${day}`;
}

/**
 * 予定を、表への直接の SQL で、大量に入れる（時間・実行計画・分割のテスト用）。契約 K000〜を足す。
 * i 番目は、出荷日 = 300 日のうちのどれか・出荷No = 契約の通し番号 + 1・枝番 1（重ならない）。
 * 戻り値は、入れた予定のキーの並び。
 */
export function seedBulkPlans(
  db: Db,
  count: number,
): { shipDate: string; shipNo: number; branchNo: number }[] {
  const contractCount = Math.ceil(count / BULK_DATES);
  const addContract = db.prepare(
    "INSERT OR IGNORE INTO contracts (contract_code, contractor_name, site_name) VALUES (?, 'テスト施工', 'テスト現場')",
  );
  const addPlan = db.prepare(
    "INSERT INTO plans (ship_date, ship_no, branch_no, contract_code, mix_number, planned_quantity, start_time, remarks) VALUES (?, ?, 1, ?, 'M001', '10.00', '08:00', '')",
  );
  const keys: { shipDate: string; shipNo: number; branchNo: number }[] = [];
  db.transaction(() => {
    for (let c = 0; c < contractCount; c += 1) addContract.run(`K${String(c).padStart(3, '0')}`);
    for (let i = 0; i < count; i += 1) {
      const shipDate = bulkDate(i % BULK_DATES);
      const c = Math.floor(i / BULK_DATES);
      addPlan.run(shipDate, c + 1, `K${String(c).padStart(3, '0')}`);
      keys.push({ shipDate, shipNo: c + 1, branchNo: 1 });
    }
  })();
  return keys;
}
