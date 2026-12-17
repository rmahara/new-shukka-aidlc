import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { generatedOpenApi } from '../../../src/server/http/openapi.ts';
import { PLAN_OPERATIONS } from '../../../src/server/plan/index.ts';
import {
  call,
  countRows,
  createPlanHarness,
  insertInstructionValue,
  planInput,
  resetPlanData,
} from '../support/harness.ts';
import type { PlanHarness } from '../support/harness.ts';
import { testPlanGuard } from '../support/testGuard.ts';

// Step 11: API（C8 の 5 操作）。一般の Session で登録・修正・削除が成功すること（NFR8.35・BR30.1）。
let h: PlanHarness;
beforeAll(async () => {
  h = await createPlanHarness();
});
beforeEach(() => {
  resetPlanData(h.db);
});

const COUNTS = () => [countRows(h.db, 'plans'), countRows(h.db, 'instruction_values')];
const TARGET = '/api/plans/2026-12-01/1/1';

describe('BR30.1 一般の利用者も使える（5 操作が、一般の Session で成功する）', () => {
  it('登録・一覧・修正・日の候補・削除', async () => {
    const created = await call(h, 'POST', '/api/plans', 'user', planInput());
    expect(created.status).toBe(200);
    expect(created.body.value).toEqual({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1 });

    const list = await call(h, 'GET', '/api/plans?shipDate=2026-12-01', 'user');
    expect(list.status).toBe(200);
    expect(list.body.value.shipDate).toBe('2026-12-01');
    expect(list.body.value.plans[0]).toMatchObject({
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '12.50',
      startTime: '08:30',
      contractorName: 'テスト施工',
      siteName: 'テスト現場C0001',
      mixName: 'テスト配合 A',
    });

    const updated = await call(h, 'PUT', TARGET, 'user', {
      plannedQuantity: '20',
      startTime: '09:00',
      remarks: '',
    });
    expect(updated.status).toBe(200);
    expect(updated.body.value).toMatchObject({ plannedQuantity: '20.00', startTime: '09:00' });

    const dates = await call(h, 'GET', '/api/plans/dates', 'user');
    expect(dates.body.value).toEqual(['2026-12-01']);

    const removed = await call(h, 'DELETE', TARGET, 'user');
    expect(removed.status).toBe(200);
    expect(COUNTS()).toEqual([0, 0]);
  });

  it('管理者でも同じ（権限の種類は問わない）', async () => {
    expect((await call(h, 'POST', '/api/plans', 'admin', planInput())).status).toBe(200);
    expect((await call(h, 'DELETE', TARGET, 'admin')).status).toBe(200);
  });

  it('GET /api/plans を日の指定なしで呼ぶと、今日がなければ一番新しい日', async () => {
    await call(h, 'POST', '/api/plans', 'user', planInput({ shipDate: '2026-12-01' }));
    await call(h, 'POST', '/api/plans', 'user', planInput({ shipDate: '2026-12-03' }));
    const list = await call(h, 'GET', '/api/plans', 'user');
    expect(list.body.value.shipDate).toBe('2026-12-03');
    resetPlanData(h.db);
    expect((await call(h, 'GET', '/api/plans', 'user')).body.value).toEqual({
      shipDate: null,
      plans: [],
    });
  });
});

