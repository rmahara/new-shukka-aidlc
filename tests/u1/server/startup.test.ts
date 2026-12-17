import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ConfigError, loadConfig } from '../../../src/server/config.ts';
import { createLogger } from '../../../src/server/logger.ts';
import { startServer } from '../../../src/server/main.ts';
import type { RunningServer } from '../../../src/server/main.ts';
import { printStartupNotice } from '../../../src/server/startupNotice.ts';
import { createWebRoot } from '../support/harness.ts';

const ROOT = process.cwd();
const FIXTURE_ADMIN = 'fixture-admin-pw-77';
const FIXTURE_USER = 'fixture-user-pw-88';
const READY_TIMEOUT_MS = 5000;

const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  while (cleanups.length > 0) await cleanups.pop()?.();
});

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shukka-start-'));
  // Windows では、開いたままのファイルは消せない。少し待ってやり直す。
  cleanups.push(() =>
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }),
  );
  return dir;
}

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

interface ChildRun {
  readonly child: ChildProcess;
  stdout: string;
  stderr: string;
  readonly exited: Promise<number | null>;
}

function spawnServer(env: Record<string, string>): ChildRun {
  const child = spawn(process.execPath, ['src/server/main.ts'], {
    cwd: ROOT,
    env: { ...process.env, ADMIN_PASSWORD: '', USER_PASSWORD: '', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const run: ChildRun = {
    child,
    stdout: '',
    stderr: '',
    exited: new Promise((resolve) => child.once('exit', (code) => resolve(code))),
  };
  child.stdout?.on('data', (chunk: Buffer) => (run.stdout += chunk.toString()));
  child.stderr?.on('data', (chunk: Buffer) => (run.stderr += chunk.toString()));
  // 子プロセスが終わってから、一時のファイルを消す（後に登録した処理が先に動く）。
  cleanups.push(async () => {
    child.kill();
    await run.exited;
  });
  return run;
}

async function waitUntilServing(port: number, run: ChildRun): Promise<number> {
  const started = Date.now();
  while (Date.now() - started < 15000) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/api/auth/me`);
      if (res.status === 401) return Date.now() - started;
    } catch {
      // まだ待ち受けていない。
    }
    if (run.child.exitCode !== null) throw new Error(`exited early: ${run.stderr}`);
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('server did not start');
}

async function loginOverHttp(port: number, userName: string, password: string): Promise<Response> {
  return fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ userName, password }),
  });
}

describe('起動の別プロセスの検査（stdout と stderr を別々に取る）', () => {
  it('乱数のパスワードは stderr に 1 回だけ。stdout にはパスワードも sessionId も出ない', async () => {
    const dir = tempDir();
    const port = await freePort();
    const run = spawnServer({ PORT: String(port), DB_PATH: join(dir, 'a.db'), LOG_LEVEL: 'info' });
    const elapsed = await waitUntilServing(port, run);
    expect(elapsed).toBeLessThan(READY_TIMEOUT_MS);

    const adminPw = /^\s+admin: (\S+)$/m.exec(run.stderr)?.[1] ?? '';
    expect(adminPw.length).toBeGreaterThanOrEqual(16);
    expect(run.stderr.split(adminPw).length - 1).toBe(1);

    const wrong = await loginOverHttp(port, 'admin', 'definitely-wrong-pw');
    expect(wrong.status).toBe(400);
    const good = await loginOverHttp(port, 'admin', adminPw);
    expect(good.status).toBe(200);
    const sid = /sid=([^;]+)/.exec(good.headers.get('set-cookie') ?? '')?.[1] ?? '';
    expect(sid.length).toBeGreaterThan(10);

    await new Promise((r) => setTimeout(r, 100));
    expect(run.stdout).toContain('app.start');
    expect(run.stdout).toContain('auth.login.success');
    expect(run.stdout).toContain('auth.login.failure');
    expect(run.stdout).not.toContain(adminPw);
    expect(run.stdout).not.toContain('definitely-wrong-pw');
    expect(run.stdout).not.toContain(sid);
    expect(run.stderr).not.toContain(sid);
  }, 60000);

  it('環境変数でパスワードを渡したときは、通知を出さず、その値でログインできる', async () => {
    const dir = tempDir();
    const port = await freePort();
    const run = spawnServer({
      PORT: String(port),
      DB_PATH: join(dir, 'b.db'),
      ADMIN_PASSWORD: FIXTURE_ADMIN,
      USER_PASSWORD: FIXTURE_USER,
    });
    await waitUntilServing(port, run);
    expect(run.stderr).toBe('');
    expect((await loginOverHttp(port, 'user', FIXTURE_USER)).status).toBe(200);
    expect(run.stdout).not.toContain(FIXTURE_ADMIN);
    expect(run.stdout).not.toContain(FIXTURE_USER);
  }, 60000);

  it('設定が正しくないと、待ち受けずに止まり、stderr に名前だけを出す（値は出さない）', async () => {
    const dir = tempDir();
    const run = spawnServer({ PORT: 'not-a-port-9x', DB_PATH: join(dir, 'c.db') });
    const code = await run.exited;
    expect(code).toBe(1);
    expect(run.stderr).toContain('PORT');
    expect(run.stderr).not.toContain('not-a-port-9x');
    expect(run.stdout).toBe('');
  }, 30000);
});

describe('設定と起動・停止（同じプロセスの中）', () => {
  it('既定の待ち受けは自分の PC のアドレス。許可する Origin の既定は localhost と 127.0.0.1', () => {
    const config = loadConfig({});
    expect(config.host).toBe('127.0.0.1');
    expect(config.port).toBe(3000);
    expect(config.logLevel).toBe('info');
    expect(config.allowedOrigins).toEqual(
      expect.arrayContaining(['http://localhost:3000', 'http://127.0.0.1:3000']),
    );
    expect(loadConfig({ ALLOWED_ORIGINS: 'http://a.test, http://b.test' }).allowedOrigins).toEqual([
      'http://a.test',
      'http://b.test',
    ]);
  });

  it('誤った設定は、名前だけの ConfigError', () => {
    try {
      loadConfig({ LOG_LEVEL: 'verbose-secret', PORT: '70000' });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const e = error as ConfigError;
      expect([...e.names].sort()).toEqual(['LOG_LEVEL', 'PORT']);
      expect(e.message).not.toContain('verbose-secret');
    }
  });

  it('水準を warn にすると、info は出ず、warn は出る。silent では何も出ない', async () => {
    const dir = tempDir();
    const webRoot = createWebRoot();
    cleanups.push(() => rmSync(webRoot, { recursive: true, force: true }));
    const lines: string[] = [];
    const running = await startServer(
      {
        PORT: String(await freePort()),
        DB_PATH: join(dir, 'd.db'),
        LOG_LEVEL: 'warn',
        ADMIN_PASSWORD: FIXTURE_ADMIN,
        USER_PASSWORD: FIXTURE_USER,
      },
      { webRoot, logDestination: { write: (l: string) => void lines.push(l) } },
    );
    await running.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: 'wrong-wrong' },
    });
    await running.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: FIXTURE_ADMIN },
    });
    await running.stop();
    const text = lines.join('');
    expect(text).toContain('auth.login.failure');
    expect(text).not.toContain('auth.login.success');
    expect(text).not.toContain('app.start');

    const silent: string[] = [];
    createLogger('silent', { write: (l: string) => void silent.push(l) }).error('x');
    expect(silent).toEqual([]);
  }, 60000);

  it('停止で待ち受けを閉じ、再起動すると以前の Session は無効、パスワードは作り直される', async () => {
    const dir = tempDir();
    const webRoot = createWebRoot();
    cleanups.push(() => rmSync(webRoot, { recursive: true, force: true }));
    const dbPath = join(dir, 'e.db');
    const port = await freePort();
    const base = { PORT: String(port), DB_PATH: dbPath, LOG_LEVEL: 'silent' };
    const opts = { webRoot };

    const first: RunningServer = await startServer(
      { ...base, ADMIN_PASSWORD: FIXTURE_ADMIN, USER_PASSWORD: FIXTURE_USER },
      opts,
    );
    const login = await loginOverHttp(port, 'admin', FIXTURE_ADMIN);
    const sid = /sid=([^;]+)/.exec(login.headers.get('set-cookie') ?? '')?.[1] ?? '';
    await first.stop();
    await expect(fetch(`http://127.0.0.1:${port}/api/auth/me`)).rejects.toThrow();

    const second = await startServer(
      { ...base, ADMIN_PASSWORD: 'second-start-pw-1', USER_PASSWORD: FIXTURE_USER },
      opts,
    );
    cleanups.push(() => second.stop());
    const stale = await fetch(`http://127.0.0.1:${port}/api/auth/me`, {
      headers: { cookie: `sid=${sid}` },
    });
    expect(stale.status).toBe(401);
    expect((await loginOverHttp(port, 'admin', FIXTURE_ADMIN)).status).toBe(400);
    expect((await loginOverHttp(port, 'admin', 'second-start-pw-1')).status).toBe(200);
  }, 60000);

  it('データベースを開けないと、待ち受けず、通知も出さずに失敗する', async () => {
    const dir = tempDir();
    const notices: string[] = [];
    await expect(
      startServer(
        { PORT: String(await freePort()), DB_PATH: dir, LOG_LEVEL: 'silent' },
        { stderr: { write: (t: string) => void notices.push(t) } },
      ),
    ).rejects.toThrow();
    expect(notices).toEqual([]);
  });
});

