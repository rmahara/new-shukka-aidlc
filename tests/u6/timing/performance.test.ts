import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hasFullScan, planOf, recordExecutions } from '../../u4/support/explain.ts';
import { call, createBatchHarness } from '../support/harness.ts';
import type { BatchHarness } from '../support/harness.ts';
import { seedBulkBatches } from '../support/seedBulk.ts';
import type { BulkSlip } from '../support/seedBulk.ts';

// NFR9.14〜NFR9.18: サンプルの規模（予定 1 万・伝票 5 万・バッチ 20 万・明細 200 万）での時間の目標。
// HTTP の入口（inject）から、データベースまで通して測る。ほかのテストと同時に動かさない（timing の実行）。
const SCREEN_COUNT = 200;
const SCREEN_LIMIT_MS = 50;
const C6_RUNS = 50;
const C6_LIMITS: readonly (readonly [number, number])[] = [
  [0, 50],
  [500, 200],
  [1000, 400],
];
const GUARD_COUNT = 200;
const GUARD_LIMIT_MS = 50;
const WRITE_COUNT = 100;
const WRITE_LIMIT_MS = 200;

// カバレッジの計測（v8）は処理を遅くするため、計測付きの実行（npm run check）では測らない。
// 測るときは `npx vitest run --project timing tests/u6/timing`。
const COVERAGE_ON = Boolean(
  (globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } })
    .__vitest_worker__?.config?.coverage?.enabled,
);

let h: BatchHarness;
let executions: ReturnType<typeof recordExecutions> = [];
let slips: readonly BulkSlip[] = [];
let plans: readonly { shipDate: string; shipNo: number; branchNo: number }[] = [];
let busyDay = '';

beforeAll(async () => {
  h = await createBatchHarness({
    level: 'silent',
    prepareDb: (db) => {
      executions = recordExecutions(db);
    },
  });
  const seeded = seedBulkBatches(h.db);
  slips = seeded.slips;
  plans = seeded.plans;
  busyDay = plans[0]?.shipDate ?? '';
}, 600000);

afterAll(async () => {
  await h.app.close();
});

async function averageMs(count: number, run: (i: number) => void | Promise<void>): Promise<number> {
  const start = performance.now();
  for (let i = 0; i < count; i += 1) await run(i);
  return (performance.now() - start) / count;
}

const slipKeys = (count: number): BulkSlip[] => slips.slice(0, count);

