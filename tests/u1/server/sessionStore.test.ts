import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_SESSIONS,
  SESSION_IDLE_LIMIT_MS,
  SWEEP_INTERVAL_MS,
  SessionStore,
} from '../../../src/server/identity/sessionStore.ts';
import { FakeClock, MINUTE, SECOND } from '../support/clock.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('SessionStore', () => {
  it('sessionId は 128 ビット以上で、毎回違う', () => {
    const store = new SessionStore();
    const ids = new Set(
      Array.from({ length: 20 }, () => store.create('admin', 'administrator').sessionId),
    );
    expect(ids.size).toBe(20);
    for (const id of ids) expect(Buffer.from(id, 'base64url').length).toBeGreaterThanOrEqual(16);
  });

  it('29 分 59 秒は有効、30 分ちょうどは期限切れ（取り除かれる）', () => {
    const clock = new FakeClock();
    const store = new SessionStore(clock);
    const a = store.create('admin', 'administrator');
    clock.advance(30 * MINUTE - SECOND);
    expect(store.resolve(a.sessionId, false).kind).toBe('active');
    clock.advance(SECOND);
    expect(store.resolve(a.sessionId, false)).toEqual({ kind: 'expired', userName: 'admin' });
    expect(store.size).toBe(0);
    expect(store.resolve(a.sessionId, false).kind).toBe('none');
  });

  it('touch すると 30 分を数え直す。touch しない（me）と数え直さない', () => {
    const clock = new FakeClock();
    const store = new SessionStore(clock);
    const a = store.create('user', 'general');
    clock.advance(20 * MINUTE);
    store.resolve(a.sessionId, false);
    clock.advance(10 * MINUTE);
    expect(store.resolve(a.sessionId, false).kind).toBe('expired');

    const b = store.create('user', 'general');
    clock.advance(20 * MINUTE);
    store.resolve(b.sessionId, true);
    clock.advance(20 * MINUTE);
    expect(store.resolve(b.sessionId, false).kind).toBe('active');
  });

  it('掃除は期限切れだけを取り除き、件数を返す。同時の複数 Session は独立', () => {
    const clock = new FakeClock();
    const store = new SessionStore(clock);
    const old1 = store.create('admin', 'administrator');
    store.create('admin', 'administrator');
    clock.advance(SESSION_IDLE_LIMIT_MS);
    const fresh = store.create('admin', 'administrator');
    expect(store.sweep()).toBe(2);
    expect(store.size).toBe(1);
    expect(store.resolve(fresh.sessionId, false).kind).toBe('active');
    expect(store.resolve(old1.sessionId, false).kind).toBe('none');
  });

  it('上限 100 を超えたら、最も古い無操作のものから取り除く', () => {
    const clock = new FakeClock();
    const store = new SessionStore(clock);
    const first = store.create('user', 'general');
    const second = store.create('user', 'general');
    for (let i = 2; i < MAX_SESSIONS; i += 1) store.create('user', 'general');
    expect(store.size).toBe(MAX_SESSIONS);
    store.resolve(first.sessionId, true); // first は最近使った
    store.create('user', 'general');
    expect(store.size).toBe(MAX_SESSIONS);
    expect(store.resolve(second.sessionId, false).kind).toBe('none');
    expect(store.resolve(first.sessionId, false).kind).toBe('active');
  });

  it('取り除いた（ログアウトした）Session は、以後 none', () => {
    const store = new SessionStore();
    const a = store.create('admin', 'administrator');
    expect(store.remove(a.sessionId)).toBe(true);
    expect(store.remove(a.sessionId)).toBe(false);
    expect(store.resolve(a.sessionId, true).kind).toBe('none');
    expect(store.resolve(undefined, true).kind).toBe('none');
  });

  it('掃除のタイマーは 10 分ごとに動き、止められる', () => {
    vi.useFakeTimers();
    const clock = new FakeClock();
    const store = new SessionStore(clock);
    store.create('admin', 'administrator');
    store.startSweeper();
    store.startSweeper(); // 二重に始めない
    clock.advance(SESSION_IDLE_LIMIT_MS);
    vi.advanceTimersByTime(SWEEP_INTERVAL_MS);
    expect(store.size).toBe(0);
    store.stopSweeper();
    store.create('admin', 'administrator');
    clock.advance(SESSION_IDLE_LIMIT_MS);
    vi.advanceTimersByTime(SWEEP_INTERVAL_MS);
    expect(store.size).toBe(1);
  });
});