describe('ログの伏せ字と起動の通知', () => {
  it('秘密の項目は [REDACTED] になる', () => {
    const lines: string[] = [];
    const logger = createLogger('info', { write: (l: string) => void lines.push(l) });
    logger.info(
      {
        password: 'pw-leak-1',
        sessionId: 'sid-leak-2',
        user: { passwordHash: 'hash-leak-3' },
        req: { headers: { cookie: 'sid=cookie-leak-4', authorization: 'Bearer auth-leak-5' } },
        body: { password: 'body-leak-6' },
      },
      'test',
    );
    const text = lines.join('');
    for (const leak of [
      'pw-leak-1',
      'sid-leak-2',
      'hash-leak-3',
      'cookie-leak-4',
      'auth-leak-5',
      'body-leak-6',
    ]) {
      expect(text).not.toContain(leak);
    }
    expect(text).toContain('[REDACTED]');
  });

  it('通知は、乱数のパスワードがあるときだけ、1 回出す', () => {
    const out: string[] = [];
    const sink = { write: (t: string) => void out.push(t) };
    printStartupNotice([], sink);
    expect(out).toEqual([]);
    printStartupNotice([{ userName: 'user', password: 'abcdefghijklmnop' }], sink);
    expect(out).toHaveLength(1);
    expect(out[0]).toContain('user: abcdefghijklmnop');
  });
});
