import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { generatedOpenApi } from '../../../src/server/http/openapi.ts';
import { registerRoute } from '../../../src/server/http/routeDef.ts';
import { failureResultSchema, resultOf } from '../../../src/server/http/schemas.ts';
import { ok } from '../../../src/shared/result.ts';
import { MINUTE } from '../support/clock.ts';
import {
  ADMIN_PASSWORD,
  INDEX_HTML,
  createHarness,
  createSharedAuthData,
  createWebRoot,
  loginAs,
  sidFrom,
} from '../support/harness.ts';
import type { Harness, SharedAuthData } from '../support/harness.ts';

let shared: SharedAuthData;
let webRoot: string;

beforeAll(async () => {
  shared = await createSharedAuthData();
  webRoot = createWebRoot();
});

afterAll(() => {
  shared.db.close();
  rmSync(webRoot, { recursive: true, force: true });
});

const make = (): Promise<Harness> => createHarness(shared, webRoot);

describe('POST /api/auth/login', () => {
  it('成功すると 200 と { userName, role } を返し、Cookie を渡す', async () => {
    const h = await make();
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'user', password: 'user-fixture-pass-2' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ok: true,
      value: { userName: 'user', role: 'general' },
      errors: [],
      warnings: [],
    });
  });

  it('Cookie は HttpOnly・SameSite=Strict・Path=/ で、Secure・期限は付けない', async () => {
    const h = await make();
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: ADMIN_PASSWORD },
    });
    const raw = String(res.headers['set-cookie']);
    expect(raw).toMatch(/HttpOnly/i);
    expect(raw).toMatch(/SameSite=Strict/i);
    expect(raw).toMatch(/Path=\//i);
    expect(raw).not.toMatch(/Secure/i);
    expect(raw).not.toMatch(/Expires|Max-Age/i);
    expect(
      Buffer.from(sidFrom(res.headers['set-cookie']), 'base64url').length,
    ).toBeGreaterThanOrEqual(16);
  });

  it('誤パスワード・存在しない利用者名・空・空白は、同じ本文と 400', async () => {
    const h = await make();
    const payloads = [
      { userName: 'admin', password: 'wrong-password' },
      { userName: 'nobody', password: ADMIN_PASSWORD },
      { userName: '', password: '' },
      { userName: '  ', password: '  ' },
    ];
    const responses = await Promise.all(
      payloads.map((payload) => h.app.inject({ method: 'POST', url: '/api/auth/login', payload })),
    );
    for (const res of responses) {
      expect(res.statusCode).toBe(400);
      expect(res.body).toBe(responses[0]?.body);
      expect(res.headers['set-cookie']).toBeUndefined();
    }
    expect(responses[0]?.json().errors[0]).toMatchObject({
      kind: 'invalid_input',
      message: '利用者名またはパスワードが違います',
    });
  });

  it('本文の形が壊れていても、同じ 400 の応答に合流する', async () => {
    const h = await make();
    const base = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: 'wrong-password' },
    });
    const broken = [
      h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: '{oops',
        headers: { 'content-type': 'application/json' },
      }),
      h.app.inject({ method: 'POST', url: '/api/auth/login', payload: { userName: 'admin' } }),
      h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { userName: 1, password: 2 },
      }),
      h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: 'plain',
        headers: { 'content-type': 'text/plain' },
      }),
    ];
    for (const res of await Promise.all(broken)) {
      expect(res.statusCode).toBe(400);
      expect(res.body).toBe(base.body);
    }
  });

  it('ログイン済みでも、新しい sessionId に置き換わり、古いものは無効になる', async () => {
    const h = await make();
    const first = await loginAs(h, 'admin');
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: ADMIN_PASSWORD },
      cookies: { sid: first },
    });
    const second = sidFrom(res.headers['set-cookie']);
    expect(second).not.toBe(first);
    const old = await h.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sid: first } });
    expect(old.statusCode).toBe(401);
  });

  it('本文が 1MB を超えると、413 ではなく 400 invalid_input', async () => {
    const h = await make();
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: 'x'.repeat(1024 * 1024 + 10) },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().errors[0].kind).toBe('invalid_input');
  });
});

