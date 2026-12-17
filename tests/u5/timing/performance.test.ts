import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { call, createSlipHarness, resetSlipData, seedBulkSlips } from '../support/harness.ts';
import type { SlipHarness } from '../support/harness.ts';
import { hasFullScan, planOf, recordExecutions } from '../../u4/support/explain.ts';

// NFR9.x: サンプルの規模での時間の目標。HTTP の入口（inject）から、データベースまで通して測る。
// 予定 1 万件・伝票 5 万件で、読み出し 200 回の平均 50 ミリ秒以内、書き込み 100 回の平均 200 ミリ秒以内。
// ほかのテストと同時に動かさない（vitest.config.ts の timing の実行）。
const READ_COUNT = 200;
const WRITE_COUNT = 100;
const READ_LIMIT_MS = 50;
const WRITE_LIMIT_MS = 200;

// カバレッジの計測（v8）は処理を遅くするため、計測付きの実行（npm run check）では測らない。
// 測るときは `npx vitest run --project timing tests/u5/timing`。
const COVERAGE_ON = Boolean(
  (globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } })
    .__vitest_worker__?.config?.coverage?.enabled,
);

const DAY = '2030-01-02';
let h: SlipHarness;
let executions: ReturnType<typeof recordExecutions> = [];
let plans: { shipDate: string; shipNo: number; branchNo: number }[] = [];

beforeAll(async () => {
  h = await createSlipHarness({
    level: 'silent',
    prepareDb: (db) => {
      executions = recordExecutions(db);
    },
  });
  resetSlipData(h.db);
  plans = seedBulkSlips(h.db, 10000, 50000);
});

afterAll(async () => {
  await h.app.close();
});

async function averageMs(count: number, run: (i: number) => Promise<void>): Promise<number> {
  const start = performance.now();
  for (let i = 0; i < count; i += 1) await run(i);
  return (performance.now() - start) / count;
}

describe.skipIf(COVERAGE_ON)('出荷実績の性能（予定 1 万件・伝票 5 万件）', () => {
  it('読み出し（日の一覧・日の候補）200 回の平均が 50 ミリ秒以内', async () => {
    const average = await averageMs(READ_COUNT, async (i) => {
      const res =
        i % 2 === 0
          ? await call(h, 'GET', `/api/slips?shipDate=${DAY}`, 'user')
          : await call(h, 'GET', '/api/slips/dates', 'user');
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(READ_LIMIT_MS);
  });

  it('findSlips（1 日・1 か月・出荷No 1 つだけ）200 回の平均が 50 ミリ秒以内', async () => {
    const ranges = [
      { fromDate: DAY, toDate: DAY },
      { fromDate: '2030-01-01', toDate: '2030-01-31' },
      { fromDate: '', toDate: '', fromShipNo: '010', toShipNo: '010' },
    ];
    const average = await averageMs(READ_COUNT, async (i) => {
      const res = h.slip.reference.findSlips(ranges[i % ranges.length]!);
      expect(res.ok).toBe(true);
    });
    expect(average).toBeLessThanOrEqual(READ_LIMIT_MS);
  });

  it('書き込み（登録）100 回の平均が 200 ミリ秒以内', async () => {
    const average = await averageMs(WRITE_COUNT, async (i) => {
      const plan = plans[i]!;
      const res = await call(h, 'POST', '/api/slips', 'user', {
        ...plan,
        vehicleNumber: 'TEST-01',
        quantity: '4.5',
        departureTime: '08:30',
      });
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(WRITE_LIMIT_MS);
  });

  it('書き込み（修正・削除）各 100 回の平均も 200 ミリ秒以内', async () => {
    const put = await averageMs(WRITE_COUNT, async (i) => {
      const plan = plans[i]!;
      const res = await call(
        h,
        'PUT',
        `/api/slips/${plan.shipDate}/${plan.shipNo}/${plan.branchNo}/1`,
        'user',
        { vehicleNumber: `TEST-${i}`, quantity: '5.25', departureTime: '09:00' },
      );
      expect(res.status).toBe(200);
    });
    expect(put).toBeLessThanOrEqual(WRITE_LIMIT_MS);
    const del = await averageMs(WRITE_COUNT, async (i) => {
      const plan = plans[i]!;
      const res = await call(
        h,
        'DELETE',
        `/api/slips/${plan.shipDate}/${plan.shipNo}/${plan.branchNo}/1`,
        'user',
      );
      expect(res.status).toBe(200);
    });
    expect(del).toBeLessThanOrEqual(WRITE_LIMIT_MS);
  });

  it('実行した SQL に、表の全件の走査がない（読み出し・findSlips・登録）', async () => {
    executions.length = 0;
    await call(h, 'GET', `/api/slips?shipDate=${DAY}`, 'user');
    await call(h, 'GET', '/api/slips/dates', 'user');
    h.slip.reference.findSlips({ fromDate: DAY, toDate: DAY });
    h.slip.reference.findSlips({ fromDate: '', toDate: '', fromShipNo: '010', toShipNo: '010' });
    await call(h, 'POST', '/api/slips', 'user', {
      ...plans[500]!,
      vehicleNumber: 'TEST-01',
      quantity: '4',
      departureTime: '08:30',
    });
    const selects = [...executions].filter((e) => /^\s*(SELECT|UPDATE|DELETE|INSERT)/i.test(e.sql));
    expect(selects.length).toBeGreaterThan(0);
    for (const executed of selects) {
      if (/^\s*INSERT/i.test(executed.sql)) continue;
      const details = planOf(h.db, executed);
      // 日の候補は、索引だけを走査する（表そのものは読まない）。
      const covering = details.every((d) => /USING (COVERING )?INDEX|USING PRIMARY KEY/i.test(d));
      expect(covering || !hasFullScan(details), `${executed.sql}\n${details.join('\n')}`).toBe(
        true,
      );
    }
  });
});
