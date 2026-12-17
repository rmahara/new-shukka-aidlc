import { describe, expect, it } from 'vitest';
import { fail, ok } from '../../../src/shared/result.ts';
import { createLogger } from '../../../src/server/logger.ts';
import { StoreError } from '../../../src/server/master/index.ts';
import {
  createSlipUsagePort,
  formatSlipKey,
  parseSlipKey,
} from '../../../src/server/slip/index.ts';
import { slipWriteTransaction } from '../../../src/server/slip/slipTransaction.ts';
import { SlipStore } from '../../../src/server/slip/slipStore.ts';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import { hasFullScan, planOf, recordExecutions } from '../../u4/support/explain.ts';
import { countExecutions } from '../../u4/support/queryCounter.ts';
import {
  createPlanWithSlips,
  createSlipOrThrow,
  seedBulkSlips,
  setupSlip,
} from '../support/harness.ts';
import { testSlipGuard } from '../support/testGuard.ts';

// Step 6: ストア・伝票のキー・口・変換の包み。

const slip = (overrides: Partial<Record<string, unknown>> = {}) => ({
  shipDate: '2026-12-01',
  shipNo: 1,
  branchNo: 1,
  slipNo: 1,
  contractCode: 'C0001',
  mixNumber: 'M001',
  dailySlipCount: 1,
  vehicleNumber: 'TEST-01',
  quantity: '4.00',
  departureTime: '08:30',
  ...overrides,
});

describe('保存・読み出し・更新・削除', () => {
  it('挿入して、キーで読み出せる。なければ undefined', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    const store = new SlipStore(s.db);
    store.insert(slip());
    expect(store.get({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1 })).toEqual(
      slip(),
    );
    expect(
      store.get({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 2 }),
    ).toBeUndefined();
  });

  it('更新は 3 項目だけを変える。更新した行の数を返す', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    const store = new SlipStore(s.db);
    store.insert(slip());
    const key = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1 };
    expect(
      store.update(key, { vehicleNumber: 'TEST-02', quantity: '5.50', departureTime: '09:00' }),
    ).toBe(1);
    expect(store.get(key)).toEqual(
      slip({ vehicleNumber: 'TEST-02', quantity: '5.50', departureTime: '09:00' }),
    );
    expect(
      store.update(
        { ...key, slipNo: 9 },
        { vehicleNumber: 'X', quantity: '1.00', departureTime: '01:00' },
      ),
    ).toBe(0);
  });

  it('削除は、行の数を返す。ほかの行は残る', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    const store = new SlipStore(s.db);
    store.insert(slip());
    store.insert(slip({ slipNo: 2, dailySlipCount: 2 }));
    expect(store.delete({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1 })).toBe(1);
    expect(store.listByDate('2026-12-01').map((r) => r.slipNo)).toEqual([2]);
  });

  it('CHECK の違反は、StoreError（constraint）に包まれ、元の message を引き継がない', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    const store = new SlipStore(s.db);
    expect(() => store.insert(slip({ vehicleNumber: '秘密の車番ABCDEFGHI' }))).toThrow(StoreError);
    try {
      store.insert(slip({ vehicleNumber: '秘密の車番ABCDEFGHI' }));
    } catch (error) {
      expect((error as Error).message).toBe('データの保存に失敗しました');
    }
  });
});