describe.skipIf(COVERAGE_ON)(
  '動荷重の性能（予定 1 万・伝票 5 万・バッチ 20 万・明細 200 万）',
  () => {
    it('NFR9.14 画面の読み出し（日の一覧・1 件）200 回の平均が 50 ミリ秒以内', async () => {
      const detail = await call(h, 'GET', `/api/batches?shipDate=${busyDay}`, 'user');
      const first = detail.body.value.batches[0];
      expect(first).toBeDefined();
      const url = `/api/batches/${first.shipDate}/${first.shipNo}/${first.branchNo}/${first.slipNo}/${first.batchNo}`;
      const average = await averageMs(SCREEN_COUNT, async (i) => {
        const res =
          i % 2 === 0
            ? await call(h, 'GET', `/api/batches?shipDate=${busyDay}`, 'user')
            : await call(h, 'GET', url, 'user');
        expect(res.status).toBe(200);
      });
      expect(average).toBeLessThanOrEqual(SCREEN_LIMIT_MS);
    });

    it.each(C6_LIMITS)(
      'NFR9.15 C6 listBatchesOfSlips（伝票のキー %i 件。0 は、その日の伝票）50 回の平均が上限以内（%i ミリ秒）',
      (count, limit) => {
        const keys = count === 0 ? slips.filter((s) => s.shipDate === busyDay) : slipKeys(count);
        const average = (() => {
          const start = performance.now();
          for (let i = 0; i < C6_RUNS; i += 1) {
            expect(h.batch.reference.listBatchesOfSlips(keys).ok).toBe(true);
          }
          return (performance.now() - start) / C6_RUNS;
        })();
        expect(average).toBeLessThanOrEqual(limit);
      },
      120000,
    );

    it('NFR9.17 見張り（ビン・伝票）200 回の平均が 50 ミリ秒以内。1 回の問い合わせ', async () => {
      const key = slips[0] as BulkSlip;
      const slipKey = `${key.shipDate}/${key.shipNo}/${key.branchNo}/${key.slipNo}`;
      const bin = await averageMs(GUARD_COUNT, () => {
        expect(h.batch.binGuard.countUsages('3')[0]?.count).toBe(200000);
      });
      const slip = await averageMs(GUARD_COUNT, () => {
        expect(h.batch.slipGuard.countUsages(slipKey)[0]?.count).toBe(4);
      });
      expect(bin).toBeLessThanOrEqual(GUARD_LIMIT_MS);
      expect(slip).toBeLessThanOrEqual(GUARD_LIMIT_MS);
    });

    it('NFR9.18 書き込み（登録・修正・削除）各 100 回の平均が 200 ミリ秒以内', async () => {
      const targets = plans.slice(0, WRITE_COUNT);
      const lines = [
        { binNumber: 1, settingValue: '100', measuredValue: '99' },
        { binNumber: 3, settingValue: '300', measuredValue: '298', surfaceWaterRate: '3.5' },
      ];
      // 計量対象は、各予定の最初の伝票（伝票No 1）。当日累計バッチ数は、出荷日ごとに別（各予定は別の日）。
      const urlOf = (p: (typeof targets)[number]) =>
        `/api/batches/${p.shipDate}/${p.shipNo}/${p.branchNo}/1/5`;
      const post = await averageMs(WRITE_COUNT, async (i) => {
        const p = targets[i] as (typeof targets)[number];
        const res = await call(h, 'POST', '/api/batches', 'user', {
          shipDate: p.shipDate,
          shipNo: p.shipNo,
          branchNo: p.branchNo,
          slipNo: 1,
          batchNo: 5,
          dailyBatchCount: 999,
          weighTime: '08:30',
          batchVolume: '2',
          lines,
        });
        expect(res.status).toBe(200);
      });
      const put = await averageMs(WRITE_COUNT, async (i) => {
        const res = await call(h, 'PUT', urlOf(targets[i] as (typeof targets)[number]), 'user', {
          dailyBatchCount: 999,
          weighTime: '09:00',
          batchVolume: '3',
          lines,
        });
        expect(res.status).toBe(200);
      });
      const del = await averageMs(WRITE_COUNT, async (i) => {
        const res = await call(h, 'DELETE', urlOf(targets[i] as (typeof targets)[number]), 'user');
        expect(res.status).toBe(200);
      });
      expect(post).toBeLessThanOrEqual(WRITE_LIMIT_MS);
      expect(put).toBeLessThanOrEqual(WRITE_LIMIT_MS);
      expect(del).toBeLessThanOrEqual(WRITE_LIMIT_MS);
    }, 120000);

    it('実行した SQL に、表の全件の走査がない（読み出し・C6・見張り）', async () => {
      executions.length = 0;
      await call(h, 'GET', `/api/batches?shipDate=${busyDay}`, 'user');
      h.batch.reference.listBatchesOfSlips(slipKeys(600));
      h.batch.binGuard.countUsages('3');
      const key = slips[0] as BulkSlip;
      h.batch.slipGuard.countUsages(`${key.shipDate}/${key.shipNo}/${key.branchNo}/${key.slipNo}`);
      const statements = [...executions].filter((e) => /^\s*SELECT/i.test(e.sql));
      expect(statements.length).toBeGreaterThan(0);
      for (const executed of statements) {
        const details = planOf(h.db, executed).filter(
          (d) => d !== 'SCAN CONSTANT ROW' && d !== 'SCAN bins',
        );
        // 日の候補（DISTINCT）は、索引だけを走査する。ビンの数えは、覆い索引。ビンのマスタ（13 行以内）の走査は、全件でよい。
        const covering = details.every((d) => /USING (COVERING )?INDEX|USING PRIMARY KEY/i.test(d));
        expect(covering || !hasFullScan(details), `${executed.sql}\n${details.join('\n')}`).toBe(
          true,
        );
      }
    });
  },
);
