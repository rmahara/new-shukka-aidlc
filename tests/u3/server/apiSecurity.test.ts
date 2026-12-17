import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { generatedOpenApi } from '../../../src/server/http/openapi.ts';
import {
  binInput,
  contractInput,
  mixInput,
  reflectedFineLines,
  seedBins,
  seedMix,
} from '../support/builders.ts';
import { call, createMasterHarness, resetMasterData } from '../support/harness.ts';
import type { MasterHarness } from '../support/harness.ts';

let h: MasterHarness;

beforeAll(async () => {
  h = await createMasterHarness();
});

beforeEach(() => {
  resetMasterData(h.db);
  seedBins(h.master);
  seedMix(h.master);
  h.master.contracts.create(contractInput() as never);
});

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** C8 の u3 の書き込み・反映の 12 操作（形の正しい本文つき）。 */
const WRITE_OPERATIONS: readonly { method: Method; url: string; body?: unknown }[] = [
  { method: 'POST', url: '/api/contracts', body: contractInput({ contractCode: 'C0002' }) },
  { method: 'PUT', url: '/api/contracts/C0001', body: contractInput({ siteName: '別' }) },
  { method: 'DELETE', url: '/api/contracts/C0001' },
  {
    method: 'POST',
    url: '/api/mixes',
    body: mixInput({ mixNumber: 'M002', lines: reflectedFineLines() }),
  },
  {
    method: 'PUT',
    url: '/api/mixes/M001',
    body: mixInput({ mixName: '別', lines: reflectedFineLines() }),
  },
  { method: 'DELETE', url: '/api/mixes/M001' },
  {
    method: 'POST',
    url: '/api/mixes/reflect',
    body: { lines: [{ binNumber: 3, unitQuantity: '1' }] },
  },
  { method: 'POST', url: '/api/bins', body: binInput(9, { binSymbol: 'N9' }) },
  { method: 'PUT', url: '/api/bins/1', body: binInput(1, { materialName: '別' }) },
  { method: 'DELETE', url: '/api/bins/1' },
  { method: 'PUT', url: '/api/settings/company', body: { companyName: '別', factoryName: '別' } },
  {
    method: 'PUT',
    url: '/api/settings/report-criteria',
    body: {
      cementThreshold: '1',
      admixtureThreshold: '1',
      waterThreshold: '1',
      fineAggregateThreshold: '1',
      coarseAggregateThreshold: '1',
      chemicalThreshold: '1',
      differenceDigits: 0,
    },
  },
];

const READ_OPERATIONS: readonly { url: string }[] = [
  { url: '/api/contracts' },
  { url: '/api/mixes' },
  { url: '/api/mixes/M001/usage' },
  { url: '/api/bins' },
  { url: '/api/bins/1/usage' },
  { url: '/api/settings/company' },
  { url: '/api/settings/report-criteria' },
];

/** 6 つの表の中身を、そのまま比べられる文字にする（データが変わっていないことの確認）。 */
function snapshot(): string {
  const tables = [
    'contracts',
    'mixes',
    'mix_bin_lines',
    'bins',
    'company_settings',
    'report_criteria',
  ];
  return JSON.stringify(tables.map((t) => h.db.prepare('SELECT * FROM ' + t).all()));
}

/** 形の誤った本文（型が違う）。 */
const MALFORMED = {
  contractorName: 123,
  lines: 'x',
  binNumber: 'x',
  category: 'x',
  companyName: 5,
};

describe('権限（NFR8.24・NFR8.25）', () => {
  it('書き込みの操作は 12 ある', () => {
    expect(WRITE_OPERATIONS).toHaveLength(12);
  });

  it.each(WRITE_OPERATIONS.map((op) => [`${op.method} ${op.url}`, op] as const))(
    '一般の Session: %s は、形の正しい本文でも誤った本文でも、データを変えない（403。形の誤りは 400 もありうる）',
    async (_name, op) => {
      const before = snapshot();
      const valid = await call(h, op.method, op.url, 'user', op.body ?? undefined);
      expect(valid.status).toBe(403);
      expect(valid.body.errors[0].kind).toBe('forbidden');
      if (op.method !== 'DELETE') {
        const malformed = await call(h, op.method, op.url, 'user', MALFORMED);
        expect([400, 403]).toContain(malformed.status);
      }
      expect(snapshot()).toBe(before);
    },
  );

  it.each(WRITE_OPERATIONS.map((op) => [`${op.method} ${op.url}`, op] as const))(
    'ログインしていない: %s は 401 で、データを変えない',
    async (_name, op) => {
      const before = snapshot();
      const result = await call(h, op.method, op.url, 'none', op.body ?? undefined);
      expect(result.status).toBe(401);
      expect(result.body.errors[0].kind).toBe('unauthenticated');
      expect(snapshot()).toBe(before);
    },
  );

  it.each(WRITE_OPERATIONS.map((op) => [`${op.method} ${op.url}`, op] as const))(
    '管理者の Session: %s は通る（403・401 にならない）',
    async (_name, op) => {
      const result = await call(h, op.method, op.url, 'admin', op.body ?? undefined);
      expect([200, 409]).toContain(result.status);
    },
  );

  it.each(READ_OPERATIONS.map((op) => [op.url, op] as const))(
    '読み出し %s: 一般の利用者もできる。ログインしていなければ 401',
    async (_name, op) => {
      expect((await call(h, 'GET', op.url, 'user')).status).toBe(200);
      expect((await call(h, 'GET', op.url, 'admin')).status).toBe(200);
      expect((await call(h, 'GET', op.url, 'none')).status).toBe(401);
    },
  );
});

