import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT } from '../../../src/server/report/layout.ts';
import { paginateSlip } from '../../../src/server/report/paginate.ts';
import { blocksOf } from '../../../src/server/report/rowBlocks.ts';
import { kindsFor } from '../support/rowKinds.ts';
import { createReportHarness } from '../support/harness.ts';
import type { ReportHarness } from '../support/harness.ts';
import { prepareBins, seedReportData } from '../support/seedReportData.ts';

// NFR9.20〜NFR9.24: 帳票の作成の時間と大きさ。HTTP の入口（inject）から、データベースまで通して測る。
// ほかのテストと同時に動かさない（timing の実行）。カバレッジの計測は処理を遅くするので、計測付きの実行では測らない。
const COVERAGE_ON = Boolean(
  (globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } })
    .__vitest_worker__?.config?.coverage?.enabled,
);
const run = COVERAGE_ON ? describe.skip : describe;

const RANGE = '/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2099-12-31';
const MB = 1024 * 1024;

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、応答の JSON を自由に読む
type ReportBody = any;

let h: ReportHarness | undefined;
afterEach(async () => {
  await h?.app.close();
  h = undefined;
});

async function setup(slipCount: number, batchesFor: (i: number) => number) {
  h = await createReportHarness({ level: 'silent' });
  prepareBins(h.db);
  seedReportData(h.db, {
    slipCount,
    batchesFor,
    linesPerBatch: (n) => (n < 8 ? 9 : 8),
  });
  return h;
}

async function timed(url: string): Promise<{ ms: number; bytes: number; body: ReportBody }> {
  if (h === undefined) throw new Error('harness がありません');
  const started = performance.now();
  const response = await h.app.inject({ method: 'GET', url, headers: { cookie: h.cookies.user } });
  const ms = performance.now() - started;
  return { ms, bytes: response.rawPayload.length, body: response.json() };
}

run('NFR9.20 サンプルの規模（36 伝票・66 バッチ）', () => {
  it('20 回の平均が 1 秒以内・最大 2 秒以内。全 36 伝票が返り、応答は 1 MB 以内', async () => {
    await setup(36, (i) => (i < 30 ? 2 : 1) + (i >= 30 && i < 36 ? 0 : 0));
    const times: number[] = [];
    let last = { bytes: 0, body: undefined as ReportBody | undefined };
    for (let i = 0; i < 20; i += 1) {
      const r = await timed(RANGE);
      times.push(r.ms);
      last = r;
    }
    const average = times.reduce((a, b) => a + b, 0) / times.length;
    expect(last.body.value.slipCount).toBe(36);
    expect(last.body.value.slips).toHaveLength(36);
    expect(average).toBeLessThanOrEqual(1000);
    expect(Math.max(...times)).toBeLessThanOrEqual(2000);
    expect(last.bytes).toBeLessThanOrEqual(1 * MB);
  }, 120000);
});