describe('一覧の並び順（BR44.1）', () => {
  it('発時刻・出荷No・枝番・伝票No の順（出荷No が 10 以上のとき数値の順）', () => {
    const s = setupSlip();
    const store = new SlipStore(s.db);
    const plans = [
      { shipNo: 2, branchNo: 1, contract: 'C0001', mix: 'M001' },
      { shipNo: 10, branchNo: 1, contract: 'C0002', mix: 'M001' },
      { shipNo: 3, branchNo: 1, contract: 'C0003', mix: 'M001' },
    ];
    for (const p of plans) {
      s.db
        .prepare("INSERT INTO plans VALUES ('2026-12-01', ?, ?, ?, ?, '1.00', '08:00', '')")
        .run(p.shipNo, p.branchNo, p.contract, p.mix);
    }
    let daily = 0;
    const add = (shipNo: number, slipNo: number, time: string, contract: string) => {
      daily += 1;
      store.insert(
        slip({
          shipNo,
          slipNo,
          departureTime: time,
          dailySlipCount: daily,
          contractCode: contract,
        }),
      );
    };
    add(10, 1, '08:00', 'C0002');
    add(2, 2, '08:00', 'C0001');
    add(2, 1, '08:00', 'C0001');
    add(3, 1, '07:30', 'C0003');
    add(10, 2, '10:00', 'C0002');
    expect(
      store.listByDate('2026-12-01').map((r) => [r.departureTime, r.shipNo, r.slipNo]),
    ).toEqual([
      ['07:30', 3, 1],
      ['08:00', 2, 1],
      ['08:00', 2, 2],
      ['08:00', 10, 1],
      ['10:00', 10, 2],
    ]);
  });

  it('日の候補は新しい順。予定ごとの一覧は、発時刻・伝票No の順', () => {
    const s = setupSlip();
    const store = new SlipStore(s.db);
    createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { shipDate: '2026-12-03' });
    store.insert(slip({ slipNo: 1, dailySlipCount: 1, departureTime: '10:00' }));
    store.insert(slip({ slipNo: 2, dailySlipCount: 2, departureTime: '09:00' }));
    store.insert(slip({ shipDate: '2026-12-03' }));
    expect(store.listDates()).toEqual(['2026-12-03', '2026-12-01']);
    expect(
      store.listByPlan({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1 }).map((r) => r.slipNo),
    ).toEqual([2, 1]);
  });
});

describe('採番の MAX と見張りの数え', () => {
  it('その予定の伝票No の最大・その出荷日の当日伝票累計台数の最大（なければ null）', () => {
    const s = setupSlip();
    const store = new SlipStore(s.db);
    const plan = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1 };
    expect(store.maxSlipNo(plan)).toBeNull();
    expect(store.maxDailyCount('2026-12-01')).toBeNull();
    createPlanOrThrow(s.plan);
    store.insert(slip({ slipNo: 3, dailySlipCount: 7 }));
    expect(store.maxSlipNo(plan)).toBe(3);
    expect(store.maxDailyCount('2026-12-01')).toBe(7);
  });

  it('countUsages は予定の伝票の件数。countMany は合計（500 件の分割: 50・500・501 件で 1・1・2 回）', () => {
    const counter = { run: undefined as unknown as ReturnType<typeof countExecutions> };
    const s = setupSlip({
      prepareDb: (db) => {
        counter.run = countExecutions(db);
      },
    });
    const plans = seedBulkSlips(s.db, 501, 501);
    const store = new SlipStore(s.db);
    expect(store.countUsages(plans[0] as never)).toBe(1);
    for (const [size, calls] of [
      [50, 1],
      [500, 1],
      [501, 2],
    ] as const) {
      counter.run.reset();
      expect(store.countMany(plans.slice(0, size))).toBe(size);
      expect(counter.run.count()).toBe(calls);
    }
  });
});

describe('実行計画（NFR7.27・NFR9.12）: 表そのものの全件の走査がない', () => {
  it('採番・一覧・予定ごとの一覧・見張りの数えは、索引で引く', () => {
    const log = { v: [] as ReturnType<typeof recordExecutions> };
    const s = setupSlip({
      prepareDb: (db) => {
        log.v = recordExecutions(db);
      },
    });
    const plans = seedBulkSlips(s.db, 300, 600);
    const store = new SlipStore(s.db);
    const plan = plans[0] as { shipDate: string; shipNo: number; branchNo: number };
    log.v.length = 0;
    store.maxSlipNo(plan);
    store.maxDailyCount(plan.shipDate);
    store.listByDate(plan.shipDate);
    store.listByPlan(plan);
    store.countUsages(plan);
    store.countMany(plans.slice(0, 3));
    store.get({ ...plan, slipNo: 1 });
    expect(log.v.length).toBe(7);
    for (const executed of [...log.v]) {
      const details = planOf(s.db, executed);
      expect(hasFullScan(details), `${executed.sql}\n${details.join('\n')}`).toBe(false);
    }
  });
});

