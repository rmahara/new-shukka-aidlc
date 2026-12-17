import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createHarness, createSharedAuthData, createWebRoot, loginAs } from '../support/harness.ts';
import type { SharedAuthData } from '../support/harness.ts';
import { countingScrypt } from '../support/scryptCounter.ts';

const counter = countingScrypt();
let shared: SharedAuthData;
let webRoot: string;

beforeAll(async () => {
  shared = await createSharedAuthData(counter.fn);
  webRoot = createWebRoot();
});

afterAll(() => {
  shared.db.close();
  rmSync(webRoot, { recursive: true, force: true });
});

describe('入口の既定の拒否（宣言のない /api/ の操作）', () => {
  it('auth を宣言していない /api/ の操作は、未ログインで 401、ログイン中は通る', async () => {
    const h = await createHarness(shared, webRoot);
    h.app.get('/api/test/undeclared', async () => ({ ok: true }));
    const denied = await h.app.inject({ method: 'GET', url: '/api/test/undeclared' });
    expect(denied.statusCode).toBe(401);
    expect(denied.json().errors[0].kind).toBe('unauthenticated');
    const sid = await loginAs(h, 'user');
    const allowed = await h.app.inject({
      method: 'GET',
      url: '/api/test/undeclared',
      cookies: { sid },
    });
    expect(allowed.statusCode).toBe(200);
  });

  it('存在しない /api/ は 404 のまま、画面のファイルは Session なしで取れる', async () => {
    const h = await createHarness(shared, webRoot);
    expect((await h.app.inject({ method: 'GET', url: '/api/none' })).statusCode).toBe(404);
    expect((await h.app.inject({ method: 'GET', url: '/' })).statusCode).toBe(200);
  });
});

describe('login の本文が壊れているときも、ダミーの scrypt を 1 回行う（NFR8.3）', () => {
  it.each([
    ['JSON でない', '{oops', 'application/json'],
    ['項目がない', JSON.stringify({ userName: 'admin' }), 'application/json'],
    ['文字列でない', JSON.stringify({ userName: 1, password: 2 }), 'application/json'],
    ['形式が違う', 'plain', 'text/plain'],
  ])('%s', async (_name, payload, contentType) => {
    const h = await createHarness(shared, webRoot);
    const before = counter.calls();
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload,
      headers: { 'content-type': contentType },
    });
    expect(res.statusCode).toBe(400);
    expect(counter.calls() - before).toBe(1);
  });

  it('通常の失敗（誤パスワード）も 1 回で、同じ本文', async () => {
    const h = await createHarness(shared, webRoot);
    const broken = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: '{oops',
      headers: { 'content-type': 'application/json' },
    });
    const before = counter.calls();
    const wrong = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: 'wrong-wrong' },
    });
    expect(counter.calls() - before).toBe(1);
    expect(wrong.body).toBe(broken.body);
  });
});
