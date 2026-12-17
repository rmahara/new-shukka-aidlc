import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../../src/server/app.ts';
import { createBatchModule, registerBatchGuards } from '../../../src/server/batch/index.ts';
import type { BatchModule, BatchModuleHooks } from '../../../src/server/batch/index.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { AuthService } from '../../../src/server/identity/authService.ts';
import { PasswordService } from '../../../src/server/identity/passwordService.ts';
import { SessionStore } from '../../../src/server/identity/sessionStore.ts';
import { UserStore } from '../../../src/server/identity/userStore.ts';
import { createLogger } from '../../../src/server/logger.ts';
import { createWebRoot } from '../../u1/support/harness.ts';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import { createSlipOrThrow, setupSlip } from '../../u5/support/harness.ts';
import type { SlipSetup, SlipSetupOptions } from '../../u5/support/harness.ts';

// テストの値は、架空のものだけ（NFR5.5）。実在の取引先名・単価・車両の番号は書かない。

export { countRows, openSecondConnection, tempDb } from '../../u5/support/harness.ts';
export type { Who } from '../../u5/support/harness.ts';

export interface BatchSetup extends SlipSetup {
  readonly batch: BatchModule;
}

export interface BatchSetupOptions extends SlipSetupOptions {
  readonly batchHooks?: BatchModuleHooks;
}

/** 本物の SQLite に、u3・u4・u5・u6 の部品一式を作り、u6 の見張りを本物の口に登録する。 */
export function setupBatch(options: BatchSetupOptions = {}): BatchSetup {
  const { batchHooks, ...slipOptions } = options;
  const base = setupSlip(slipOptions);
  const batch = createBatchModule(base.db, base.master, base.slip, batchHooks);
  registerBatchGuards(base.guard, base.slipPort, batch);
  return { ...base, batch };
}

export interface SlipTarget {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}

/** 予定 1 件と、伝票 1 件を作り、伝票のキーを返す（出荷日 2026-12-01・出荷No 1・枝番 1・伝票No 1）。 */
export function createSlipTarget(
  s: SlipSetup,
  overrides: Record<string, unknown> = {},
): SlipTarget {
  const plan = createPlanOrThrow(s.plan, overrides);
  const slip = createSlipOrThrow(s.slip, { ...plan });
  return {
    shipDate: slip.shipDate,
    shipNo: slip.shipNo,
    branchNo: slip.branchNo,
    slipNo: slip.slipNo,
  };
}

/** 明細の既定: ビン 1（セメント・小数桁 0）・ビン 3（細骨材・表面水率あり）。 */
export function defaultLines(): Record<string, unknown>[] {
  return [
    { binNumber: 1, settingValue: '100', measuredValue: '99' },
    { binNumber: 3, settingValue: '300', measuredValue: '298', surfaceWaterRate: '3.5' },
  ];
}

/** 登録の本文（架空の値）。伝票のキーの既定は、`createSlipTarget` が作る最初の伝票。 */
export function batchInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    shipDate: '2026-12-01',
    shipNo: 1,
    branchNo: 1,
    slipNo: 1,
    batchNo: 1,
    dailyBatchCount: 1,
    weighTime: '08:30',
    batchVolume: '2',
    lines: defaultLines(),
    ...overrides,
  };
}

/** 修正の本文（変えられる項目だけ）。 */
export function updateInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    dailyBatchCount: 1,
    weighTime: '08:30',
    batchVolume: '2',
    lines: defaultLines(),
    ...overrides,
  };
}

export interface CreatedBatchKey extends SlipTarget {
  readonly batchNo: number;
}

/** バッチを登録し、キーを返す（失敗なら例外）。 */
export function createBatchOrThrow(
  batch: BatchModule,
  overrides: Record<string, unknown> = {},
): CreatedBatchKey {
  const result = batch.batches.create(batchInput(overrides) as never);
  if (!result.ok || result.value === null) {
    throw new Error(`failed to create batch: ${JSON.stringify(result.errors)}`);
  }
  return result.value;
}

/** 失敗の結果の、最初の誤りの種類。 */
export function firstKind(result: { errors: readonly { kind: string }[] }): string | undefined {
  return result.errors[0]?.kind;
}

export interface BatchHarness extends BatchSetup {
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
export async function createBatchHarness(
  options: BatchSetupOptions & { level?: 'info' | 'warn' | 'error' | 'silent' } = {},
): Promise<BatchHarness> {
  const setup = setupBatch(options);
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
    batch: setup.batch,
  });
  const cookies = {
    admin: `sid=${sessions.create('admin', 'administrator').sessionId}`,
    user: `sid=${sessions.create('user', 'general').sessionId}`,
  };
  return { ...setup, app, logLines, cookies };
}

export async function call(
  harness: BatchHarness,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  who: 'admin' | 'user' | 'none' = 'user',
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

/** 宛先の URL（`/api/batches/2026-12-01/1/1/1/1`）。 */
export function targetUrl(key: CreatedBatchKey): string {
  return `/api/batches/${key.shipDate}/${key.shipNo}/${key.branchNo}/${key.slipNo}/${key.batchNo}`;
}

/** 予定と伝票を、表への直接の SQL で入れる（出荷No・枝番・伝票No を自由に決めたいテスト用）。 */
export function insertSlipDirect(
  db: Db,
  key: SlipTarget,
  dailySlipCount: number,
  vehicleNumber = 'テスト車1',
): void {
  const code = 'Z' + key.shipNo + '-' + key.branchNo;
  db.prepare(
    "INSERT OR IGNORE INTO contracts (contract_code, contractor_name, site_name) VALUES (?, 'テスト施工', 'テスト現場')",
  ).run(code);
  db.prepare(
    "INSERT OR IGNORE INTO plans (ship_date, ship_no, branch_no, contract_code, mix_number, planned_quantity, start_time, remarks) VALUES (?, ?, ?, ?, 'M001', '1.00', '08:00', '')",
  ).run(key.shipDate, key.shipNo, key.branchNo, code);
  db.prepare(
    "INSERT OR IGNORE INTO slips (ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time) VALUES (?, ?, ?, ?, ?, 'M001', ?, ?, '4.00', '08:30')",
  ).run(key.shipDate, key.shipNo, key.branchNo, key.slipNo, code, dailySlipCount, vehicleNumber);
}

/** バッチと明細を、表への直接の SQL で入れる（明細は [ビン番号, 設定値, 計量値, 表面水率]）。 */
export function insertBatchDirect(
  db: Db,
  key: CreatedBatchKey,
  dailyBatchCount: number,
  weighTime = '08:30',
  lines: readonly (readonly [number, string, string, string | null])[] = [[1, '100', '99', null]],
): void {
  db.prepare(
    'INSERT INTO batches (ship_date, ship_no, branch_no, slip_no, batch_no, daily_batch_count, weigh_time, batch_volume) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(
    key.shipDate,
    key.shipNo,
    key.branchNo,
    key.slipNo,
    key.batchNo,
    dailyBatchCount,
    weighTime,
    '2.00',
  );
  const add = db.prepare(
    'INSERT INTO batch_lines (ship_date, ship_no, branch_no, slip_no, batch_no, bin_number, setting_value, measured_value, surface_water_rate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const [bin, setting, measured, surface] of lines) {
    add.run(
      key.shipDate,
      key.shipNo,
      key.branchNo,
      key.slipNo,
      key.batchNo,
      bin,
      setting,
      measured,
      surface,
    );
  }
}

/** 表を直接数える（バッチ・明細が残っていないことの確認）。 */
export function rowCount(db: Db, table: 'batches' | 'batch_lines' | 'bins'): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n: number }).n;
}
