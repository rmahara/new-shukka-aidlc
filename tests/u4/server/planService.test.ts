import { beforeEach, describe, expect, it } from 'vitest';
import { StoreError } from '../../../src/server/master/index.ts';
import {
  countRows,
  createPlanOrThrow,
  insertInstructionValue,
  planInput,
  setupPlan,
} from '../support/harness.ts';
import type { PlanSetup } from '../support/harness.ts';
import { testPlanGuard } from '../support/testGuard.ts';

// Step 9: 登録・採番・重複・修正・削除（BR30.2・BR30.3・BR31.x・BR32.1・BR33.x・BR34.1・BR36.2）。
let s: PlanSetup;
beforeEach(() => {
  s = setupPlan();
});

const numbersOf = (key: { shipNo: number; branchNo: number }) => [key.shipNo, key.branchNo];

describe('BR31.1 採番（出荷No・枝番）', () => {
  it('その日の最初の予定は 001-01。同じ契約で配合が違えば枝番が増える。新しい契約は出荷No が増える', () => {
    expect(numbersOf(createPlanOrThrow(s.plan))).toEqual([1, 1]);
    expect(numbersOf(createPlanOrThrow(s.plan, { mixNumber: 'M002' }))).toEqual([1, 2]);
    expect(numbersOf(createPlanOrThrow(s.plan, { contractCode: 'C0002' }))).toEqual([2, 1]);
    expect(
      numbersOf(createPlanOrThrow(s.plan, { contractCode: 'C0002', mixNumber: 'M002' })),
    ).toEqual([2, 2]);
  });

  it('出荷日が違えば、番号は 1 から振り直す', () => {
    createPlanOrThrow(s.plan);
    expect(numbersOf(createPlanOrThrow(s.plan, { shipDate: '2026-12-02' }))).toEqual([1, 1]);
  });

  it('途中の枝番を削除しても、欠番を埋めない（001-01 を消して 001-02 が残れば、次は 001-03）', () => {
    const first = createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { mixNumber: 'M002' });
    expect(s.plan.plans.delete(first).ok).toBe(true);
    expect(numbersOf(createPlanOrThrow(s.plan, { mixNumber: 'M003' }))).toEqual([1, 3]);
  });

  it('途中の出荷No を削除しても、新しい契約は最大値 + 1（欠番を埋めない）', () => {
    const one = createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { contractCode: 'C0002' });
    s.plan.plans.delete(one);
    expect(numbersOf(createPlanOrThrow(s.plan, { contractCode: 'C0003' }))).toEqual([3, 1]);
  });

  it('保存するのは、u3 が返す保存済みの綴り（小文字で送っても C0001・M001）', () => {
    const key = createPlanOrThrow(s.plan, { contractCode: ' c0001 ', mixNumber: 'm001' });
    const read = s.plan.reference.getPlan(key).value;
    expect(read?.plan).toMatchObject({ contractCode: 'C0001', mixNumber: 'M001' });
  });
});

describe('BR31.2 上限（出荷No 999・枝番 99）', () => {
  const raw = (shipNo: number, branchNo: number, contract: string, mix: string) =>
    s.db
      .prepare("INSERT INTO plans VALUES ('2026-12-01', ?, ?, ?, ?, '1.00', '08:00', '')")
      .run(shipNo, branchNo, contract, mix);

  it('出荷No 998 の次は 999 まで振れる。999 を使っていれば、新しい契約は conflict', () => {
    raw(998, 1, 'C0002', 'M001');
    expect(numbersOf(createPlanOrThrow(s.plan))).toEqual([999, 1]);
    const result = s.plan.plans.create(planInput({ contractCode: 'C0003' }) as never);
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toBe(
      '出荷日 2026-12-01 の出荷No は 999 まで使っているため、新しい契約の予定を追加できません。',
    );
    expect(countRows(s.db, 'plans')).toBe(2);
  });

  it('枝番 98 の次は 99 まで振れる。99 を使っていれば、同じ契約は conflict', () => {
    raw(1, 98, 'C0001', 'M001');
    expect(numbersOf(createPlanOrThrow(s.plan, { mixNumber: 'M002' }))).toEqual([1, 99]);
    const result = s.plan.plans.create(planInput({ mixNumber: 'M003' }) as never);
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toBe(
      '出荷日 2026-12-01 の出荷No 001 の枝番は 99 まで使っているため、この契約の予定を追加できません。',
    );
  });
});

