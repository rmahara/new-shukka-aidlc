import { describe, expect, it } from 'vitest';
import { formatPlanKey, parsePlanKey } from '../../../src/server/plan/index.ts';
import { createPlanUsagePort } from '../../../src/server/plan/index.ts';
import { PlanStore } from '../../../src/server/plan/planStore.ts';
import { StoreError } from '../../../src/server/master/index.ts';
import { hasFullScan, planOf, recordExecutions } from '../support/explain.ts';
import {
  createPlanOrThrow,
  insertInstructionValue,
  seedBulkPlans,
  setupPlan,
} from '../support/harness.ts';
import { countExecutions } from '../support/queryCounter.ts';
import { testPlanGuard } from '../support/testGuard.ts';

// Step 6: ストア・予定のキー・口（NFR7.20・NFR9.7・NFR9.8・NFR8.37）。

const KEY = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 };

describe('PlanStore: 保存・読み出し・更新・削除', () => {
  it('挿入した予定を、キーで読める。指示値は、ビン番号順', () => {
    const s = setupPlan();
    const store = new PlanStore(s.db);
    store.insert({
      ...KEY,
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '12.50',
      startTime: '08:30',
      remarks: 'テスト備考',
    });
    insertInstructionValue(s.db, KEY, 4, '295');
    insertInstructionValue(s.db, KEY, 3, '337');
    expect(store.get(KEY)).toMatchObject({ plannedQuantity: '12.50', remarks: 'テスト備考' });
    expect(store.getValues(KEY)).toEqual([
      { binNumber: 3, instructionValue: '337' },
      { binNumber: 4, instructionValue: '295' },
    ]);
    expect(store.get({ ...KEY, branchNo: 2 })).toBeUndefined();
  });

  it('更新は 3 項目だけで、更新した行の数を返す（対象がなければ 0）', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan);
    const store = new PlanStore(s.db);
    expect(store.update(key, { plannedQuantity: '1.00', startTime: '09:00', remarks: '' })).toBe(1);
    expect(store.get(key)).toMatchObject({
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '1.00',
      startTime: '09:00',
    });
    expect(
      store.update(
        { ...key, shipNo: 9 },
        { plannedQuantity: '1.00', startTime: '09:00', remarks: '' },
      ),
    ).toBe(0);
  });

  it('削除は、指示値と予定の別々の文。対象がなければ 0 行', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '337');
    const store = new PlanStore(s.db);
    expect(store.deleteValues(key)).toBe(1);
    expect(store.deletePlan(key)).toBe(1);
    expect(store.deletePlan(key)).toBe(0);
  });

  it('一意の制約への違反は、duplicate の印のついた StoreError になる（値を含まない）', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan, { remarks: '秘密の備考' });
    const store = new PlanStore(s.db);
    const plan = {
      ...key,
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '1.00',
      startTime: '08:00',
      remarks: '秘密の備考',
    };
    try {
      store.insert(plan);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(StoreError);
      expect((error as StoreError).code).toBe('duplicate');
      expect((error as StoreError).message).not.toContain('秘密の備考');
    }
  });

  it('採番の読み出し: 契約ごとの最小の出荷No・出荷日の最大・枝番の最大。なければ null', () => {
    const s = setupPlan();
    const store = new PlanStore(s.db);
    expect(store.maxShipNo('2026-12-01')).toBeNull();
    expect(store.contractShipNo('2026-12-01', 'C0001')).toBeNull();
    expect(store.maxBranchNo('2026-12-01', 1)).toBeNull();
    createPlanOrThrow(s.plan); // 001-01
    createPlanOrThrow(s.plan, { mixNumber: 'M002' }); // 001-02
    createPlanOrThrow(s.plan, { contractCode: 'C0002' }); // 002-01
    expect(store.maxShipNo('2026-12-01')).toBe(2);
    expect(store.contractShipNo('2026-12-01', 'c0001')).toBe(1);
    expect(store.maxBranchNo('2026-12-01', 1)).toBe(2);
  });

  it('重複の確認は、契約・配合の大文字小文字を区別しない', () => {
    const s = setupPlan();
    const key = createPlanOrThrow(s.plan);
    const store = new PlanStore(s.db);
    expect(store.findDuplicate('2026-12-01', 'c0001', 'm001')).toEqual(key);
    expect(store.findDuplicate('2026-12-02', 'C0001', 'M001')).toBeUndefined();
  });

  it('一覧は出荷日で絞り、出荷No・枝番の数値の順（10 は 2 より後）。日の候補は新しい順', () => {
    const s = setupPlan();
    const store = new PlanStore(s.db);
    const rows: [number, number, string, string][] = [
      [10, 1, 'C0001', 'M001'],
      [2, 1, 'C0002', 'M001'],
      [2, 2, 'C0002', 'M002'],
    ];
    for (const [no, branch, contract, mix] of rows) {
      s.db
        .prepare("INSERT INTO plans VALUES ('2026-12-01', ?, ?, ?, ?, '1.00', '08:00', '')")
        .run(no, branch, contract, mix);
    }
    expect(store.listByDate('2026-12-01').map((p) => [p.shipNo, p.branchNo])).toEqual([
      [2, 1],
      [2, 2],
      [10, 1],
    ]);
    createPlanOrThrow(s.plan, { shipDate: '2026-12-05' });
    createPlanOrThrow(s.plan, { shipDate: '2026-11-30' });
    expect(store.listDates()).toEqual(['2026-12-05', '2026-12-01', '2026-11-30']);
  });
});

