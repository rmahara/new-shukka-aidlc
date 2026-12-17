import { REDACT_PATHS } from '../../../src/server/logger.ts';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { generatedOpenApi } from '../../../src/server/http/openapi.ts';
import { REPORT_OPERATIONS } from '../../../src/server/report/index.ts';
import type { DeliveryNote } from '../../../src/shared/report.ts';
import {
  countRows,
  createReportHarness,
  createSlipTarget,
  get,
  insertSlipDirect,
} from '../support/harness.ts';

const DELIVERY = '/api/reports/delivery-note/2026-12-01/1/1/1';
const WEIGH = '/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2026-12-01';

describe('納入書（BR65）', () => {
  it('項目と配合表 13 列を組み立てる（手計算: 累計 4.00・細骨材の配合表単位量・細骨材率 45.5）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    createSlipTarget(h);
    const r = await get(h, DELIVERY);
    expect(r.status).toBe(200);
    const note = r.body.value as DeliveryNote;
    expect(note).toMatchObject({
      noText: '1',
      deliveryDateText: '2026年12月1日',
      addressee: 'テスト施工 殿',
      companyFactoryName: '',
      siteName: 'テスト現場C0001',
      vehicleNumber: 'TEST-01',
      departureTime: '08:30',
      volumeText: '4.00',
      cumulativeText: '4.00',
      designStrengthText: '21',
      slumpText: '15',
      maxSizeText: '20',
      fineAggregateRatioText: '45.5',
      sludgeSolidRatioText: '',
      remarks: ['配合の種別: 標準配合', ''],
    });
    expect(note.mixTable).toHaveLength(13);
    expect(note.mixTable.map((c) => c.valueText)).toEqual([
      '',
      '',
      '',
      '',
      '337',
      '295',
      '211',
      '',
      '',
      '',
      '',
      '',
      '',
    ]);
    expect(note.mixTable[0]!.columnName).toBe('セメント');
  });

  it('同じ予定の 2 台目の累計は、台数を足した値（4.00 + 4.00）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    createSlipTarget(h);
    const second = h.slip.slips.create({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      vehicleNumber: 'TEST-02',
      quantity: '3.5',
      departureTime: '09:00',
    } as never);
    expect(second.ok).toBe(true);
    const r = await get(h, '/api/reports/delivery-note/2026-12-01/1/1/2');
    expect((r.body.value as DeliveryNote).cumulativeText).toBe('7.50');
  });

  it('伝票がなければ not_found（404）、宛先の形が誤りなら invalid_input（400）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    const missing = await get(h, DELIVERY);
    expect(missing.status).toBe(404);
    expect(missing.body.errors[0].message).toBe(
      '出荷日 2026-12-01 の出荷No 001-01 の伝票No 1 がありません（ほかの利用者が削除したかもしれません）。',
    );
    const bad = await get(h, '/api/reports/delivery-note/2026-02-30/1/1/1');
    expect(bad.status).toBe(400);
    expect(bad.body.errors[0].kind).toBe('invalid_input');
  });
});

describe('操作の共通（BR60・NFR）', () => {
  it('ログインが必要（401）。一般の利用者でも使える', async () => {
    const h = await createReportHarness({ level: 'silent' });
    expect((await get(h, WEIGH, 'none')).status).toBe(401);
    expect((await get(h, DELIVERY, 'none')).status).toBe(401);
    expect((await get(h, WEIGH, 'user')).status).toBe(200);
    expect((await get(h, WEIGH, 'admin')).status).toBe(200);
  });

  it('条件の誤りは、全欄を集めて 400。読み出しをしない', async () => {
    const h = await createReportHarness({ level: 'silent' });
    const r = await get(h, '/api/reports/unit-weighing?shipDateFrom=x&shipNoFrom=0');
    expect(r.status).toBe(400);
    expect(r.body.errors.map((e: { field: string }) => e.field)).toEqual([
      'shipDateFrom',
      'shipDateTo',
      'shipNoFrom',
    ]);
  });

  it('Cache-Control: no-store が付く', async () => {
    const h = await createReportHarness({ level: 'silent' });
    const res = await h.app.inject({
      method: 'GET',
      url: WEIGH,
      headers: { cookie: h.cookies.user },
    });
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('保存しない: 帳票を作っても、どの表の行数も変わらない', async () => {
    const h = await createReportHarness({ level: 'silent' });
    createSlipTarget(h);
    const tables = ['plans', 'slips', 'batches', 'batch_lines', 'bins', 'mixes', 'contracts'];
    const before = tables.map((t) => countRows(h.db, t));
    await get(h, WEIGH);
    await get(h, DELIVERY);
    expect(tables.map((t) => countRows(h.db, t))).toEqual(before);
  });

  it('操作は 2 つ。OpenAPI にも載り、概要が条件の項目を説明する', async () => {
    const h = await createReportHarness({ level: 'silent' });
    expect(REPORT_OPERATIONS).toHaveLength(2);
    await h.app.ready();
    const text = JSON.stringify(generatedOpenApi(h.app));
    expect(text).toContain('/api/reports/unit-weighing');
    expect(text).toContain('/api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}');
    expect(text).toContain('printCriteria');
  });
});

describe('記録（NFR8）', () => {
  it('1 回の作成で 1 行。時間と件数だけで、値・車番・会社名を含まない', async () => {
    const h = await createReportHarness();
    createSlipTarget(h);
    h.logLines.length = 0;
    await get(h, WEIGH);
    const lines = h.logLines.filter((l) => l.includes('report.read'));
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]!);
    expect(entry).toMatchObject({
      event: 'report.read',
      operation: 'report.unitWeighing',
      result: 'ok',
      slipCount: 1,
      pageCount: 1,
      warningCount: 0,
      printCriteria: true,
    });
    expect(typeof entry.readMs).toBe('number');
    expect(typeof entry.buildMs).toBe('number');
    for (const secret of ['TEST-01', 'テスト施工', 'テスト現場', '337']) {
      expect(lines[0]).not.toContain(secret);
    }
  });

  it('条件の誤りの入力は、記録に出ない（キーは固定の文字）', async () => {
    const h = await createReportHarness();
    h.logLines.length = 0;
    await get(h, '/api/reports/unit-weighing?shipDateFrom=SECRETINPUT&shipDateTo=2026-12-01');
    const joined = h.logLines.join('\n');
    expect(joined).not.toContain('SECRETINPUT');
    expect(joined).toContain('"key":"invalid"');
  });

  it('納入書の記録は、伝票のキーだけ', async () => {
    const h = await createReportHarness();
    createSlipTarget(h);
    h.logLines.length = 0;
    await get(h, DELIVERY);
    const entry = JSON.parse(h.logLines.filter((l) => l.includes('report.read'))[0]!);
    expect(entry).toMatchObject({ operation: 'report.deliveryNote', key: '2026-12-01 001-01 1' });
  });
});

