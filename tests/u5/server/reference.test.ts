import { describe, expect, it } from 'vitest';
import { createSlipModule, createSlipUsagePort } from '../../../src/server/slip/index.ts';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import { countExecutions } from '../../u4/support/queryCounter.ts';
import { countRows, createSlipOrThrow, seedBulkSlips, setupSlip } from '../support/harness.ts';

// BR44.1・BR46.1: 伝票の参照（C5）と、画面の一覧。

const counterOf = () => ({ run: undefined as unknown as ReturnType<typeof countExecutions> });

describe('BR46.1 C5 の参照', () => {
  it('getSlip: キーで 1 件。なければ not_found', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    expect(s.slip.reference.getSlip(key).value).toMatchObject({ ...key, vehicleNumber: 'TEST-01' });
    const missing = s.slip.reference.getSlip({ ...key, slipNo: 9 });
    expect(missing.errors[0]?.kind).toBe('not_found');
  });

  it('listSlipsByDate・listSlipDates: 並びは発時刻順、日は新しい順。なくても空の一覧', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { shipDate: '2026-12-03' });
    createSlipOrThrow(s.slip, { departureTime: '10:00' });
    createSlipOrThrow(s.slip, { departureTime: '09:00' });
    createSlipOrThrow(s.slip, { shipDate: '2026-12-03' });
    expect(
      s.slip.reference.listSlipsByDate('2026-12-01').value?.map((r) => r.departureTime),
    ).toEqual(['09:00', '10:00']);
    expect(s.slip.reference.listSlipDates().value).toEqual(['2026-12-03', '2026-12-01']);
    expect(s.slip.reference.listSlipsByDate('2026-12-09').value).toEqual([]);
  });

  it('listSlipsOfPlan: 1 つの予定の伝票を、発時刻・伝票No の順。ない予定は空', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { mixNumber: 'M002' });
    createSlipOrThrow(s.slip, { departureTime: '10:00' });
    createSlipOrThrow(s.slip, { departureTime: '09:00' });
    createSlipOrThrow(s.slip, { branchNo: 2 });
    const plan = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 };
    expect(s.slip.reference.listSlipsOfPlan(plan).value?.map((r) => r.slipNo)).toEqual([2, 1]);
    expect(s.slip.reference.listSlipsOfPlan({ ...plan, shipNo: 9 }).value).toEqual([]);
  });

  it('参照の前後で、データは変わらない', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    const before = ['slips', 'plans'].map((t) => countRows(s.db, t));
    s.slip.reference.getSlip(key);
    s.slip.reference.listSlipsByDate('2026-12-01');
    s.slip.reference.listSlipDates();
    s.slip.reference.findSlips({});
    s.slip.reference.listForScreen();
    expect(['slips', 'plans'].map((t) => countRows(s.db, t))).toEqual(before);
  });
});