describe('ログインなしは 401（データは変わらない）', () => {
  it.each([
    ['GET', '/api/plans'],
    ['GET', '/api/plans/dates'],
    ['POST', '/api/plans'],
    ['PUT', TARGET],
    ['DELETE', TARGET],
  ] as const)('%s %s', async (method, url) => {
    await call(h, 'POST', '/api/plans', 'user', planInput());
    const before = COUNTS();
    const body = method === 'GET' || method === 'DELETE' ? undefined : planInput();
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
      '/api/plans',
      'user',
      planInput({ shipDate: '2026-02-30', plannedQuantity: '0', startTime: '24:00' }),
    );
    expect(result.status).toBe(400);
    expect(result.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'shipDate',
      'plannedQuantity',
      'startTime',
    ]);
    expect(COUNTS()).toEqual([0, 0]);
  });

  it('登録済みでない契約は 400（contractCode）', async () => {
    const result = await call(h, 'POST', '/api/plans', 'user', planInput({ contractCode: 'NONE' }));
    expect(result.status).toBe(400);
    expect(result.body.errors[0].field).toBe('contractCode');
  });

  it('重複は 409。details に既存の番号', async () => {
    await call(h, 'POST', '/api/plans', 'user', planInput());
    const result = await call(h, 'POST', '/api/plans', 'user', planInput());
    expect(result.status).toBe(409);
    expect(result.body.errors[0].kind).toBe('duplicate');
    expect(result.body.errors[0].details.existing).toBe('001-01');
  });

  it('出荷No の上限は 409（conflict）', async () => {
    h.db
      .prepare(
        "INSERT INTO plans VALUES ('2026-12-01', 999, 1, 'C0002', 'M001', '1.00', '08:00', '')",
      )
      .run();
    const result = await call(h, 'POST', '/api/plans', 'user', planInput());
    expect(result.status).toBe(409);
    expect(result.body.errors[0].kind).toBe('conflict');
  });

  it('存在しない予定の修正・削除は 404', async () => {
    const put = await call(h, 'PUT', TARGET, 'user', { plannedQuantity: '1', startTime: '08:00' });
    expect(put.status).toBe(404);
    expect((await call(h, 'DELETE', TARGET, 'user')).status).toBe(404);
  });

  it('修正の本文の誤りは 400', async () => {
    await call(h, 'POST', '/api/plans', 'user', planInput());
    const result = await call(h, 'PUT', TARGET, 'user', {
      plannedQuantity: 'x',
      startTime: '08:00',
    });
    expect(result.status).toBe(400);
    expect(result.body.errors[0].field).toBe('plannedQuantity');
  });

  it('伝票があれば、削除は 409（in_use・件数つき）。予定も指示値も残る', async () => {
    await call(h, 'POST', '/api/plans', 'user', planInput());
    insertInstructionValue(h.db, { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 }, 3, '337');
    let records = 4;
    const handle = testPlanGuard(h.db, () => records);
    h.port.register(handle.guard);
    const result = await call(h, 'DELETE', TARGET, 'user');
    expect(result.status).toBe(409);
    expect(result.body.errors[0].kind).toBe('in_use');
    expect(result.body.errors[0].details).toEqual({ byUsedBy: [{ usedBy: '出荷実績', count: 4 }] });
    expect(COUNTS()).toEqual([1, 1]);
    // 実績があっても、修正はできる（BR33.2）。
    expect(
      (await call(h, 'PUT', TARGET, 'user', { plannedQuantity: '9', startTime: '10:00' })).status,
    ).toBe(200);
    records = 0;
    expect((await call(h, 'DELETE', TARGET, 'user')).status).toBe(200);
  });

  it.each([
    '/api/plans/2026-13-01/1/1',
    '/api/plans/2026-12-01/0/1',
    '/api/plans/2026-12-01/1000/1',
    '/api/plans/2026-12-01/1/0',
    '/api/plans/2026-12-01/1/100',
    '/api/plans/2026-12-01/abc/1',
    '/api/plans/2026-12-01/1/-1',
    '/api/plans/20261201/1/1',
  ])('形の誤った宛先 %s は 400（修正・削除とも）', async (url) => {
    const put = await call(h, 'PUT', url, 'user', { plannedQuantity: '1', startTime: '08:00' });
    expect(put.status).toBe(400);
    expect((await call(h, 'DELETE', url, 'user')).status).toBe(400);
  });

  it('GET の出荷日の形の誤りは 400', async () => {
    expect((await call(h, 'GET', '/api/plans?shipDate=abc', 'user')).status).toBe(400);
    expect((await call(h, 'GET', '/api/plans?shipDate=2026-02-30', 'user')).status).toBe(400);
  });
});