describe('slipKey（BR43.3）', () => {
  it('往復できる（数字は 0 埋めしない）', () => {
    const key = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 2 };
    expect(formatSlipKey(key)).toBe('2026-12-01/1/1/2');
    expect(parseSlipKey('2026-12-01/1/1/2')).toEqual(key);
    expect(parseSlipKey('2026-12-31/999/99/999')).toEqual({
      shipDate: '2026-12-31',
      shipNo: 999,
      branchNo: 99,
      slipNo: 999,
    });
  });

  it.each([
    [''],
    ['2026-12-01/1/1'],
    ['2026-12-01/1/1/2/3'],
    ['2026-02-30/1/1/1'],
    ['2026-12-01/0/1/1'],
    ['2026-12-01/1/100/1'],
    ['2026-12-01/1/1/0'],
    ['2026-12-01/1/1/1000'],
    ['2026-12-01/a/1/1'],
    ['1999-12-01/1/1/1'],
  ])('解析できない文字 %j は、例外にせず null', (text) => {
    expect(parseSlipKey(text)).toBeNull();
  });
});

describe('SlipUsagePort（C7）', () => {
  it('登録された見張りの件数を足し合わせ、0 件を除く。登録者の一覧を返す', () => {
    const port = createSlipUsagePort();
    expect(port.usage('2026-12-01/1/1/1')).toEqual([]);
    port.register({ registrant: 'u6', countUsages: () => [{ usedBy: '動荷重', count: 2 }] });
    port.register({
      registrant: 'ux',
      countUsages: () => [
        { usedBy: '動荷重', count: 1 },
        { usedBy: '別', count: 0 },
      ],
    });
    expect(port.usage('2026-12-01/1/1/1')).toEqual([{ usedBy: '動荷重', count: 3 }]);
    expect(port.registrants()).toEqual(['u6', 'ux']);
  });
});

describe('slipWriteTransaction（scalability-design §3）', () => {
  it('取引の中の work の結果を返す。失敗の Result でも何も変わらず終わる', () => {
    const s = setupSlip();
    expect(slipWriteTransaction(s.db, () => ok(1)).value).toBe(1);
    expect(slipWriteTransaction(s.db, () => fail('conflict', 'x')).errors[0]?.kind).toBe(
      'conflict',
    );
  });

  it('一意違反は conflict（採番の失敗）。取引は取り消される', () => {
    const s = setupSlip();
    createPlanWithSlips(s, 1);
    const store = new SlipStore(s.db);
    const result = slipWriteTransaction(s.db, () => {
      store.insert(slip({ slipNo: 2 })); // 当日伝票累計台数 1 が重なる
      return ok(null);
    });
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toContain('もう一度登録してください');
    expect(store.listByDate('2026-12-01')).toHaveLength(1);
  });

  it('外部キー違反は conflict（予定がない）', () => {
    const s = setupSlip();
    const store = new SlipStore(s.db);
    const result = slipWriteTransaction(s.db, () => {
      store.insert(slip({ shipNo: 5 }));
      return ok(null);
    });
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toContain('選んだ出荷予定がありません');
  });

  it('CHECK 違反は変換せず投げる（unexpected になる StoreError）', () => {
    const s = setupSlip();
    createPlanOrThrow(s.plan);
    const store = new SlipStore(s.db);
    expect(() =>
      slipWriteTransaction(s.db, () => {
        store.insert(slip({ quantity: '0.00' }));
        return ok(null);
      }),
    ).toThrow(StoreError);
  });

  it('見張りは、取引の中で呼ばれる（削除）', () => {
    const s = setupSlip();
    const key = createSlipOrThrow(s.slip, { ...createPlanOrThrow(s.plan) });
    const handle = testSlipGuard(s.db, () => 0);
    s.slipPort.register(handle.guard);
    expect(s.slip.slips.delete(key).ok).toBe(true);
    expect(handle.inTransaction).toEqual([true]);
    expect(createLogger('silent')).toBeDefined();
  });
});
