import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { generatedOpenApi } from '../../../src/server/http/openapi.ts';
import { SLIP_OPERATIONS } from '../../../src/server/slip/index.ts';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import {
  call,
  countRows,
  createSlipHarness,
  resetSlipData,
  slipInput,
} from '../support/harness.ts';
import type { SlipHarness } from '../support/harness.ts';
import { testSlipGuard } from '../support/testGuard.ts';

// Step 11: API（C8 の 5 操作）。一般の Session で登録・修正・削除が成功すること（NFR8.43・BR40.1）。
let h: SlipHarness;
beforeAll(async () => {
  h = await createSlipHarness();
});
beforeEach(() => {
  resetSlipData(h.db);
  createPlanOrThrow(h.plan);
});

const COUNTS = () => [countRows(h.db, 'slips'), countRows(h.db, 'plans')];
const TARGET = '/api/slips/2026-12-01/1/1/1';
const edit = { vehicleNumber: 'TEST-02', quantity: '5', departureTime: '09:00' };

describe('BR40.1 一般の利用者も使える（5 操作が、一般の Session で成功する）', () => {
  it('登録・一覧・修正・日の候補・削除', async () => {
    const created = await call(h, 'POST', '/api/slips', 'user', slipInput());
    expect(created.status).toBe(200);
    expect(created.body.value).toEqual({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      slipNo: 1,
      dailySlipCount: 1,
    });

    const list = await call(h, 'GET', '/api/slips?shipDate=2026-12-01', 'user');
    expect(list.status).toBe(200);
    expect(list.body.value.slips[0]).toMatchObject({
      contractCode: 'C0001',
      mixNumber: 'M001',
      quantity: '4.00',
      departureTime: '08:30',
      vehicleNumber: 'TEST-01',
      contractorName: 'テスト施工',
      siteName: 'テスト現場C0001',
      mixName: 'テスト配合 A',
    });

    const updated = await call(h, 'PUT', TARGET, 'user', edit);
    expect(updated.status).toBe(200);
    expect(updated.body.value).toMatchObject({ quantity: '5.00', departureTime: '09:00' });

    expect((await call(h, 'GET', '/api/slips/dates', 'user')).body.value).toEqual(['2026-12-01']);
    expect((await call(h, 'DELETE', TARGET, 'user')).status).toBe(200);
    expect(COUNTS()[0]).toBe(0);
  });

  it('管理者でも同じ（権限の種類は問わない）', async () => {
    expect((await call(h, 'POST', '/api/slips', 'admin', slipInput())).status).toBe(200);
    expect((await call(h, 'DELETE', TARGET, 'admin')).status).toBe(200);
  });

  it('GET /api/slips を日の指定なしで呼ぶと、伝票がある一番新しい日。なければ今日（空）', async () => {
    createPlanOrThrow(h.plan, { shipDate: '2026-12-03' });
    await call(h, 'POST', '/api/slips', 'user', slipInput());
    await call(h, 'POST', '/api/slips', 'user', slipInput({ shipDate: '2026-12-03' }));
    expect((await call(h, 'GET', '/api/slips', 'user')).body.value.shipDate).toBe('2026-12-03');
    h.db.exec('DELETE FROM slips');
    const empty = (await call(h, 'GET', '/api/slips', 'user')).body.value;
    expect(empty.slips).toEqual([]);
    expect(empty.shipDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('ログインなしは 401（データは変わらない）', () => {
  it.each([
    ['GET', '/api/slips'],
    ['GET', '/api/slips/dates'],
    ['POST', '/api/slips'],
    ['PUT', TARGET],
    ['DELETE', TARGET],
  ] as const)('%s %s', async (method, url) => {
    await call(h, 'POST', '/api/slips', 'user', slipInput());
    const before = COUNTS();
    const body = method === 'POST' ? slipInput() : method === 'PUT' ? edit : undefined;
    const result = await call(h, method, url, 'none', body);
    expect(result.status).toBe(401);
    expect(result.body.errors[0].kind).toBe('unauthenticated');
    expect(COUNTS()).toEqual(before);
  });
});

describe('失敗の状態（400・404・409）', () => {
  it('欄の誤りは 400。欄ごとにすべて返し、何も保存しない', async () => {
    const result = await call(
      h,
      'POST',
      '/api/slips',
      'user',
      slipInput({ vehicleNumber: '', quantity: '0', departureTime: '24:00' }),
    );
    expect(result.status).toBe(400);
    expect(result.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'vehicleNumber',
      'quantity',
      'departureTime',
    ]);
    expect(COUNTS()[0]).toBe(0);
  });

  it('存在しない予定への登録は 409（conflict）', async () => {
    const result = await call(h, 'POST', '/api/slips', 'user', slipInput({ shipNo: 5 }));
    expect(result.status).toBe(409);
    expect(result.body.errors[0].kind).toBe('conflict');
  });

  it('存在しない伝票の修正・削除は 404', async () => {
    expect((await call(h, 'PUT', TARGET, 'user', edit)).status).toBe(404);
    expect((await call(h, 'DELETE', TARGET, 'user')).status).toBe(404);
  });

  it('修正の本文の誤りは 400', async () => {
    await call(h, 'POST', '/api/slips', 'user', slipInput());
    const result = await call(h, 'PUT', TARGET, 'user', { ...edit, quantity: 'x' });
    expect(result.status).toBe(400);
    expect(result.body.errors[0].field).toBe('quantity');
  });

  it('バッチがあれば、削除は 409（in_use・件数つき）。修正はできる', async () => {
    await call(h, 'POST', '/api/slips', 'user', slipInput());
    let batches = 4;
    const handle = testSlipGuard(h.db, () => batches);
    h.slipPort.register(handle.guard);
    const result = await call(h, 'DELETE', TARGET, 'user');
    expect(result.status).toBe(409);
    expect(result.body.errors[0].kind).toBe('in_use');
    expect(result.body.errors[0].details).toEqual({ byUsedBy: [{ usedBy: '動荷重', count: 4 }] });
    expect(COUNTS()[0]).toBe(1);
    expect((await call(h, 'PUT', TARGET, 'user', edit)).status).toBe(200);
    batches = 0;
    expect((await call(h, 'DELETE', TARGET, 'user')).status).toBe(200);
  });

  it.each([
    '/api/slips/2026-13-01/1/1/1',
    '/api/slips/2026-12-01/0/1/1',
    '/api/slips/2026-12-01/1000/1/1',
    '/api/slips/2026-12-01/1/0/1',
    '/api/slips/2026-12-01/1/100/1',
    '/api/slips/2026-12-01/1/1/0',
    '/api/slips/2026-12-01/1/1/1000',
    '/api/slips/2026-12-01/abc/1/1',
    '/api/slips/20261201/1/1/1',
  ])('形の誤った宛先 %s は 400（修正・削除とも）', async (url) => {
    expect((await call(h, 'PUT', url, 'user', edit)).status).toBe(400);
    expect((await call(h, 'DELETE', url, 'user')).status).toBe(400);
  });

  it('GET の出荷日の形の誤りは 400', async () => {
    expect((await call(h, 'GET', '/api/slips?shipDate=abc', 'user')).status).toBe(400);
    expect((await call(h, 'GET', '/api/slips?shipDate=2026-02-30', 'user')).status).toBe(400);
  });
});

describe('本文の誤り・大きさ（NFR8.44・NFR8.46）', () => {
  it('JSON でない本文は 400 で、データは変わらない', async () => {
    const before = COUNTS();
    const response = await h.app.inject({
      method: 'POST',
      url: '/api/slips',
      headers: { cookie: h.cookies.user, 'content-type': 'application/json' },
      payload: '{壊れた',
    });
    expect(response.statusCode).toBe(400);
    expect(response.json().errors[0].kind).toBe('invalid_input');
    expect(COUNTS()).toEqual(before);
  });

  it('64KB を超える本文は 400 で、データは変わらない', async () => {
    const before = COUNTS();
    const result = await call(
      h,
      'POST',
      '/api/slips',
      'user',
      slipInput({ vehicleNumber: 'あ'.repeat(30000) }),
    );
    expect(result.status).toBe(400);
    expect(COUNTS()).toEqual(before);
  });

  it('型の違う本文は 400。契約・配合・知らない項目は捨てる（予定から写す）', async () => {
    expect((await call(h, 'POST', '/api/slips', 'user', { shipDate: 5 })).status).toBe(400);
    const ok = await call(
      h,
      'POST',
      '/api/slips',
      'user',
      slipInput({ extra: 'x', contractCode: 'C0002', mixNumber: 'M002', slipNo: 9 }),
    );
    expect(ok.body.value.slipNo).toBe(1);
    const row = await call(h, 'GET', '/api/slips?shipDate=2026-12-01', 'user');
    expect(row.body.value.slips[0]).toMatchObject({ contractCode: 'C0001', mixNumber: 'M001' });
  });

  it('修正で予定・番号を送っても、変わらない（BR42.1）', async () => {
    await call(h, 'POST', '/api/slips', 'user', slipInput());
    const result = await call(h, 'PUT', TARGET, 'user', {
      ...edit,
      shipDate: '2030-01-01',
      shipNo: 9,
      slipNo: 9,
      dailySlipCount: 9,
    });
    expect(result.body.value).toMatchObject({
      shipDate: '2026-12-01',
      shipNo: 1,
      slipNo: 1,
      dailySlipCount: 1,
      quantity: '5.00',
    });
  });
});

describe('想定外の失敗は内部の情報を出さない', () => {
  it('保存先の失敗は 500 の unexpected。SQL・車番の値・テーブル名が応答に出ない', async () => {
    h.db.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON slips BEGIN SELECT RAISE(ABORT, '秘密の車番'); END",
    );
    try {
      const result = await call(
        h,
        'POST',
        '/api/slips',
        'user',
        slipInput({ vehicleNumber: '秘密の車番' }),
      );
      expect(result.status).toBe(500);
      expect(result.body.errors[0].kind).toBe('unexpected');
      const text = JSON.stringify(result.body);
      for (const leak of ['秘密の車番', 'slips', 'SQLITE', 'INSERT', 'trigger']) {
        expect(text).not.toContain(leak);
      }
    } finally {
      h.db.exec('DROP TRIGGER fail_insert');
    }
  });
});

describe('操作の一覧（C8）と実装の突き合わせ（NFR8.20）・口を公開しない（NFR8.48）', () => {
  const C8_U5: Record<string, Record<string, string[]>> = {
    '/api/slips': { get: ['200', '400', '401'], post: ['200', '400', '401', '409'] },
    '/api/slips/dates': { get: ['200', '401'] },
    '/api/slips/{shipDate}/{shipNo}/{branchNo}/{slipNo}': {
      put: ['200', '400', '401', '404'],
      delete: ['200', '400', '401', '404', '409'],
    },
  };

  it('生成した OpenAPI の /api/slips 系が、C8 の u5 の 5 操作と食い違わない（タグ u5-shipping-record）', async () => {
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as {
      paths: Record<
        string,
        Record<string, { tags?: string[]; responses: Record<string, unknown> }>
      >;
    };
    const paths = Object.keys(spec.paths).filter((p) => p.startsWith('/api/slips'));
    expect(paths.sort()).toEqual(Object.keys(C8_U5).sort());
    let operations = 0;
    for (const [path, methods] of Object.entries(C8_U5)) {
      const generated = spec.paths[path] ?? {};
      expect(Object.keys(generated).sort()).toEqual(Object.keys(methods).sort());
      for (const [method, statuses] of Object.entries(methods)) {
        operations += 1;
        expect(Object.keys(generated[method]?.responses ?? {}).sort()).toEqual(statuses);
        expect(generated[method]?.tags).toEqual(['u5-shipping-record']);
      }
    }
    expect(operations).toBe(5);
    const declared = SLIP_OPERATIONS.map((o) => `${o.method} ${o.url}`).sort();
    const generatedOps = Object.entries(C8_U5)
      .flatMap(([p, m]) => Object.keys(m).map((x) => `${x.toUpperCase()} ${p}`))
      .sort();
    expect(declared).toEqual(generatedOps);
  });

  it('口・見張り・C5 は、OpenAPI に出ない。操作の定義に required-admin がない', async () => {
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as { paths: Record<string, unknown> };
    for (const path of Object.keys(spec.paths).filter((p) => p.startsWith('/api/slips'))) {
      expect(path).not.toMatch(/usage|guard|port|findSlips|listSlips/i);
    }
    const source = readFileSync('src/server/slip/routes.ts', 'utf8');
    expect(source).not.toContain('required-admin');
    expect(source.match(/auth: 'required'/g)).toHaveLength(5);
  });
});