describe('本文の誤り・大きさ（NFR8.36・NFR8.38）', () => {
  it('JSON でない本文は 400 で、データは変わらない', async () => {
    const before = COUNTS();
    const response = await h.app.inject({
      method: 'POST',
      url: '/api/plans',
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
      '/api/plans',
      'user',
      planInput({ remarks: 'あ'.repeat(30000) }),
    );
    expect(result.status).toBe(400);
    expect(COUNTS()).toEqual(before);
  });

  it('型の違う本文は 400。知らない項目は捨てる', async () => {
    expect((await call(h, 'POST', '/api/plans', 'user', { shipDate: 5 })).status).toBe(400);
    const ok = await call(
      h,
      'POST',
      '/api/plans',
      'user',
      planInput({ extra: 'x', shipNo: 9, branchNo: 9 }),
    );
    expect(ok.body.value).toEqual({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1 });
  });

  it('修正で出荷日・契約・配合を送っても、変わらない（BR33.1）', async () => {
    await call(h, 'POST', '/api/plans', 'user', planInput());
    const result = await call(h, 'PUT', TARGET, 'user', {
      shipDate: '2030-01-01',
      contractCode: 'C0002',
      mixNumber: 'M002',
      plannedQuantity: '3',
      startTime: '07:00',
    });
    expect(result.body.value).toMatchObject({
      shipDate: '2026-12-01',
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '3.00',
    });
  });
});

describe('想定外の失敗は内部の情報を出さない（NFR8.38）', () => {
  it('保存先の失敗は 500 の unexpected。SQL・備考の値・テーブル名が応答に出ない', async () => {
    h.db.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON plans BEGIN SELECT RAISE(ABORT, '秘密の備考'); END",
    );
    try {
      const result = await call(
        h,
        'POST',
        '/api/plans',
        'user',
        planInput({ remarks: '秘密の備考' }),
      );
      expect(result.status).toBe(500);
      expect(result.body.errors[0].kind).toBe('unexpected');
      const text = JSON.stringify(result.body);
      for (const leak of ['秘密の備考', 'plans', 'SQLITE', 'INSERT', 'trigger'])
        expect(text).not.toContain(leak);
    } finally {
      h.db.exec('DROP TRIGGER fail_insert');
    }
  });
});

describe('操作の一覧（C8）と実装の突き合わせ（NFR8.20）・口を公開しない（NFR8.40）', () => {
  const C8_U4: Record<string, Record<string, string[]>> = {
    '/api/plans': { get: ['200', '400', '401'], post: ['200', '400', '401', '409'] },
    '/api/plans/dates': { get: ['200', '401'] },
    '/api/plans/{shipDate}/{shipNo}/{branchNo}': {
      put: ['200', '400', '401', '404'],
      delete: ['200', '400', '401', '404', '409'],
    },
  };

  it('生成した OpenAPI の /api/plans 系が、C8 の u4 の 5 操作と食い違わない（タグ u4-shipping-plan）', async () => {
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as {
      paths: Record<
        string,
        Record<string, { tags?: string[]; responses: Record<string, unknown> }>
      >;
    };
    const paths = Object.keys(spec.paths).filter((p) => p.startsWith('/api/plans'));
    expect(paths.sort()).toEqual(Object.keys(C8_U4).sort());
    let operations = 0;
    for (const [path, methods] of Object.entries(C8_U4)) {
      const generated = spec.paths[path] ?? {};
      expect(Object.keys(generated).sort()).toEqual(Object.keys(methods).sort());
      for (const [method, statuses] of Object.entries(methods)) {
        operations += 1;
        expect(Object.keys(generated[method]?.responses ?? {}).sort()).toEqual(statuses);
        expect(generated[method]?.tags).toEqual(['u4-shipping-plan']);
      }
    }
    expect(operations).toBe(5);
    const declared = PLAN_OPERATIONS.map((o) => `${o.method} ${o.url}`).sort();
    const generatedOps = Object.entries(C8_U4)
      .flatMap(([p, m]) => Object.keys(m).map((x) => `${x.toUpperCase()} ${p}`))
      .sort();
    expect(declared).toEqual(generatedOps);
  });

  it('口・見張りは、OpenAPI に出ない。操作の定義に required-admin がない', async () => {
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as { paths: Record<string, unknown> };
    for (const path of Object.keys(spec.paths).filter((p) => p.startsWith('/api/plans'))) {
      expect(path).not.toMatch(/usage|guard|port|instruction/i);
    }
    const source = readFileSync('src/server/plan/routes.ts', 'utf8');
    expect(source).not.toContain('required-admin');
    expect(source.match(/auth: 'required'/g)).toHaveLength(5);
  });
});
