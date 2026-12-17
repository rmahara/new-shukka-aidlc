import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createPlanHarness, resetPlanData, seedBulkPlans } from '../support/harness.ts';
import type { PlanHarness } from '../support/harness.ts';

// NFR9.x: サンプルの規模での時間の目標。HTTP の入口（inject）から、データベースまで通して測る。
// 予定 500 件で、読み出し 200 回の平均 50 ミリ秒以内、書き込み 100 回の平均 200 ミリ秒以内。
// 予定 1 万件でも、一覧・日の候補・getPlans が 1 秒以内。ほかのテストと同時に動かさない（vitest.config.ts の timing の実行）。
const READ_COUNT = 200;
const WRITE_COUNT = 100;
const READ_LIMIT_MS = 50;
const WRITE_LIMIT_MS = 200;
const BULK_LIMIT_MS = 1000;

// カバレッジの計測（v8）は処理を遅くするため、計測付きの実行（npm run check）では測らない。
// 測るときは `npx vitest run --project timing tests/u4/timing`。
const COVERAGE_ON = Boolean(
  (globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } })
    .__vitest_worker__?.config?.coverage?.enabled,
);

let h: PlanHarness;

beforeAll(async () => {
  h = await createPlanHarness({ level: 'silent' });
});

afterAll(async () => {
  await h.app.close();
});

async function averageMs(count: number, run: (i: number) => Promise<void>): Promise<number> {
  const start = performance.now();
  for (let i = 0; i < count; i += 1) await run(i);
  return (performance.now() - start) / count;
}

function dayOf(i: number): string {
  const day = String((i % 28) + 1).padStart(2, '0');
  return `2031-${String((Math.floor(i / 28) % 12) + 1).padStart(2, '0')}-${day}`;
}

describe.skipIf(COVERAGE_ON)('出荷予定の性能（予定 500 件）', () => {
  it('読み出し（日の一覧・日の候補）200 回の平均が 50 ミリ秒以内', async () => {
    seedBulkPlans(h.db, 500);
    const average = await averageMs(READ_COUNT, async (i) => {
      const res =
        i % 2 === 0
          ? await call(h, 'GET', '/api/plans?shipDate=2030-01-02', 'user')
          : await call(h, 'GET', '/api/plans/dates', 'user');
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(READ_LIMIT_MS);
  });

  it('書き込み（登録）100 回の平均が 200 ミリ秒以内', async () => {
    const average = await averageMs(WRITE_COUNT, async (i) => {
      const res = await call(h, 'POST', '/api/plans', 'user', {
        shipDate: dayOf(i),
        contractCode: 'C0001',
        mixNumber: i < 28 ? 'M001' : 'M002',
        plannedQuantity: '10.5',
        startTime: '08:30',
        remarks: 'テスト備考',
      });
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(WRITE_LIMIT_MS);
  });

  it('書き込み（修正）100 回の平均も 200 ミリ秒以内', async () => {
    const average = await averageMs(WRITE_COUNT, async (i) => {
      const res = await call(h, 'PUT', '/api/plans/2031-01-01/1/1', 'user', {
        plannedQuantity: '11.25',
        startTime: '09:00',
        remarks: `テスト${i}`,
      });
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(WRITE_LIMIT_MS);
  });
});

describe.skipIf(COVERAGE_ON)('出荷予定の性能（予定 1 万件）', () => {
  it('日の一覧・日の候補・getPlans（500 件）が、それぞれ 1 秒以内', async () => {
    resetPlanData(h.db);
    const keys = seedBulkPlans(h.db, 10000);
    let start = performance.now();
    const day = await call(h, 'GET', '/api/plans?shipDate=2030-01-02', 'user');
    expect(performance.now() - start).toBeLessThanOrEqual(BULK_LIMIT_MS);
    expect(day.status).toBe(200);

    start = performance.now();
    const dates = await call(h, 'GET', '/api/plans/dates', 'user');
    expect(performance.now() - start).toBeLessThanOrEqual(BULK_LIMIT_MS);
    expect(dates.status).toBe(200);

    start = performance.now();
    const many = h.plan.reference.getPlans(keys.slice(0, 500));
    expect(performance.now() - start).toBeLessThanOrEqual(BULK_LIMIT_MS);
    expect(many.ok).toBe(true);
  });
});