describe('POST /api/auth/logout', () => {
  it('未ログインは 401', async () => {
    const h = await make();
    const res = await h.app.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(res.statusCode).toBe(401);
    expect(res.json().errors[0].kind).toBe('unauthenticated');
  });

  it('ログイン中の POST は 200 で、以後の操作は 401（reason なし）', async () => {
    const h = await make();
    const sid = await loginAs(h, 'user');
    const res = await h.app.inject({ method: 'POST', url: '/api/auth/logout', cookies: { sid } });
    expect(res.statusCode).toBe(200);
    expect(String(res.headers['set-cookie'])).toMatch(/sid=;/);
    const after = await h.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sid } });
    expect(after.statusCode).toBe(401);
    expect(after.json().errors[0].details).toEqual({});
  });

  it('GET では受け付けない（JSON の 404）', async () => {
    const h = await make();
    const sid = await loginAs(h, 'user');
    const res = await h.app.inject({ method: 'GET', url: '/api/auth/logout', cookies: { sid } });
    expect(res.statusCode).toBe(404);
    expect(res.json().errors[0].kind).toBe('not_found');
    expect(h.sessions.size).toBe(1);
  });
});

describe('GET /api/auth/me', () => {
  it('未ログインは 401。ログイン中は userName と role', async () => {
    const h = await make();
    expect((await h.app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode).toBe(401);
    const sid = await loginAs(h, 'admin');
    const res = await h.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sid } });
    expect(res.statusCode).toBe(200);
    expect(res.json().value).toEqual({ userName: 'admin', role: 'administrator' });
  });

  it('無操作 30 分で 401 と reason = expired（Session は取り除かれる）', async () => {
    const h = await make();
    const sid = await loginAs(h, 'user');
    h.clock.advance(30 * MINUTE);
    const res = await h.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sid } });
    expect(res.statusCode).toBe(401);
    expect(res.json().errors[0].details).toEqual({ reason: 'expired' });
    expect(h.sessions.size).toBe(0);
  });

  it('me は無操作の時間を更新しない。logout のような操作は更新する', async () => {
    const h = await make();
    const sid = await loginAs(h, 'user');
    h.clock.advance(20 * MINUTE);
    expect(
      (await h.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sid } })).statusCode,
    ).toBe(200);
    h.clock.advance(11 * MINUTE);
    const res = await h.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sid } });
    expect(res.statusCode).toBe(401);
  });
});

describe('操作の宣言（auth）と共通の流れ', () => {
  async function withProbeRoutes(): Promise<Harness> {
    const h = await make();
    const body = z.object({ name: z.string().min(1), count: z.number().int() });
    registerRoute(h.app, h.auth, {
      method: 'POST',
      url: '/api/test/admin-only',
      auth: 'required-admin',
      tag: 'test',
      summary: '管理者だけ',
      body,
      responses: { 200: resultOf(z.null()), 400: failureResultSchema },
      handler: async () => ok(null),
    });
    registerRoute(h.app, h.auth, {
      method: 'GET',
      url: '/api/test/boom',
      auth: 'required',
      tag: 'test',
      summary: '想定外の失敗',
      responses: { 200: resultOf(z.null()) },
      handler: async () => {
        throw new Error('internal detail: secret-token-123');
      },
    });
    return h;
  }

  it('管理者だけの操作は、未ログイン 401・一般 403・管理者 200', async () => {
    const h = await withProbeRoutes();
    const payload = { name: 'a', count: 1 };
    const none = await h.app.inject({ method: 'POST', url: '/api/test/admin-only', payload });
    expect(none.statusCode).toBe(401);
    const general = await h.app.inject({
      method: 'POST',
      url: '/api/test/admin-only',
      payload,
      cookies: { sid: await loginAs(h, 'user') },
    });
    expect(general.statusCode).toBe(403);
    expect(general.json().errors[0].kind).toBe('forbidden');
    const admin = await h.app.inject({
      method: 'POST',
      url: '/api/test/admin-only',
      payload,
      cookies: { sid: await loginAs(h, 'admin') },
    });
    expect(admin.statusCode).toBe(200);
  });

  it('入力の検査の失敗は、欄の名前つきの 400 invalid_input', async () => {
    const h = await withProbeRoutes();
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/test/admin-only',
      payload: { name: '', count: 'x' },
      cookies: { sid: await loginAs(h, 'admin') },
    });
    expect(res.statusCode).toBe(400);
    const fields = res.json().errors.map((e: { field: string }) => e.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'count']));
  });

  it('想定外の例外は 500 unexpected。詳細は応答に出ず、ログにだけ残る', async () => {
    const h = await withProbeRoutes();
    const res = await h.app.inject({
      method: 'GET',
      url: '/api/test/boom',
      cookies: { sid: await loginAs(h, 'user') },
    });
    expect(res.statusCode).toBe(500);
    const body = res.json();
    expect(body.errors[0].kind).toBe('unexpected');
    expect(res.body).not.toContain('secret-token-123');
    expect(typeof body.errors[0].details.requestId).toBe('string');
    expect(h.logLines.join('\n')).toContain('app.unexpected');
  });

  it('存在しない /api/ は JSON の 404（未ログインでも）', async () => {
    const h = await make();
    const res = await h.app.inject({ method: 'GET', url: '/api/nothing/here' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toMatchObject({ ok: false, errors: [{ kind: 'not_found' }] });
  });
});