describe('getMany: 行値の IN と 500 件の分割（NFR9.7）', () => {
  it('501 件を読むと、予定・指示値とも 2 回ずつ（計 4 回）。全件が返る', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupPlan({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    const keys = seedBulkPlans(s.db, 501);
    insertInstructionValue(s.db, keys[0]!, 3, '337');
    counter.run.reset();
    const result = s.plan.reference.getPlans(keys);
    expect(result.value).toHaveLength(501);
    expect(counter.run.count()).toBe(4);
    const first = result.value?.find((p) => formatPlanKey(p.plan) === formatPlanKey(keys[0]!));
    expect(first?.values).toEqual([{ binNumber: 3, instructionValue: '337' }]);
  });

  it('500 件以下なら 2 回。キーが 0 件なら読まない', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupPlan({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    const keys = seedBulkPlans(s.db, 40);
    counter.run.reset();
    expect(s.plan.reference.getPlans(keys).value).toHaveLength(40);
    expect(counter.run.count()).toBe(2);
    counter.run.reset();
    expect(s.plan.reference.getPlans([]).value).toEqual([]);
    expect(counter.run.count()).toBe(0);
  });

  it('画面の一覧の問い合わせは 4 回以内（予定 1 + u3 の 3 回）。予定が 300 件でも変わらない', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupPlan({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    seedBulkPlans(s.db, 300);
    counter.run.reset();
    const list = s.plan.reference.listForScreen('2030-01-01');
    expect(list.value?.plans.length).toBeGreaterThan(0);
    expect(counter.run.count()).toBeLessThanOrEqual(4);
  });
});

describe('実行計画に全件の走査がない（NFR7.20。予定 1 万件）', () => {
  it('一覧・日の候補・採番・重複・見張り・getPlans・指示値', () => {
    let log: ReturnType<typeof recordExecutions> = [];
    const s = setupPlan({
      prepareDb: (db) => {
        log = recordExecutions(db);
      },
    });
    const keys = seedBulkPlans(s.db, 10000);
    insertInstructionValue(s.db, keys[0]!, 3, '337');
    log.length = 0;
    s.plan.reference.listForScreen('2030-01-01');
    s.plan.reference.listPlanDates();
    s.plan.reference.getPlan(keys[0]!);
    s.plan.reference.getPlans(keys.slice(0, 20));
    s.plan.plans.create({
      shipDate: '2030-01-01',
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '1',
      startTime: '08:00',
    });
    for (const kind of ['Contract', 'Mix', 'Bin'] as const) {
      s.guard.usage(kind, kind === 'Bin' ? '3' : kind === 'Mix' ? 'M001' : 'K001');
    }
    const executed = log.filter((e) => /\b(plans|instruction_values)\b/.test(e.sql));
    expect(executed.length).toBeGreaterThan(8);
    const copy = [...executed];
    for (const e of copy) {
      const details = planOf(s.db, e);
      expect(hasFullScan(details), `${e.sql}\n${details.join('\n')}`).toBe(false);
    }
  });
});

describe('planKey（BR34.3）', () => {
  it('作る関数と読む関数は往復する（0 埋めしない）', () => {
    expect(formatPlanKey(KEY)).toBe('2026-12-01/1/1');
    expect(parsePlanKey('2026-12-01/1/1')).toEqual(KEY);
    expect(
      parsePlanKey(formatPlanKey({ shipDate: '2099-12-31', shipNo: 999, branchNo: 99 })),
    ).toEqual({
      shipDate: '2099-12-31',
      shipNo: 999,
      branchNo: 99,
    });
  });

  it.each([
    '',
    'x',
    '2026-12-01/001/01x',
    '2026-12-01/1',
    '2026-13-01/1/1',
    '2026-02-30/1/1',
    '1999-12-01/1/1',
    '2026-12-01/0/1',
    '2026-12-01/1/100',
    '2026-12-01/1000/1',
    '2026-12-01/-1/1',
  ])('解析できない文字 %j は null（例外にしない）', (text) => {
    expect(parsePlanKey(text)).toBeNull();
  });

  it('うるう年の 2 月 29 日は読める', () => {
    expect(parsePlanKey('2028-02-29/1/1')).not.toBeNull();
    expect(parsePlanKey('2027-02-29/1/1')).toBeNull();
  });
});

describe('PlanUsagePort: 登録・足し合わせ（BR34.3）', () => {
  it('見張りがなければ 0 件（空）で、登録者も空', () => {
    const port = createPlanUsagePort();
    expect(port.usage('2026-12-01/1/1')).toEqual([]);
    expect(port.usageMany(['2026-12-01/1/1'])).toEqual([]);
    expect(port.registrants()).toEqual([]);
  });

  it('複数の見張りの件数を足し合わせ、0 件の種類を除く', () => {
    const s = setupPlan({ seed: false });
    const a = testPlanGuard(s.db, () => 2, 'u5');
    const b = testPlanGuard(s.db, () => 3, 'u5b');
    const zero = testPlanGuard(s.db, () => 0, 'u5c');
    const port = createPlanUsagePort();
    port.register(a.guard);
    port.register(b.guard);
    port.register(zero.guard);
    expect(port.registrants()).toEqual(['u5', 'u5b', 'u5c']);
    expect(port.usage('2026-12-01/1/1')).toEqual([{ usedBy: '出荷実績', count: 5 }]);
    expect(port.usageMany(['2026-12-01/1/1', '2026-12-01/2/1'])).toEqual([
      { usedBy: '出荷実績', count: 10 },
    ]);
  });

  it('キーの一覧が空なら、見張りを呼ばない', () => {
    const s = setupPlan({ seed: false });
    const handle = testPlanGuard(s.db, () => 1);
    const port = createPlanUsagePort();
    port.register(handle.guard);
    expect(port.usageMany([])).toEqual([]);
    expect(handle.calls).toEqual([]);
  });
});