run('NFR9.21 上限いっぱい', () => {
  it.each([
    ['500 伝票・バッチ 2000 件（1 伝票 4 バッチ）', 500, () => 4],
    ['20 伝票 × 99 バッチ', 20, () => 99],
  ])(
    '%s: 5 回の平均が 8 秒以内。応答は 16 MB 以内',
    async (_name, slips, batchesFor) => {
      await setup(slips, batchesFor);
      const times: number[] = [];
      let bytes = 0;
      for (let i = 0; i < 5; i += 1) {
        const r = await timed(RANGE);
        expect(r.body.ok).toBe(true);
        times.push(r.ms);
        bytes = r.bytes;
      }
      expect(times.reduce((a, b) => a + b, 0) / times.length).toBeLessThanOrEqual(8000);
      expect(bytes).toBeLessThanOrEqual(16 * MB);
    },
    300000,
  );

  it('上限を超える判定: 伝票 501 件は 1 秒以内、バッチ 2001 件は 2 秒以内', async () => {
    await setup(501, () => 0);
    const a = await timed(RANGE);
    expect(a.body.ok).toBe(false);
    expect(a.ms).toBeLessThanOrEqual(1000);
    await h?.app.close();
    await setup(500, (i) => (i === 0 ? 5 : 4));
    const b = await timed(RANGE);
    expect(b.body.ok).toBe(false);
    expect(b.ms).toBeLessThanOrEqual(2000);
  }, 120000);

  it('伝票 5 万件の全範囲でも、伝票の判定は 1 秒以内', async () => {
    await setup(50000, () => 0);
    const r = await timed(RANGE);
    expect(r.body.ok).toBe(false);
    expect(r.body.errors[0].message).toContain('500 件を超えています');
    expect(r.ms).toBeLessThanOrEqual(1000);
  }, 300000);

  it('データベースなしの組み立て: 4 バッチの伝票 500 件が、1 伝票あたり平均 10 ミリ秒以内', async () => {
    h = await createReportHarness({ level: 'silent' });
    prepareBins(h.db);
    const seeded = seedReportData(h.db, { slipCount: 500, batchesFor: () => 4 });
    const r = h.report.reports.createUnitWeighing({
      shipDateFrom: '2026-12-01',
      shipDateTo: '2099-12-31',
      shipNoFrom: '',
      shipNoTo: '',
      printCriteria: true,
    });
    expect(seeded).toHaveLength(500);
    expect(r.result.ok).toBe(true);
    expect((r.measure.buildMs ?? Infinity) / 500).toBeLessThanOrEqual(10);
  }, 120000);

  it('全ページ数 1000 ページは成功、1001 ページは決まった文の invalid_input（小さな紙面で、1 伝票を 2〜3 ページにして測る）', async () => {
    // 表の領域を 16 行ぶんにすると、1 バッチの伝票は 2 ページ、2 バッチの伝票は 3 ページになる。
    const layout = { ...DEFAULT_LAYOUT, tableBottom: DEFAULT_LAYOUT.tableTop + 135 * 16 };
    const pagesOf = (k: number) => paginateSlip(blocksOf(kindsFor(k, true)), layout).pages.length;
    expect([pagesOf(1), pagesOf(2)]).toEqual([2, 3]);
    h = await createReportHarness({ level: 'silent', reportHooks: { layout } });
    prepareBins(h.db);
    seedReportData(h.db, { slipCount: 500, batchesFor: () => 1 });
    const exact = await timed(RANGE);
    expect(exact.body.ok).toBe(true);
    expect(exact.body.value.pageCount).toBe(1000);
    await h.app.close();
    h = await createReportHarness({ level: 'silent', reportHooks: { layout } });
    prepareBins(h.db);
    seedReportData(h.db, { slipCount: 500, batchesFor: (i) => (i === 0 ? 2 : 1) });
    const over = await timed(RANGE);
    expect(over.body.ok).toBe(false);
    expect(over.body.errors[0].field).toBe('shipDateFrom');
    expect(over.body.errors[0].message).toBe(
      '帳票のページ数が 1000 ページを超えています。出荷日・出荷No の範囲を狭めてください。',
    );
  }, 120000);
});

run('NFR9.23 納入書', () => {
  it('50 回の平均が 100 ミリ秒以内', async () => {
    await setup(36, () => 1);
    const times: number[] = [];
    for (let i = 1; i <= 50; i += 1) {
      const r = await timed(`/api/reports/delivery-note/2026-12-01/${(i % 36) + 1}/1/1`);
      expect(r.body.ok).toBe(true);
      times.push(r.ms);
    }
    expect(times.reduce((a, b) => a + b, 0) / times.length).toBeLessThanOrEqual(100);
  }, 120000);

  it('同じ予定に伝票 200 件は成功（300 ミリ秒以内）、201 件は invalid_input（300 ミリ秒以内）', async () => {
    await setup(1, () => 0);
    const insert = h?.db.prepare(
      "INSERT INTO slips (ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time) VALUES ('2026-12-01', 1, 1, ?, 'K1', 'M001', ?, 'TEST-01', '1.00', '09:00')",
    );
    h?.db.transaction(() => {
      for (let n = 2; n <= 200; n += 1) insert?.run(n, n);
    })();
    const ok = await timed('/api/reports/delivery-note/2026-12-01/1/1/1');
    expect(ok.body.ok).toBe(true);
    expect(ok.ms).toBeLessThanOrEqual(300);
    insert?.run(201, 201);
    const over = await timed('/api/reports/delivery-note/2026-12-01/1/1/1');
    expect(over.body.ok).toBe(false);
    expect(over.body.errors[0].message).toBe(
      '同じ予定の伝票が 200 件を超えるため、累計を出せません。',
    );
    expect(over.ms).toBeLessThanOrEqual(300);
  }, 120000);
});

run('NFR9.24 応答の形', () => {
  it('計算式の説明は帳票全体で 1 回。ページは行の範囲だけを持つ（行を複製しない）', async () => {
    await setup(36, () => 2);
    const r = await timed(RANGE);
    const value = r.body.value;
    expect(value.formulaLines).toHaveLength(22);
    expect(JSON.stringify(value.slips[0].pages[0])).not.toContain('"cells"');
    expect(Object.keys(value.slips[0].pages[0]).sort()).toEqual(
      ['pageInSlip', 'pageNo', 'rowFrom', 'rowScale', 'rowTo', 'showFormula'].sort(),
    );
    expect(JSON.stringify(value).split('formulaLines').length - 1).toBe(1);
  }, 120000);
});
