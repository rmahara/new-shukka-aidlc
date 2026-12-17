import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BATCH_OPERATIONS } from '../../../src/server/batch/index.ts';
import { generatedOpenApi } from '../../../src/server/http/openapi.ts';
import {
  batchInput,
  call,
  createBatchHarness,
  createSlipTarget,
  rowCount,
  targetUrl,
  updateInput,
} from '../support/harness.ts';
import type { BatchHarness } from '../support/harness.ts';

// Step 11: API（C8 の 5 操作）。一般の Session で成功すること（NFR8.43）。
let h: BatchHarness;
beforeAll(async () => {
  h = await createBatchHarness();
});
beforeEach(() => {
  h.db.exec('DELETE FROM batches; DELETE FROM slips; DELETE FROM plans;');
  createSlipTarget(h);
});

const KEY = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1, batchNo: 1 };
const TARGET = targetUrl(KEY);
const counts = () => [rowCount(h.db, 'batches'), rowCount(h.db, 'batch_lines')];

describe('5 操作が、一般の Session で成功する', () => {
  it('登録・一覧・1 件・修正・削除', async () => {
    const created = await call(h, 'POST', '/api/batches', 'user', batchInput());
    expect(created.status).toBe(200);
    expect(created.body.value).toEqual(KEY);

    const list = await call(h, 'GET', '/api/batches?shipDate=2026-12-01', 'user');
    expect(list.status).toBe(200);
    expect(list.body.value.batches[0]).toMatchObject({ batchNo: 1, vehicleNumber: 'TEST-01' });
    expect(list.body.value.nextDailyBatchCount).toBe(2);

    const one = await call(h, 'GET', TARGET, 'user');
    expect(one.body.value.lines).toHaveLength(2);
    expect(one.body.value.lines[1].surfaceWaterRate).toBe('3.5');

    const updated = await call(h, 'PUT', TARGET, 'user', updateInput({ batchVolume: '3' }));
    expect(updated.status).toBe(200);
    expect(updated.body.value.batchVolume).toBe('3.00');

    expect((await call(h, 'DELETE', TARGET, 'user')).status).toBe(200);
    expect(counts()).toEqual([0, 0]);
  });

  it('管理者でも同じ', async () => {
    expect((await call(h, 'POST', '/api/batches', 'admin', batchInput())).status).toBe(200);
    expect((await call(h, 'DELETE', TARGET, 'admin')).status).toBe(200);
  });

  it('一覧は、日の指定なしなら、伝票がある一番新しい日。なければ今日（空）', async () => {
    expect((await call(h, 'GET', '/api/batches', 'user')).body.value.shipDate).toBe('2026-12-01');
    h.db.exec('DELETE FROM slips; DELETE FROM plans;');
    const empty = (await call(h, 'GET', '/api/batches', 'user')).body.value;
    expect(empty.batches).toEqual([]);
    expect(empty.shipDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('ログインなしは 401（データは変わらない）', () => {
  it.each([
    ['GET', '/api/batches'],
    ['POST', '/api/batches'],
    ['GET', TARGET],
    ['PUT', TARGET],
    ['DELETE', TARGET],
  ] as const)('%s %s', async (method, url) => {
    await call(h, 'POST', '/api/batches', 'user', batchInput());
    const before = counts();
    const body = method === 'POST' ? batchInput() : method === 'PUT' ? updateInput() : undefined;
    const result = await call(h, method, url, 'none', body);
    expect(result.status).toBe(401);
    expect(result.body.errors[0].kind).toBe('unauthenticated');
    expect(counts()).toEqual(before);
  });
});

describe('失敗の状態（400・404・409）', () => {
  it('欄の誤りは 400。欄ごとにすべて返し、何も保存しない', async () => {
    const result = await call(
      h,
      'POST',
      '/api/batches',
      'user',
      batchInput({ weighTime: '24:00', batchVolume: '0', lines: [] }),
    );
    expect(result.status).toBe(400);
    expect(result.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'weighTime',
      'batchVolume',
      'lines',
    ]);
    expect(counts()).toEqual([0, 0]);
  });

  it('存在しない伝票への登録は 409（conflict）。重複は 409（duplicate・field つき）', async () => {
    expect((await call(h, 'POST', '/api/batches', 'user', batchInput({ slipNo: 5 }))).status).toBe(
      409,
    );
    await call(h, 'POST', '/api/batches', 'user', batchInput());
    const dup = await call(h, 'POST', '/api/batches', 'user', batchInput({ dailyBatchCount: 7 }));
    expect(dup.status).toBe(409);
    expect(dup.body.errors[0]).toMatchObject({ kind: 'duplicate', field: 'batchNo' });
  });

  it('存在しないバッチの取得・修正・削除は 404', async () => {
    expect((await call(h, 'GET', TARGET, 'user')).status).toBe(404);
    expect((await call(h, 'PUT', TARGET, 'user', updateInput())).status).toBe(404);
    expect((await call(h, 'DELETE', TARGET, 'user')).status).toBe(404);
  });

  it('修正の当日累計バッチ数が別のバッチと重なれば 409', async () => {
    await call(h, 'POST', '/api/batches', 'user', batchInput());
    await call(h, 'POST', '/api/batches', 'user', batchInput({ batchNo: 2, dailyBatchCount: 2 }));
    const result = await call(h, 'PUT', TARGET, 'user', updateInput({ dailyBatchCount: 2 }));
    expect(result.status).toBe(409);
    expect(result.body.errors[0].field).toBe('dailyBatchCount');
  });

  it.each([
    '/api/batches/2026-13-01/1/1/1/1',
    '/api/batches/2026-12-01/0/1/1/1',
    '/api/batches/2026-12-01/1/100/1/1',
    '/api/batches/2026-12-01/1/1/1000/1',
    '/api/batches/2026-12-01/1/1/1/0',
    '/api/batches/2026-12-01/1/1/1/100',
    '/api/batches/2026-12-01/1/1/1/abc',
    '/api/batches/20261201/1/1/1/1',
  ])('形の誤った宛先 %s は 400（取得・修正・削除とも）', async (url) => {
    expect((await call(h, 'GET', url, 'user')).status).toBe(400);
    expect((await call(h, 'PUT', url, 'user', updateInput())).status).toBe(400);
    expect((await call(h, 'DELETE', url, 'user')).status).toBe(400);
  });

  it('GET の出荷日の形の誤りは 400', async () => {
    expect((await call(h, 'GET', '/api/batches?shipDate=abc', 'user')).status).toBe(400);
    expect((await call(h, 'GET', '/api/batches?shipDate=2026-02-30', 'user')).status).toBe(400);
  });
});

describe('本文の誤り・大きさ（NFR8.44・NFR8.46）', () => {
  it('JSON でない本文は 400 で、データは変わらない', async () => {
    const response = await h.app.inject({
      method: 'POST',
      url: '/api/batches',
      headers: { cookie: h.cookies.user, 'content-type': 'application/json' },
      payload: '{壊れた',
    });
    expect(response.statusCode).toBe(400);
    expect(counts()).toEqual([0, 0]);
  });

  it('64KB を超える本文は 400 で、データは変わらない', async () => {
    const result = await call(
      h,
      'POST',
      '/api/batches',
      'user',
      batchInput({ weighTime: 'あ'.repeat(30000) }),
    );
    expect(result.status).toBe(400);
    expect(counts()).toEqual([0, 0]);
  });

  it('明細が 13 行を超える本文は 400 で、データは変わらない', async () => {
    const rows = Array.from({ length: 14 }, () => ({
      binNumber: 1,
      settingValue: '1',
      measuredValue: '1',
    }));
    const result = await call(h, 'POST', '/api/batches', 'user', batchInput({ lines: rows }));
    expect(result.status).toBe(400);
    expect(result.body.errors[0].field).toBe('lines');
    expect(counts()).toEqual([0, 0]);
  });

  it('型の違う本文は 400。知らない項目は捨てる', async () => {
    expect((await call(h, 'POST', '/api/batches', 'user', { shipDate: 5 })).status).toBe(400);
    const ok = await call(h, 'POST', '/api/batches', 'user', batchInput({ extra: 'x' }));
    expect(ok.status).toBe(200);
  });

  it('修正で宛先の番号を本文に送っても、変わらない', async () => {
    await call(h, 'POST', '/api/batches', 'user', batchInput());
    const result = await call(
      h,
      'PUT',
      TARGET,
      'user',
      updateInput({ shipNo: 9, slipNo: 9, batchNo: 9, batchVolume: '5' }),
    );
    expect(result.body.value).toMatchObject({ ...KEY, batchVolume: '5.00' });
  });
});

describe('想定外の失敗は内部の情報を出さない', () => {
  it('保存先の失敗は 500 の unexpected。SQL・値・テーブル名が応答に出ない', async () => {
    h.db.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON batches BEGIN SELECT RAISE(ABORT, '秘密の値'); END",
    );
    try {
      const result = await call(h, 'POST', '/api/batches', 'user', batchInput());
      expect(result.status).toBe(500);
      expect(result.body.errors[0].kind).toBe('unexpected');
      const text = JSON.stringify(result.body);
      for (const leak of ['秘密の値', 'batches', 'SQLITE', 'INSERT', 'trigger']) {
        expect(text).not.toContain(leak);
      }
      expect(counts()).toEqual([0, 0]);
    } finally {
      h.db.exec('DROP TRIGGER fail_insert');
    }
  });
});

describe('操作の一覧（C8）と実装の突き合わせ（NFR8.20）', () => {
  const ITEM = '/api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}';
  const C8_U6: Record<string, Record<string, string[]>> = {
    '/api/batches': { get: ['200', '400', '401'], post: ['200', '400', '401', '409'] },
    [ITEM]: {
      get: ['200', '400', '401', '404'],
      put: ['200', '400', '401', '404', '409'],
      delete: ['200', '400', '401', '404'],
    },
  };

  it('生成した OpenAPI の /api/batches 系が、C8 の u6 の 5 操作と食い違わない（タグ u6-dynamic-load）', async () => {
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as {
      paths: Record<
        string,
        Record<string, { tags?: string[]; responses: Record<string, unknown> }>
      >;
    };
    const paths = Object.keys(spec.paths).filter((p) => p.startsWith('/api/batches'));
    expect(paths.sort()).toEqual(Object.keys(C8_U6).sort());
    let operations = 0;
    for (const [path, methods] of Object.entries(C8_U6)) {
      const generated = spec.paths[path] ?? {};
      expect(Object.keys(generated).sort()).toEqual(Object.keys(methods).sort());
      for (const [method, statuses] of Object.entries(methods)) {
        operations += 1;
        expect(Object.keys(generated[method]?.responses ?? {}).sort()).toEqual(statuses);
        expect(generated[method]?.tags).toEqual(['u6-dynamic-load']);
      }
    }
    expect(operations).toBe(5);
    const declared = BATCH_OPERATIONS.map((o) => `${o.method} ${o.url}`).sort();
    const generatedOps = Object.entries(C8_U6)
      .flatMap(([p, m]) => Object.keys(m).map((x) => `${x.toUpperCase()} ${p}`))
      .sort();
    expect(declared).toEqual(generatedOps);
  });

  it('口・見張り・C6 は OpenAPI に出ない。操作の定義に required-admin がない', async () => {
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as { paths: Record<string, unknown> };
    for (const path of Object.keys(spec.paths).filter((p) => p.startsWith('/api/batches'))) {
      expect(path).not.toMatch(/usage|guard|port|listBatchesOfSlips/i);
    }
    const source = readFileSync('src/server/batch/routes.ts', 'utf8');
    expect(source).not.toContain('required-admin');
    expect(source.match(/auth: 'required'/g)).toHaveLength(5);
  });
});
