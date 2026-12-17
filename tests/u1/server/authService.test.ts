import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { AuthService, LOGIN_FAILED_MESSAGE } from '../../../src/server/identity/authService.ts';
import type { EventSink } from '../../../src/server/identity/authService.ts';
import { ensureInitialUsers } from '../../../src/server/identity/initialUsers.ts';
import { PasswordService } from '../../../src/server/identity/passwordService.ts';
import { sanitizeReturnTo } from '../../../src/server/identity/returnTo.ts';
import { SessionStore } from '../../../src/server/identity/sessionStore.ts';
import { UserStore } from '../../../src/server/identity/userStore.ts';
import { FakeClock, MINUTE } from '../support/clock.ts';

const ADMIN_PW = 'admin-test-pw-1';
const USER_PW = 'user-test-pw-2';

let db: Db;
let passwords: PasswordService;
let users: UserStore;

beforeAll(async () => {
  db = openDatabase(':memory:');
  ensureSchema(db);
  users = new UserStore(db);
  passwords = await PasswordService.create();
  await ensureInitialUsers(users, passwords, { adminPassword: ADMIN_PW, userPassword: USER_PW });
});

afterAll(() => {
  db.close();
});

function build(): {
  auth: AuthService;
  sessions: SessionStore;
  clock: FakeClock;
  events: string[];
} {
  const clock = new FakeClock();
  const sessions = new SessionStore(clock);
  const events: string[] = [];
  const sink: EventSink = (_level, event) => events.push(event);
  return {
    auth: new AuthService({ users, sessions, passwords, events: sink }),
    sessions,
    clock,
    events,
  };
}

describe('AuthService.login', () => {
  it('正しい利用者名とパスワードで Session を作り、userName と role を返す', async () => {
    const { auth, sessions } = build();
    const out = await auth.login('admin', ADMIN_PW);
    expect(out.result.ok).toBe(true);
    expect(out.result.value).toEqual({ userName: 'admin', role: 'administrator' });
    expect(out.session?.userName).toBe('admin');
    expect(sessions.size).toBe(1);
  });

  it('誤パスワード・存在しない利用者名・空・空白は、同じ応答（invalid_input）', async () => {
    const { auth, sessions } = build();
    const cases: [string, string][] = [
      ['admin', 'wrong-pass'],
      ['nobody', ADMIN_PW],
      ['', ''],
      ['   ', '   '],
      ['admin', ''],
    ];
    const results = await Promise.all(cases.map(([u, p]) => auth.login(u, p)));
    for (const r of results) {
      expect(r.session).toBeUndefined();
      expect(r.result).toEqual(results[0]?.result);
      expect(r.result.errors[0]?.kind).toBe('invalid_input');
      expect(r.result.errors[0]?.message).toBe(LOGIN_FAILED_MESSAGE);
    }
    expect(sessions.size).toBe(0);
  });

  it('ログインのたびに新しい sessionId を作り、複数の同時ログインを許す（BR1.7）', async () => {
    const { auth, sessions } = build();
    const a = await auth.login('user', USER_PW);
    const b = await auth.login('user', USER_PW);
    expect(a.session?.sessionId).not.toBe(b.session?.sessionId);
    expect(sessions.size).toBe(2);
    expect(auth.authenticate(a.session?.sessionId, false).kind).toBe('ok');
  });

  it('記録のイベントに、パスワードや識別子を渡さない', async () => {
    const { auth, events } = build();
    await auth.login('admin', 'wrong-pass');
    await auth.login('admin', ADMIN_PW);
    expect(events).toEqual(['auth.login.failure', 'auth.login.success']);
  });
});

describe('AuthService.authenticate / me / logout', () => {
  it('me（touch なし）は lastActivityAt を更新しない。期限切れは reason = expired', async () => {
    const { auth, clock } = build();
    const { session } = await auth.login('user', USER_PW);
    const id = session?.sessionId;
    clock.advance(20 * MINUTE);
    expect(auth.authenticate(id, false).kind).toBe('ok');
    clock.advance(10 * MINUTE);
    const out = auth.authenticate(id, false);
    expect(out.kind).toBe('denied');
    if (out.kind === 'denied') {
      expect(out.result.errors[0]?.kind).toBe('unauthenticated');
      expect(out.result.errors[0]?.details).toEqual({ reason: 'expired' });
    }
  });

  it('未ログイン・未知の ID は unauthenticated（reason なし）', () => {
    const { auth } = build();
    for (const id of [undefined, 'unknown-id']) {
      const out = auth.authenticate(id, true);
      expect(out.kind).toBe('denied');
      if (out.kind === 'denied') expect(out.result.errors[0]?.details).toEqual({});
    }
  });

  it('touch ありの操作は期限を数え直す', async () => {
    const { auth, clock } = build();
    const { session } = await auth.login('user', USER_PW);
    clock.advance(25 * MINUTE);
    expect(auth.authenticate(session?.sessionId, true).kind).toBe('ok');
    clock.advance(25 * MINUTE);
    expect(auth.authenticate(session?.sessionId, true).kind).toBe('ok');
  });

  it('logout は Session を無効にし、以後の操作は未ログインと同じ', async () => {
    const { auth, events } = build();
    const { session } = await auth.login('admin', ADMIN_PW);
    if (session === undefined) throw new Error('session expected');
    expect(auth.me(session).value).toEqual({ userName: 'admin', role: 'administrator' });
    expect(auth.logout(session).ok).toBe(true);
    expect(auth.authenticate(session.sessionId, true).kind).toBe('denied');
    expect(events).toContain('auth.logout');
  });
});

describe('AuthService.requireAdmin', () => {
  it('Session なしは unauthenticated、一般は forbidden、管理者は成功', async () => {
    const { auth } = build();
    const admin = (await auth.login('admin', ADMIN_PW)).session;
    const general = (await auth.login('user', USER_PW)).session;
    expect(auth.requireAdmin(undefined).errors[0]?.kind).toBe('unauthenticated');
    expect(auth.requireAdmin(general).errors[0]?.kind).toBe('forbidden');
    expect(auth.requireAdmin(admin).ok).toBe(true);
  });
});

describe('sanitizeReturnTo', () => {
  it('アプリの中の場所だけ受け、外のアドレスなどは捨てる', () => {
    expect(sanitizeReturnTo('/')).toBe('/');
    expect(sanitizeReturnTo('/plans?shipDate=2026-12-09')).toBe('/plans?shipDate=2026-12-09');
    for (const bad of [
      '//evil.example',
      'https://evil.example',
      '/\\evil',
      '/a:b',
      'plans',
      '',
      '/a\nb',
      undefined,
      42,
    ]) {
      expect(sanitizeReturnTo(bad)).toBeUndefined();
    }
  });
});