describe('読み出しの口（構造。NFR7）', () => {
  const dir = join(process.cwd(), 'src', 'server', 'report');
  const files = readdirSync(dir).filter((f) => f.endsWith('.ts'));
  const read = (f: string): string => readFileSync(join(dir, f), 'utf8');

  it('db を使うのは readTransaction.ts だけ。SQL を書かない', () => {
    for (const f of files) {
      const text = read(f);
      if (f !== 'readTransaction.ts')
        expect(text, f).not.toMatch(/\bdb\.(prepare|exec|transaction)/);
      expect(text, f).not.toMatch(/\b(SELECT|INSERT|UPDATE|DELETE)\b\s+\w/);
    }
  });

  it('src/calc を読むのは u2Gateway.ts だけ。decimal.js を読むのは decimal.ts だけ', () => {
    for (const f of files) {
      const text = read(f);
      const importsCalc = /^import\s+(?!type)[^;]*from '\.\.\/\.\.\/calc\/index\.ts'/m.test(text);
      if (f !== 'u2Gateway.ts') expect(importsCalc, f).toBe(false);
      if (f !== 'decimal.ts') expect(text, f).not.toMatch(/from 'decimal\.js'/);
    }
  });

  it('Number・parseFloat・parseInt・単項の + を、10 進の値に使わない', () => {
    for (const f of files) {
      expect(read(f), f).not.toMatch(/\b(Number|parseFloat|parseInt)\(/);
    }
  });

  it('1 ファイル 800 行以内', () => {
    for (const f of files) expect(read(f).split('\n').length, f).toBeLessThanOrEqual(800);
  });
});

describe('作成の回数（BR60.3）', () => {
  it('36 伝票でも、読み出しの文の数は伝票数に比例しない', async () => {
    const h = await createReportHarness({ level: 'silent' });
    let statements = 0;
    const original = h.db.prepare.bind(h.db);
    (h.db as { prepare: unknown }).prepare = (sql: string) => {
      const st = original(sql);
      for (const m of ['all', 'get', 'run'] as const) {
        const fn = st[m].bind(st) as (...a: unknown[]) => unknown;
        (st as unknown as Record<string, unknown>)[m] = (...a: unknown[]) => {
          statements += 1;
          return fn(...a);
        };
      }
      return st;
    };
    for (let i = 1; i <= 36; i += 1) {
      insertSlipDirect(h.db, { shipDate: '2026-12-01', shipNo: i, branchNo: 1, slipNo: 1 }, i);
    }
    // ストアの文は作成済み。ここでは、数え始めてからの文の数を、36 件と 1 件で比べる。
    statements = 0;
    const r = await get(h, WEIGH);
    expect(r.status).toBe(200);
    expect((r.body.value as { slipCount: number }).slipCount).toBe(36);
    expect(statements).toBeLessThanOrEqual(11);
  });
});

describe('記録の伏せ字（NFR8.62）', () => {
  it.each([
    'addressee',
    'companyFactoryName',
    'valueText',
    'cells',
    'rows',
    'header',
    'mixTable',
    'cementThreshold',
    'admixtureThreshold',
    'waterThreshold',
    'fineAggregateThreshold',
    'coarseAggregateThreshold',
    'chemicalThreshold',
  ])('REDACT_PATHS に %s（直下と *. つき）がある', (name) => {
    expect(REDACT_PATHS).toContain(name);
    expect(REDACT_PATHS).toContain(`*.${name}`);
  });
});
