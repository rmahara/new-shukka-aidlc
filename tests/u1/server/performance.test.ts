import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  ADMIN_PASSWORD,
  createHarness,
  createSharedAuthData,
  createWebRoot,
  loginAs,
} from '../support/harness.ts';
import type { SharedAuthData } from '../support/harness.ts';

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

describe('時間の目標（NFR3.3・NFR3.4）', () => {
  it('ログインは、5 回測った最大値が 1 秒以内（scrypt N=2^15 のまま）', async () => {
    const h = await createHarness(shared, webRoot, { level: 'silent' });
    const times: number[] = [];
    for (let i = 0; i < 5; i += 1) {
      const start = performance.now();
      const res = await h.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { userName: 'admin', password: ADMIN_PASSWORD },
      });
      times.push(performance.now() - start);
      expect(res.statusCode).toBe(200);
    }
    expect(Math.max(...times)).toBeLessThanOrEqual(1000);
  });

  it('入口の確認は、1000 回呼んだ平均が 10 ミリ秒以内', async () => {
    const h = await createHarness(shared, webRoot, { level: 'silent' });
    const sid = await loginAs(h, 'admin');
    const runs = 1000;
    const start = performance.now();
    for (let i = 0; i < runs; i += 1) {
      const res = await h.app.inject({ method: 'GET', url: '/api/auth/me', cookies: { sid } });
      if (res.statusCode !== 200) throw new Error('unexpected status');
    }
    expect((performance.now() - start) / runs).toBeLessThanOrEqual(10);
  });
});