describe('BR32.1 重複（既存の番号を知らせる）', () => {
  it('同じ出荷日・契約・配合は duplicate。既存の番号が details と文に入り、何も増えない', () => {
    createPlanOrThrow(s.plan);
    const result = s.plan.plans.create(
      planInput({ contractCode: 'c0001', plannedQuantity: '1' }) as never,
    );
    expect(result.ok).toBe(false);
    const error = result.errors[0];
    expect(error?.kind).toBe('duplicate');
    expect(error?.details).toMatchObject({ existing: '001-01', shipNo: 1, branchNo: 1 });
    expect(error?.message).toBe(
      '出荷日 2026-12-01 に、同じ契約・配合の出荷予定（出荷No 001-01）がすでにあります。その予定を直すときは、一覧から選んでください。',
    );
    expect(countRows(s.db, 'plans')).toBe(1);
  });

  it('出荷日・契約・配合のどれかが違えば、重複ではない', () => {
    createPlanOrThrow(s.plan);
    expect(s.plan.plans.create(planInput({ shipDate: '2026-12-02' }) as never).ok).toBe(true);
    expect(s.plan.plans.create(planInput({ mixNumber: 'M002' }) as never).ok).toBe(true);
    expect(s.plan.plans.create(planInput({ contractCode: 'C0002' }) as never).ok).toBe(true);
  });
});

describe('BR30.3 契約・配合は登録済みのものだけ', () => {
  it('ない契約・ない配合は、それぞれの欄の invalid_input（両方あれば両方）。何も保存しない', () => {
    const result = s.plan.plans.create(
      planInput({ contractCode: 'NONE1', mixNumber: 'NONE2' }) as never,
    );
    expect(result.ok).toBe(false);
    expect(result.errors.map((e) => [e.kind, e.field])).toEqual([
      ['invalid_input', 'contractCode'],
      ['invalid_input', 'mixNumber'],
    ]);
    expect(countRows(s.db, 'plans')).toBe(0);
  });
});

describe('BR31.3 取引の中での確認・採番・保存', () => {
  it('確認のあと・挿入の前の差し込みは、取引の中で呼ばれる（db.inTransaction が真）', () => {
    const seen: boolean[] = [];
    const held: { db?: PlanSetup['db'] } = {};
    const setup = setupPlan({
      hooks: {
        afterChecks: () => seen.push(held.db?.inTransaction ?? false),
        beforeInsert: () => seen.push(held.db?.inTransaction ?? false),
      },
    });
    held.db = setup.db;
    createPlanOrThrow(setup.plan);
    expect(seen).toEqual([true, true]);
  });

  it('挿入の前の失敗では、何も残らず、番号も使われない（次の登録が同じ番号）', () => {
    let fail = true;
    const setup = setupPlan({
      hooks: {
        beforeInsert: () => {
          if (fail) throw new Error('テスト用の失敗');
        },
      },
    });
    expect(() => setup.plan.plans.create(planInput() as never)).toThrow(StoreError);
    expect(countRows(setup.db, 'plans')).toBe(0);
    fail = false;
    expect(numbersOf(createPlanOrThrow(setup.plan))).toEqual([1, 1]);
  });

  it('挿入そのものの失敗（保存先の拒否）でも、StoreError で、何も残らない', () => {
    s.db.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON plans BEGIN SELECT RAISE(ABORT, '秘密の備考'); END",
    );
    try {
      s.plan.plans.create(planInput({ remarks: '秘密の備考' }) as never);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(StoreError);
      expect((error as StoreError).message).not.toContain('秘密の備考');
    }
    s.db.exec('DROP TRIGGER fail_insert');
    expect(countRows(s.db, 'plans')).toBe(0);
    expect(numbersOf(createPlanOrThrow(s.plan))).toEqual([1, 1]);
  });

  it('保存先の制約が duplicate にしたとき、引き直して既存の番号が見つからなければ、番号なしの duplicate の文にする（取り消されて何も残らない）', () => {
    const setup = setupPlan({
      hooks: {
        // 確認のあと、取引の外の接続が書いたのと同じ状況: 確認を素通りさせるため、確認の後に直接入れる。
        afterChecks: () => {
          setup.db
            .prepare(
              "INSERT INTO plans VALUES ('2026-12-01', 9, 1, 'C0001', 'M001', '1.00', '08:00', '')",
            )
            .run();
        },
      },
    });
    const result = setup.plan.plans.create(planInput() as never);
    expect(result.errors[0]?.kind).toBe('duplicate');
    expect(result.errors[0]?.details).toEqual({});
    expect(result.errors[0]?.message).toBe(
      '出荷日 2026-12-01 に、同じ契約・配合の出荷予定がすでにあります。その予定を直すときは、一覧から選んでください。',
    );
    expect(countRows(setup.db, 'plans')).toBe(0);
  });
});