describe('BR46.1 findSlips の範囲（両端を含む）', () => {
  function seeded() {
    const s = setupSlip();
    // 出荷日 12-01 / 12-02 / 12-03、それぞれ出荷No 1・2（枝番 1）。伝票は出荷No ごとに 2 件。
    for (const date of ['2026-12-01', '2026-12-02', '2026-12-03']) {
      createPlanOrThrow(s.plan, { shipDate: date, contractCode: 'C0001' });
      createPlanOrThrow(s.plan, { shipDate: date, contractCode: 'C0002' });
      for (const shipNo of [1, 2]) {
        createSlipOrThrow(s.slip, { shipDate: date, shipNo });
        createSlipOrThrow(s.slip, { shipDate: date, shipNo });
      }
    }
    return s;
  }
  const ids = (s: ReturnType<typeof seeded>, range: Record<string, string>) =>
    s.slip.reference
      .findSlips(range)
      .value?.map((r) => `${r.shipDate.slice(8)}/${r.shipNo}/${r.slipNo}`);

  it('範囲なしなら全件（出荷日・出荷No・枝番・伝票No の順）', () => {
    const s = seeded();
    expect(ids(s, {})).toHaveLength(12);
    expect(ids(s, {})?.slice(0, 5)).toEqual(['01/1/1', '01/1/2', '01/2/1', '01/2/2', '02/1/1']);
  });

  it('出荷日の範囲は両端を含む', () => {
    const s = seeded();
    expect(ids(s, { fromDate: '2026-12-02', toDate: '2026-12-02' })).toHaveLength(4);
    expect(ids(s, { fromDate: '2026-12-02' })).toHaveLength(8);
    expect(ids(s, { toDate: '2026-12-01' })).toHaveLength(4);
  });

  it('出荷No の端: 出荷No だけなら、from は最小・to は最大まで含む', () => {
    const s = seeded();
    expect(ids(s, { fromShipNo: '002', toShipNo: '002' })).toHaveLength(6);
    expect(ids(s, { toShipNo: '001' })).toHaveLength(6);
    expect(
      ids(s, {
        fromDate: '2026-12-01',
        toDate: '2026-12-01',
        fromShipNo: '001-01-02',
        toShipNo: '002-01-01',
      }),
    ).toEqual(['01/1/2', '01/2/1']);
  });

  it('枝番までの端は、伝票No の全部を含む', () => {
    const s = seeded();
    expect(
      ids(s, {
        fromDate: '2026-12-01',
        toDate: '2026-12-01',
        fromShipNo: '001-01',
        toShipNo: '001-01',
      }),
    ).toEqual(['01/1/1', '01/1/2']);
  });

  it('日付を絞らず、1 つの出荷No だけ（001-01-01 の端）', () => {
    const s = seeded();
    expect(ids(s, { fromShipNo: '001-01-01', toShipNo: '001-01-01' })).toEqual([
      '01/1/1',
      '02/1/1',
      '03/1/1',
    ]);
  });

  it.each([
    [{ fromDate: '2026-13-01' }, '出荷日の範囲'],
    [{ toDate: 'abc' }, '出荷日の範囲'],
    [{ fromShipNo: '1000' }, '出荷No の範囲'],
    [{ toShipNo: '001-100' }, '出荷No の範囲'],
    [{ fromShipNo: '001-01-1000' }, '出荷No の範囲'],
    [{ fromShipNo: 'abc' }, '出荷No の範囲'],
    [{ fromShipNo: '000' }, '出荷No の範囲'],
  ])('形が正しくない範囲 %j は invalid_input', (range, text) => {
    const s = seeded();
    const result = s.slip.reference.findSlips(range);
    expect(result.errors[0]?.kind).toBe('invalid_input');
    expect(result.errors[0]?.message).toContain(text);
  });
});

describe('BR44.1 画面の一覧と表示日', () => {
  const dateOf = (s: ReturnType<typeof setupSlip>, today: string, requested?: string) => {
    const ref = createSlipModule(s.db, s.master, s.plan, createSlipUsagePort(), {
      today: () => today,
    }).reference;
    return ref.listForScreen(requested).value;
  };

  it('出荷日を省略すると、伝票がある最新の日（今日の伝票がなくても）', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { shipDate: '2026-12-03' });
    createSlipOrThrow(s.slip);
    createSlipOrThrow(s.slip, { shipDate: '2026-12-03' });
    expect(dateOf(s, '2026-12-09')?.shipDate).toBe('2026-12-03');
  });

  it('伝票が 1 件もなければ今日（一覧は空）', () => {
    const s = setupSlip();
    expect(dateOf(s, '2026-12-09')).toEqual({ shipDate: '2026-12-09', slips: [] });
  });

  it('出荷日を指定すれば、その日（なければ空）', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    createSlipOrThrow(s.slip);
    expect(dateOf(s, '2026-12-09', '2026-12-01')?.slips).toHaveLength(1);
    expect(dateOf(s, '2026-12-09', '2026-12-02')).toEqual({ shipDate: '2026-12-02', slips: [] });
  });

  it('行に、施工者名・現場名・配合の呼び方が足される', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    createSlipOrThrow(s.slip);
    expect(dateOf(s, '2026-12-01')?.slips[0]).toMatchObject({
      contractorName: 'テスト施工',
      siteName: 'テスト現場C0001',
      mixName: 'テスト配合 A',
      quantity: '4.00',
    });
  });

  it('問い合わせの回数: 出荷日を指定したとき 4 回以内、省略したとき 5 回以内。伝票の件数によらない', () => {
    const counter = counterOf();
    const s = setupSlip({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    seedBulkSlips(s.db, 300, 600);
    counter.run.reset();
    s.slip.reference.listForScreen('2030-01-02');
    expect(counter.run.count()).toBeLessThanOrEqual(4);
    counter.run.reset();
    s.slip.reference.listForScreen();
    expect(counter.run.count()).toBeLessThanOrEqual(5);
    // 伝票が 1 件もないとき
    s.db.exec('DELETE FROM slips');
    counter.run.reset();
    s.slip.reference.listForScreen();
    expect(counter.run.count()).toBeLessThanOrEqual(5);
  });
});
