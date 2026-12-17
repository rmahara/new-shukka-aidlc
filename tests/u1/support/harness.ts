import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../../../src/server/app.ts';
import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { AuthService } from '../../../src/server/identity/authService.ts';
import { ensureInitialUsers } from '../../../src/server/identity/initialUsers.ts';
import { PasswordService } from '../../../src/server/identity/passwordService.ts';
import type { ScryptFn } from '../../../src/server/identity/passwordService.ts';
import { SessionStore } from '../../../src/server/identity/sessionStore.ts';
import { UserStore } from '../../../src/server/identity/userStore.ts';
import { createLogger } from '../../../src/server/logger.ts';
import { FakeClock } from './clock.ts';

/** テスト用の架空のパスワード（実在の値ではない）。 */
export const ADMIN_PASSWORD = 'admin-fixture-pass-1';
export const USER_PASSWORD = 'user-fixture-pass-2';
export const INDEX_HTML =
  '<!doctype html><html><head><title>test</title></head><body></body></html>';

export interface SharedAuthData {
  readonly db: Db;
  readonly users: UserStore;
  readonly passwords: PasswordService;
}

/** scrypt のハッシュは時間がかかるので、ファイルごとに 1 回だけ作って使い回す。 */
export async function createSharedAuthData(scryptFn?: ScryptFn): Promise<SharedAuthData> {
  const db = openDatabase(':memory:');
  ensureSchema(db);
  const users = new UserStore(db);
  const passwords = await PasswordService.create(scryptFn);
  await ensureInitialUsers(users, passwords, {
    adminPassword: ADMIN_PASSWORD,
    userPassword: USER_PASSWORD,
  });
  return { db, users, passwords };
}

export function createWebRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'shukka-web-'));
  mkdirSync(join(root, 'assets'));
  writeFileSync(join(root, 'index.html'), INDEX_HTML);
  writeFileSync(join(root, 'assets', 'app-abc123.js'), 'export {};');
  return root;
}

export interface Harness {
  readonly app: FastifyInstance;
  readonly auth: AuthService;
  readonly sessions: SessionStore;
  readonly clock: FakeClock;
  /** ログの出力（1 行 1 件）。 */
  readonly logLines: string[];
}

export const PORT = 3000;
export const ALLOWED = [`http://localhost:${PORT}`, `http://127.0.0.1:${PORT}`];

export async function createHarness(
  shared: SharedAuthData,
  webRoot: string,
  options: { level?: 'info' | 'warn' | 'error' | 'silent' } = {},
): Promise<Harness> {
  const clock = new FakeClock();
  const sessions = new SessionStore(clock);
  const logLines: string[] = [];
  const logger = createLogger(options.level ?? 'info', {
    write: (line: string) => {
      logLines.push(line);
    },
  });
  const auth = new AuthService({
    users: shared.users,
    sessions,
    passwords: shared.passwords,
    events: (level, event, fields) => logger[level]({ event, ...fields }, event),
  });
  const app = await buildApp({ logger, auth, sessions, allowedOrigins: ALLOWED, webRoot });
  return { app, auth, sessions, clock, logLines };
}

/** Set-Cookie から sid の値を取り出す。 */
export function sidFrom(setCookie: string | string[] | undefined): string {
  const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
  const match = /^sid=([^;]*)/.exec(raw ?? '');
  if (match?.[1] === undefined) throw new Error('sid cookie not found');
  return match[1];
}

export async function loginAs(harness: Harness, userName: 'admin' | 'user'): Promise<string> {
  const response = await harness.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { userName, password: userName === 'admin' ? ADMIN_PASSWORD : USER_PASSWORD },
  });
  return sidFrom(response.headers['set-cookie']);
}