describe('BR33.1・BR33.2 修正', () => {
  it('変わるのは予定数量・開始時刻・備考だけ。出荷日・契約・配合を送っても無視される', () => {
    const key = createPlanOrThrow(s.plan);
    const result = s.plan.plans.update(key, {
      plannedQuantity: '20',
      startTime: '09:15',
      remarks: '',
      shipDate: '2030-01-01',
      contractCode: 'C0002',
      mixNumber: 'M002',
    } as never);
    expect(result.ok).toBe(true);
    expect(result.value).toMatchObject({
      ...key,
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '20.00',
      startTime: '09:15',
      remarks: '',
    });
    expect(s.plan.reference.getPlan(key).value?.plan).toEqual(result.value);
  });

  it('宛先の予定がなければ not_found（出荷日・番号つきの文）', () => {
    const result = s.plan.plans.update(
      { shipDate: '2026-12-01', shipNo: 3, branchNo: 2 },
      { plannedQuantity: '1', startTime: '08:00' },
    );
    expect(result.errors[0]?.kind).toBe('not_found');
    expect(result.errors[0]?.message).toBe(
      '出荷日 2026-12-01 の出荷No 003-02 の予定がありません（ほかの利用者が削除したかもしれません）。',
    );
  });

  it('入力の誤りは invalid_input で、予定は変わらない', () => {
    const key = createPlanOrThrow(s.plan);
    const result = s.plan.plans.update(key, { plannedQuantity: '0', startTime: '25:00' });
    expect(result.errors.map((e) => e.field)).toEqual(['plannedQuantity', 'startTime']);
    expect(s.plan.reference.getPlan(key).value?.plan.plannedQuantity).toBe('12.50');
  });

  it('実績（伝票）があっても、修正できる（伝票の有無を調べない）', () => {
    const key = createPlanOrThrow(s.plan);
    const handle = testPlanGuard(s.db, () => 5);
    s.port.register(handle.guard);
    expect(s.plan.plans.update(key, { plannedQuantity: '30', startTime: '10:00' }).ok).toBe(true);
    expect(handle.calls).toEqual([]);
  });

  it('修正は指示値の行に触れない', () => {
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '337');
    s.plan.plans.update(key, { plannedQuantity: '30', startTime: '10:00' });
    expect(countRows(s.db, 'instruction_values')).toBe(1);
  });
});

describe('BR34.1 削除', () => {
  it('伝票がなければ、予定と指示値が一緒に消える', () => {
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '337');
    insertInstructionValue(s.db, key, 4, '295');
    expect(s.plan.plans.delete(key).ok).toBe(true);
    expect(countRows(s.db, 'plans')).toBe(0);
    expect(countRows(s.db, 'instruction_values')).toBe(0);
  });

  it('伝票が 1 件でもあれば in_use（件数つき）。何も消えない。数えるのは取引の中', () => {
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '337');
    const handle = testPlanGuard(s.db, () => 2);
    s.port.register(handle.guard);
    const result = s.plan.plans.delete(key);
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.kind).toBe('in_use');
    expect(result.errors[0]?.message).toBe(
      'この予定には出荷実績（2 件）があるため、削除できません。',
    );
    expect(result.errors[0]?.details).toEqual({ byUsedBy: [{ usedBy: '出荷実績', count: 2 }] });
    expect(countRows(s.db, 'plans')).toBe(1);
    expect(countRows(s.db, 'instruction_values')).toBe(1);
    expect(handle.calls).toEqual(['2026-12-01/1/1']);
    expect(handle.inTransaction).toEqual([true]);
  });

  it('確認のあとに伝票が足されても、取引の中の数えが効く（画面が先に確かめた結果は目安）', () => {
    const key = createPlanOrThrow(s.plan);
    let records = 0;
    s.port.register(testPlanGuard(s.db, () => records).guard);
    expect(s.port.usage('2026-12-01/1/1')).toEqual([]);
    records = 1;
    expect(s.plan.plans.delete(key).errors[0]?.kind).toBe('in_use');
    expect(countRows(s.db, 'plans')).toBe(1);
  });

  it('宛先の予定がなければ not_found', () => {
    const result = s.plan.plans.delete({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1 });
    expect(result.errors[0]?.kind).toBe('not_found');
  });

  it('途中（予定の削除）で失敗したら、指示値も残る（取引が取り消される）', () => {
    const key = createPlanOrThrow(s.plan);
    insertInstructionValue(s.db, key, 3, '337');
    s.db.exec(
      "CREATE TRIGGER fail_delete BEFORE DELETE ON plans BEGIN SELECT RAISE(ABORT, 'x'); END",
    );
    expect(() => s.plan.plans.delete(key)).toThrow(StoreError);
    s.db.exec('DROP TRIGGER fail_delete');
    expect(countRows(s.db, 'plans')).toBe(1);
    expect(countRows(s.db, 'instruction_values')).toBe(1);
  });
});

describe('BR36.2 指示値は入力できない', () => {
  it('サービスに、指示値を登録・修正する操作がない', () => {
    const operations = Object.getOwnPropertyNames(Object.getPrototypeOf(s.plan.plans)).filter(
      (n) => n !== 'constructor' && !n.startsWith('#'),
    );
    expect(operations.sort()).toEqual(['create', 'delete', 'update']);
  });
});
