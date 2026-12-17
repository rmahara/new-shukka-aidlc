import { describe, expect, it } from 'vitest';
import { countExecutions } from '../../u4/support/queryCounter.ts';
import { createReportHarness, get } from '../support/harness.ts';
import type { ReportHarness } from '../support/harness.ts';
import { prepareBins, seedReportData } from '../support/seedReportData.ts';

// NFR9.22: データベースへの問い合わせの回数は、伝票の件数によらない（BR60.3）。

const WEIGH = (extra = '') =>
  `/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2099-12-31${extra}`;

async function harness(): Promise<{ h: ReportHarness; count: () => number; reset: () => void }> {
  let counter: ReturnType<typeof countExecutions> | undefined;
  const h = await createReportHarness({
    level: 'silent',
    prepareDb: (db) => {
      counter = countExecutions(db);
    },
  });
  prepareBins(h.db);
  return { h, count: () => counter?.count() ?? -1, reset: () => counter?.reset() };
}

async function countFor(slips: number): Promise<number> {
  const { h, count, reset } = await harness();
  seedReportData(h.db, { slipCount: slips, batchesFor: () => 2 });
  reset();
  const r = await get(h, WEIGH());
  expect(r.status).toBe(200);
  expect(r.body.value.slipCount).toBe(slips);
  return count();
}

describe('単位量計量印字記録の問い合わせの回数', () => {
  it('伝票 1 件・36 件・500 件で、同じ回数。11 回以内', async () => {
    const counts = [await countFor(1), await countFor(36), await countFor(500)];
    expect(counts[0]).toBeLessThanOrEqual(11);
    expect(new Set(counts).size).toBe(1);
  });

  it('入力の誤りは 0 回。0 件は 1 回（伝票だけ読む）', async () => {
    const { h, count, reset } = await harness();
    reset();
    await get(h, '/api/reports/unit-weighing?shipDateFrom=x&shipDateTo=y');
    expect(count()).toBe(0);
    reset();
    await get(h, WEIGH());
    expect(count()).toBe(1);
  });

  it('上限超え: 伝票 501 件は 1 回、バッチ 2001 件は 3 回以内', async () => {
    const a = await harness();
    seedReportData(a.h.db, { slipCount: 501, batchesFor: () => 0 });
    a.reset();
    const over = await get(a.h, WEIGH());
    expect(over.status).toBe(400);
    expect(a.count()).toBe(1);

    const b = await harness();
    seedReportData(b.h.db, { slipCount: 500, batchesFor: (i) => (i === 0 ? 5 : 4) });
    // 500 × 4 + 1 = 2001 バッチ
    b.reset();
    const batches = await get(b.h, WEIGH());
    expect(batches.status).toBe(400);
    expect(batches.body.errors[0].message).toContain('2000 件を超えています');
    expect(b.count()).toBeLessThanOrEqual(3);
  });

  it('伝票 500 件・バッチ 2000 件ちょうどは成功する', async () => {
    const { h } = await harness();
    seedReportData(h.db, { slipCount: 500, batchesFor: () => 4 });
    const r = await get(h, WEIGH());
    expect(r.status).toBe(200);
    expect(r.body.value.slipCount).toBe(500);
  });
});

describe('納入書の問い合わせの回数', () => {
  async function noteCount(planSlips: number): Promise<number> {
    const { h, count, reset } = await harness();
    seedReportData(h.db, { slipCount: 1, batchesFor: () => 0 });
    for (let slipNo = 2; slipNo <= planSlips; slipNo += 1) {
      h.db
        .prepare(
          "INSERT INTO slips (ship_date, ship_no, branch_no, slip_no, contract_code, mix_number, daily_slip_count, vehicle_number, quantity, departure_time) VALUES ('2026-12-01', 1, 1, ?, 'C0001', 'M001', ?, 'TEST-01', '1.00', '09:00')",
        )
        .run(slipNo, slipNo);
    }
    reset();
    const r = await get(h, '/api/reports/delivery-note/2026-12-01/1/1/1');
    expect(r.status).toBe(200);
    return count();
  }

  it('同じ予定の伝票が 1 件でも 50 件でも、同じ回数。7 回以内', async () => {
    const one = await noteCount(1);
    const fifty = await noteCount(50);
    expect(one).toBeLessThanOrEqual(7);
    expect(fifty).toBe(one);
  });

  it('伝票がなければ 1 回。宛先の形の誤りは 0 回', async () => {
    const { h, count, reset } = await harness();
    reset();
    await get(h, '/api/reports/delivery-note/2026-12-01/1/1/1');
    expect(count()).toBe(1);
    reset();
    await get(h, '/api/reports/delivery-note/2026-02-30/1/1/1');
    expect(count()).toBe(0);
  });
});
