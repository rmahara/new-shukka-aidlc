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
import { createWebRoot } from '../../u1/support/harness.ts';

export type Who = 'admin' | 'user' | 'none';

export interface MasterHarness {
  readonly app: FastifyInstance;
  readonly db: Db;
  readonly master: MasterModule;
  readonly guard: DeletionGuardPort;
  /** ログの出力（1 行 1 件）。 */
  readonly logLines: string[];
  readonly cookies: Readonly<Record<'admin' | 'user', string>>;
}

export interface ApiResult {
  readonly status: number;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、応答の JSON を自由に読む
  readonly body: any;
}

const MASTER_TABLES = [
  'mix_bin_lines',
  'mixes',
  'contracts',
  'bins',
  'company_settings',
  'report_criteria',
] as const;

/** u3 の表を空にする（各テストの前）。 */
export function resetMasterData(db: Db): void {
  for (const table of MASTER_TABLES) db.exec('DELETE FROM ' + table);
}

/**
 * インメモリのデータベースに u3 の表を作り、管理者・一般の Session つきでアプリを組み立てる。
 * Session は、ログインを通さず、直接作る（scrypt の時間を使わない）。
 */
export async function createMasterHarness(
  options: { level?: 'info' | 'warn' | 'error' | 'silent' } = {},
): Promise<MasterHarness> {
  const db = openDatabase(':memory:');
  ensureSchema(db);
  const sessions = new SessionStore();
  const logLines: string[] = [];
  const logger = createLogger(options.level ?? 'info', {
    write: (line: string) => {
      logLines.push(line);
    },
  });
  const auth = new AuthService({
    users: new UserStore(db),
    sessions,
    passwords: await PasswordService.create(),
  });
  const guard = createDeletionGuardPort(db);
  const master = createMasterModule(db, guard);
  const app = await buildApp({
    logger,
    auth,
    sessions,
    allowedOrigins: ['http://localhost:3000'],
    webRoot: createWebRoot(),
    master,
  });
  const cookies = {
    admin: `sid=${sessions.create('admin', 'administrator').sessionId}`,
    user: `sid=${sessions.create('user', 'general').sessionId}`,
  };
  return { app, db, master, guard, logLines, cookies };
}

export async function call(
  harness: MasterHarness,
  method: 'GET' | 'POST' | 'PUT' | 'DELETE',
  url: string,
  who: Who = 'admin',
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
