import { describe, expect, it } from 'vitest';
import {
  countRows,
  createPlanOrThrow,
  insertInstructionValue,
  setupPlan,
} from '../support/harness.ts';

// BR35.1・BR36.1・BR36.2: 参照（C4）と画面の一覧。読むだけ。
const KEY = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 };

describe('BR36.1 getPlan・listPlansByDate・listPlanDates・getPlans', () => {
  it('getPlan: 予定と指示値の行を返す。指示値のないビンは、行を返さない（計画値に置き換えるのは計算する側）', () => {
    const s = setupPlan();
    createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, KEY, 4, '295');
    insertInstructionValue(s.db, KEY, 3, '337.5');
    const result = s.plan.reference.getPlan(KEY);
    expect(result.value?.plan).toMatchObject({ ...KEY, plannedQuantity: '12.50' });
    expect(result.value?.values).toEqual([
      { binNumber: 3, instructionValue: '337.5' },
      { binNumber: 4, instructionValue: '295' },
    ]);
    const bare = createPlanOrThrow(s.plan, { shipDate: '2026-12-02' });
    expect(s.plan.reference.getPlan(bare).value?.values).toEqual([]);
  });

  it('getPlan: ないキーは not_found', () => {
    const s = setupPlan();
    const result = s.plan.reference.getPlan(KEY);
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.kind).toBe('not_found');
  });

  it('listPlansByDate: 出荷No・枝番の順。listPlanDates: 新しい順', () => {
    const s = setupPlan();
    createPlanOrThrow(s.plan, { contractCode: 'C0002' }); // 001-01
    createPlanOrThrow(s.plan); // 002-01
    createPlanOrThrow(s.plan, { contractCode: 'C0002', mixNumber: 'M002' }); // 001-02
    createPlanOrThrow(s.plan, { shipDate: '2026-12-09' });
    expect(
      s.plan.reference.listPlansByDate('2026-12-01').value?.map((p) => [p.shipNo, p.branchNo]),
    ).toEqual([
      [1, 1],
      [1, 2],
      [2, 1],
    ]);
    expect(s.plan.reference.listPlanDates().value).toEqual(['2026-12-09', '2026-12-01']);
    expect(s.plan.reference.listPlansByDate('2030-01-01').value).toEqual([]);
  });

  it('getPlans: 見つからないキーは、エラーにせず、結果に含めない。指示値もキーごとにまとまる', () => {
    const s = setupPlan();
    const a = createPlanOrThrow(s.plan);
    const b = createPlanOrThrow(s.plan, { contractCode: 'C0002' });
    insertInstructionValue(s.db, b, 3, '10');
    const result = s.plan.reference.getPlans([b, { ...a, shipNo: 99 }, a]);
    expect(result.ok).toBe(true);
    expect(result.value?.map((p) => [p.plan.shipNo, p.values.length])).toEqual([
      [1, 0],
      [2, 1],
    ]);
  });

  it('参照は何も変更しない（行の数が同じ）', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '10');
    const before = [countRows(s.db, 'plans'), countRows(s.db, 'instruction_values')];
    s.plan.reference.getPlan(key);
    s.plan.reference.getPlans([key]);
    s.plan.reference.listForScreen();
    s.plan.reference.listPlanDates();
    expect([countRows(s.db, 'plans'), countRows(s.db, 'instruction_values')]).toEqual(before);
  });
});

describe('BR35.1 画面の一覧と表示日の既定（today() を差し替える）', () => {
  const withToday = (today: string) => setupPlan({ hooks: { today: () => today } });

  it('今日の予定があれば今日の一覧', () => {
    const s = withToday('2026-12-05');
    createPlanOrThrow(s.plan, { shipDate: '2026-12-09' });
    createPlanOrThrow(s.plan, { shipDate: '2026-12-05' });
    expect(s.plan.reference.listForScreen().value?.shipDate).toBe('2026-12-05');
  });

  it('今日の予定がなければ、一番新しい日（今日より新しい日も含む）', () => {
    const s = withToday('2026-12-05');
    createPlanOrThrow(s.plan, { shipDate: '2026-12-01' });
    createPlanOrThrow(s.plan, { shipDate: '2026-12-09' });
    expect(s.plan.reference.listForScreen().value?.shipDate).toBe('2026-12-09');
  });

  it('予定が 1 件もなければ、日は null で一覧は空', () => {
    const s = withToday('2026-12-05');
    expect(s.plan.reference.listForScreen().value).toEqual({ shipDate: null, plans: [] });
  });

  it('日を指定すれば、その日（予定がなくても、その日の空の一覧）', () => {
    const s = withToday('2026-12-05');
    createPlanOrThrow(s.plan, { shipDate: '2026-12-09' });
    expect(s.plan.reference.listForScreen('2026-12-09').value?.plans).toHaveLength(1);
    expect(s.plan.reference.listForScreen('2026-12-10').value).toEqual({
      shipDate: '2026-12-10',
      plans: [],
    });
  });

  it('行には、契約の施工者名・現場名と、配合の呼び方が付く', () => {
    const s = withToday('2026-12-01');
    createPlanOrThrow(s.plan);
    const row = s.plan.reference.listForScreen().value?.plans[0];
    expect(row).toMatchObject({
      contractCode: 'C0001',
      contractorName: 'テスト施工',
      siteName: 'テスト現場C0001',
      mixName: 'テスト配合 A',
    });
  });

  it('既定の today は、この PC の現地の日付（yyyy-MM-dd）', async () => {
    const { localToday } = await import('../../../src/server/plan/today.ts');
    expect(localToday()).toMatch(/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
  });
});