describe('本文の検査（NFR8.26・NFR8.28）', () => {
  const adminPost = (payload: string, contentType = 'application/json') =>
    h.app.inject({
      method: 'POST',
      url: '/api/contracts',
      headers: { cookie: h.cookies.admin, 'content-type': contentType },
      payload,
    });

  it('JSON でない本文は 400（C0 の Result）で、データは変わらない', async () => {
    const before = snapshot();
    const broken = await adminPost('{"contractCode": ');
    expect(broken.statusCode).toBe(400);
    expect(broken.json()).toMatchObject({ ok: false, errors: [{ kind: 'invalid_input' }] });
    const plain = await adminPost('contractCode=C0002', 'text/plain');
    expect(plain.statusCode).toBe(400);
    expect(snapshot()).toBe(before);
  });

  it('64KB を超える本文は、書式が正しくても 400 で、データは変わらない', async () => {
    const before = snapshot();
    const padding = ' '.repeat(70 * 1024);
    const big = await adminPost(
      `{"contractCode":"C0002","contractorName":"テスト施工","siteName":"テスト現場"${padding}}`,
    );
    expect(big.statusCode).toBe(400);
    expect(snapshot()).toBe(before);
    const small = await adminPost(
      '{"contractCode":"C0002","contractorName":"テスト施工","siteName":"テスト現場"}',
    );
    expect(small.statusCode).toBe(200);
  });

  it('64KB を超える反映の本文も 400', async () => {
    const padding = ' '.repeat(70 * 1024);
    const response = await h.app.inject({
      method: 'POST',
      url: '/api/mixes/reflect',
      headers: { cookie: h.cookies.admin, 'content-type': 'application/json' },
      payload: `{"lines":[]${padding}}`,
    });
    expect(response.statusCode).toBe(400);
  });

  it('形の誤り（型が違う・知らない項目）は 400 か、取り除かれる', async () => {
    expect((await call(h, 'POST', '/api/contracts', 'admin', { contractCode: 5 })).status).toBe(
      400,
    );
    const extra = await call(h, 'POST', '/api/contracts', 'admin', {
      ...contractInput({ contractCode: 'C0003' }),
      isAdmin: true,
      role: 'x',
    });
    expect(extra.status).toBe(200);
    expect(extra.body.value).not.toHaveProperty('isAdmin');
  });

  it('SQL の断片を入力しても、そのまま文字として扱われ、表は壊れない', async () => {
    const result = await call(
      h,
      'POST',
      '/api/contracts',
      'admin',
      contractInput({ contractCode: 'C0004', siteName: "'; DROP TABLE contracts; --" }),
    );
    expect(result.status).toBe(200);
    expect((await call(h, 'GET', '/api/contracts')).body.value.at(-1).siteName).toBe(
      "'; DROP TABLE contracts; --",
    );
  });
});

describe('応答に内部の情報を出さない（NFR8.29）', () => {
  it('想定外の失敗は 500 の一般的な文だけ。SQL・テーブルの名前・値を含まない', async () => {
    h.db.exec(
      "CREATE TRIGGER fail_line BEFORE INSERT ON mix_bin_lines BEGIN SELECT RAISE(ABORT, 'テスト施工 の値'); END",
    );
    try {
      const result = await h.app.inject({
        method: 'POST',
        url: '/api/mixes',
        headers: { cookie: h.cookies.admin },
        payload: mixInput({ mixNumber: 'M009', lines: reflectedFineLines() }) as object,
      });
      expect(result.statusCode).toBe(500);
      const text = result.body;
      expect(result.json()).toMatchObject({ ok: false, errors: [{ kind: 'unexpected' }] });
      for (const leak of ['mix_bin_lines', 'INSERT', 'SQLITE', 'trigger', 'テスト施工', 'at ']) {
        expect(text).not.toContain(leak);
      }
    } finally {
      h.db.exec('DROP TRIGGER fail_line');
    }
  });

  it('重複・使用中の応答も、SQL の文やテーブルの名前を含まない', async () => {
    const dup = await call(h, 'POST', '/api/contracts', 'admin', contractInput());
    expect(JSON.stringify(dup.body)).not.toMatch(/SQLITE|UNIQUE|contracts\./);
  });
});