describe('Origin の確認', () => {
  it('別の Origin の POST は 403 forbidden', async () => {
    const h = await make();
    const res = await h.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { userName: 'admin', password: ADMIN_PASSWORD },
      headers: { origin: 'http://evil.example' },
    });
    expect(res.statusCode).toBe(403);
    expect(res.json().errors[0].kind).toBe('forbidden');
    expect(h.sessions.size).toBe(0);
  });

  it('見出しなし・許可した Origin（localhost・127.0.0.1）は受ける。GET は確認しない', async () => {
    const h = await make();
    const payload = { userName: 'admin', password: ADMIN_PASSWORD };
    const origins = [undefined, 'http://localhost:3000', 'http://127.0.0.1:3000'];
    for (const origin of origins) {
      const res = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload,
        headers: origin === undefined ? {} : { origin },
      });
      expect(res.statusCode).toBe(200);
    }
    const get = await h.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { origin: 'http://evil.example' },
    });
    expect(get.statusCode).toBe(401);
  });
});

describe('安全の見出しと画面の配信', () => {
  it('API の応答に no-store・nosniff・DENY・CSP を付ける', async () => {
    const h = await make();
    const res = await h.app.inject({ method: 'GET', url: '/api/auth/me' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('DENY');
    expect(res.headers['content-security-policy']).toContain("default-src 'self'");
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['content-security-policy']).not.toMatch(/script-src[^;]*unsafe/);
  });

  it('/api/ 以外の GET は index.html を 200 で返し、no-cache と安全の見出しを付ける', async () => {
    const h = await make();
    for (const url of ['/', '/plans', '/masters/bins?x=1']) {
      const res = await h.app.inject({ method: 'GET', url });
      expect(res.statusCode).toBe(200);
      expect(res.body).toBe(INDEX_HTML);
      expect(res.headers['cache-control']).toBe('no-cache');
      expect(res.headers['x-frame-options']).toBe('DENY');
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    }
  });

  it('ハッシュ付きのファイルには長い期限を付ける', async () => {
    const h = await make();
    const res = await h.app.inject({ method: 'GET', url: '/assets/app-abc123.js' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('immutable');
  });

  it('画面のファイルがまだない（ビルド前）ときは、JSON の 404', async () => {
    const h = await createHarness(shared, `${webRoot}-missing`);
    const res = await h.app.inject({ method: 'GET', url: '/plans' });
    expect(res.statusCode).toBe(404);
    expect(res.json().errors[0].kind).toBe('not_found');
  });
});

describe('OpenAPI と C8 の突き合わせ（NFR8.20）', () => {
  // contract-summary.md の C8 のうち u1 の分（場所・メソッド・応答の状態）。
  const C8_U1 = [
    { path: '/api/auth/login', method: 'post', statuses: ['200', '400'] },
    { path: '/api/auth/logout', method: 'post', statuses: ['200'] },
    { path: '/api/auth/me', method: 'get', statuses: ['200', '401'] },
  ];

  it('生成した OpenAPI が、C8 の u1 の 3 操作と食い違わない', async () => {
    const h = await make();
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as {
      paths: Record<
        string,
        Record<string, { tags?: string[]; responses: Record<string, unknown> }>
      >;
    };
    const u1Paths = Object.keys(spec.paths).filter((p) => p.startsWith('/api/auth/'));
    expect(u1Paths.sort()).toEqual(C8_U1.map((o) => o.path).sort());
    for (const op of C8_U1) {
      const operations = spec.paths[op.path] ?? {};
      expect(Object.keys(operations)).toEqual([op.method]);
      const generated = operations[op.method];
      expect(Object.keys(generated?.responses ?? {}).sort()).toEqual(op.statuses);
      expect(generated?.tags).toEqual(['u1-foundation']);
    }
  });

  it('login・me を除く C8 の u1 の操作は、未ログインで 401', async () => {
    const h = await make();
    const res = await h.app.inject({ method: 'POST', url: '/api/auth/logout' });
    expect(res.statusCode).toBe(401);
  });
});
