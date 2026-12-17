import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../../src/server/app.ts';
import { AuthService } from '../../../src/server/identity/authService.ts';
import { PasswordService } from '../../../src/server/identity/passwordService.ts';
import { SessionStore } from '../../../src/server/identity/sessionStore.ts';
import { UserStore } from '../../../src/server/identity/userStore.ts';
import { createLogger } from '../../../src/server/logger.ts';
import { createReportModule } from '../../../src/server/report/index.ts';
import type { ReportHooks, ReportModule } from '../../../src/server/report/index.ts';
import { createWebRoot } from '../../u1/support/harness.ts';
import { setupBatch } from '../../u6/support/harness.ts';
import type { BatchSetup, BatchSetupOptions } from '../../u6/support/harness.ts';

// テストの値は、架空のものだけ（NFR5.5）。実在の取引先名・単価・車両の番号は書かない。

export {
  batchInput,
  countRows,
  createBatchOrThrow,
  createSlipTarget,
  insertBatchDirect,
  insertSlipDirect,
  openSecondConnection,
  tempDb,
} from '../../u6/support/harness.ts';
export type { CreatedBatchKey, SlipTarget } from '../../u6/support/harness.ts';

export interface ReportSetup extends BatchSetup {
  readonly report: ReportModule;
}

export interface ReportSetupOptions extends BatchSetupOptions {
  readonly reportHooks?: ReportHooks;
}

/** 本物の SQLite に、u3〜u7 の部品一式を作る（u3〜u6 の口は本物）。 */
export function setupReport(options: ReportSetupOptions = {}): ReportSetup {
  const { reportHooks, ...batchOptions } = options;
  const base = setupBatch(batchOptions);
  const report = createReportModule(
    base.db,
    {
      master: base.master.reference,
      plan: base.plan.reference,
      slip: base.slip.reference,
      batch: base.batch.reference,
    },
    reportHooks,
  );
  return { ...base, report };
}

export interface ReportHarness extends ReportSetup {
  readonly app: FastifyInstance;
  readonly logLines: string[];
  readonly cookies: Readonly<Record<'admin' | 'user', string>>;
}

export interface ApiResult {
  readonly status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、応答の JSON を自由に読む
  readonly body: any;
}

/** アプリまで組み立てる。Session は、ログインを通さず、直接作る。 */
export async function createReportHarness(
  options: ReportSetupOptions & { level?: 'info' | 'warn' | 'error' | 'silent' } = {},
): Promise<ReportHarness> {
  const setup = setupReport(options);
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
    report: setup.report,
  });
  const cookies = {
    admin: `sid=${sessions.create('admin', 'administrator').sessionId}`,
    user: `sid=${sessions.create('user', 'general').sessionId}`,
  };
  return { ...setup, app, logLines, cookies };
}

export async function get(
  harness: ReportHarness,
  url: string,
  who: 'admin' | 'user' | 'none' = 'user',
): Promise<ApiResult> {
  const response = await harness.app.inject({
    method: 'GET',
    url,
    ...(who === 'none' ? {} : { headers: { cookie: harness.cookies[who] } }),
  });
  return { status: response.statusCode, body: response.json() };
}