describe('操作の記録と値（NFR8.30・NFR8.32・NFR8.33）', () => {
  it('書き込みは、操作の名前・キー・結果・時間だけを記録する。入力した値は、どこにも出ない', async () => {
    h.logLines.length = 0;
    const secrets = [
      '秘密の施工者名',
      '秘密の現場名',
      '秘密の住所',
      '090-1234-5678',
      '秘密の備考',
      '秘密の会社名',
      '秘密の工場名',
      '秘密の呼び方',
    ];
    await call(
      h,
      'POST',
      '/api/contracts',
      'admin',
      contractInput({
        contractCode: 'C0005',
        contractorName: secrets[0],
        siteName: secrets[1],
        siteAddress: secrets[2],
        phone: secrets[3],
        remarks: secrets[4],
      }),
    );
    await call(h, 'PUT', '/api/settings/company', 'admin', {
      companyName: secrets[5],
      factoryName: secrets[6],
    });
    await call(
      h,
      'POST',
      '/api/mixes',
      'admin',
      mixInput({ mixNumber: 'M005', mixName: secrets[7], lines: reflectedFineLines() }),
    );
    await call(
      h,
      'POST',
      '/api/contracts',
      'admin',
      contractInput({ contractCode: 'C0005', contractorName: secrets[0] }),
    );
    // 想定外の失敗（error の記録を含む）
    h.db.exec(
      "CREATE TRIGGER fail_line BEFORE INSERT ON mix_bin_lines BEGIN SELECT RAISE(ABORT, '秘密の呼び方 の値'); END",
    );
    await call(
      h,
      'POST',
      '/api/mixes',
      'admin',
      mixInput({ mixNumber: 'M006', mixName: secrets[7], lines: reflectedFineLines() }),
    );
    h.db.exec('DROP TRIGGER fail_line');

    const text = h.logLines.join('\n');
    for (const secret of secrets) expect(text).not.toContain(secret);
    const writes = h.logLines.map((l) => JSON.parse(l)).filter((e) => e.event === 'master.write');
    expect(writes.map((e) => [e.operation, e.key, e.result])).toEqual([
      ['contract.create', 'C0005', 'ok'],
      ['settings.company.update', 'company', 'ok'],
      ['mix.create', 'M005', 'ok'],
      ['contract.create', 'C0005', 'duplicate'],
      ['mix.create', 'M006', 'unexpected'],
    ]);
    expect(writes.every((e) => typeof e.durationMs === 'number')).toBe(true);
    expect(writes.map((e) => e.level)).toEqual([30, 30, 30, 30, 50]);
    expect(writes[4].err).toMatchObject({
      message: 'データの保存に失敗しました',
      code: 'SQLITE_CONSTRAINT_TRIGGER',
    });
  });
});

describe('OpenAPI と C8 の突き合わせ（NFR8.20）', () => {
  // contract-summary.md の C8 のうち u3 の 19 操作（場所・メソッド）と、応答の状態。
  const C8_U3: Record<string, Record<string, string[]>> = {
    '/api/contracts': { get: ['200', '401'], post: ['200', '400', '401', '403', '409'] },
    '/api/contracts/{contractCode}': {
      put: ['200', '400', '401', '403', '404', '409'],
      delete: ['200', '401', '403', '404', '409'],
    },
    '/api/mixes': { get: ['200', '401'], post: ['200', '400', '401', '403', '409'] },
    '/api/mixes/{mixNumber}': {
      put: ['200', '400', '401', '403', '404', '409'],
      delete: ['200', '401', '403', '404', '409'],
    },
    '/api/mixes/reflect': { post: ['200', '400', '401', '403'] },
    '/api/mixes/{mixNumber}/usage': { get: ['200', '401', '404'] },
    '/api/bins': { get: ['200', '401'], post: ['200', '400', '401', '403', '409'] },
    '/api/bins/{binNumber}': {
      put: ['200', '400', '401', '403', '404', '409'],
      delete: ['200', '401', '403', '404', '409'],
    },
    '/api/bins/{binNumber}/usage': { get: ['200', '401', '404'] },
    '/api/settings/company': { get: ['200', '401'], put: ['200', '400', '401', '403'] },
    '/api/settings/report-criteria': { get: ['200', '401'], put: ['200', '400', '401', '403'] },
  };

  it('生成した OpenAPI が、C8 の u3 の 19 操作と食い違わない', async () => {
    await h.app.ready();
    const spec = generatedOpenApi(h.app) as {
      paths: Record<
        string,
        Record<string, { tags?: string[]; responses: Record<string, unknown> }>
      >;
    };
    const u3Paths = Object.keys(spec.paths).filter((p) => !p.startsWith('/api/auth/'));
    expect(u3Paths.sort()).toEqual(Object.keys(C8_U3).sort());
    let operations = 0;
    for (const [path, methods] of Object.entries(C8_U3)) {
      const generated = spec.paths[path] ?? {};
      expect(Object.keys(generated).sort()).toEqual(Object.keys(methods).sort());
      for (const [method, statuses] of Object.entries(methods)) {
        operations += 1;
        expect(Object.keys(generated[method]?.responses ?? {}).sort()).toEqual(statuses);
        expect(generated[method]?.tags).toEqual(['u3-master']);
      }
    }
    expect(operations).toBe(19);
  });
});
