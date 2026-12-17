import { beforeEach, describe, expect, it } from 'vitest';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import {
  countRows,
  createPlanWithSlips,
  createSlipOrThrow,
  setupSlip,
  slipInput,
} from '../support/harness.ts';
import type { SlipSetup } from '../support/harness.ts';
import { testSlipGuard } from '../support/testGuard.ts';

// BR40〜BR43: 登録・採番・修正・削除（サービス）。

let s: SlipSetup;
beforeEach(() => {
  s = setupSlip();
});

const create = (overrides: Record<string, unknown> = {}) =>
  s.slip.slips.create(slipInput(overrides) as never);

describe('BR40.3 予定から写す・予定がなければ conflict', () => {
  it('契約・配合は、予定の値のまま伝票に写る（本文の契約・配合は受けない）', () => {
    createPlanOrThrow(s.plan, { contractCode: 'C0002', mixNumber: 'M002' });
    const created = create({ contractCode: 'C0001', mixNumber: 'M001' });
    expect(created.ok).toBe(true);
    const row = s.slip.reference.getSlip(created.value as never).value;
    expect(row).toMatchObject({ contractCode: 'C0002', mixNumber: 'M002', quantity: '4.00' });
  });

  it('予定がなければ conflict（旧システムの文）。何も保存しない', () => {
    const result = create();
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toBe(
      '選んだ出荷予定がありません（ほかの利用者が削除したかもしれません）。',
    );
    expect(countRows(s.db, 'slips')).toBe(0);
  });

  it('入力に誤りがあれば invalid_input で、何も保存しない（欄ごとにすべて）', () => {
    createPlanOrThrow(s.plan);
    const result = create({ vehicleNumber: '', quantity: '0', departureTime: '24:00' });
    expect(result.errors.map((e) => [e.kind, e.field])).toEqual([
      ['invalid_input', 'vehicleNumber'],
      ['invalid_input', 'quantity'],
      ['invalid_input', 'departureTime'],
    ]);
    expect(countRows(s.db, 'slips')).toBe(0);
  });
});

describe('BR41.1・BR41.2 採番', () => {
  it('同じ予定で伝票No が 1 から増え、当日伝票累計台数も増える', () => {
    createPlanOrThrow(s.plan);
    expect(create().value).toMatchObject({ slipNo: 1, dailySlipCount: 1 });
    expect(create().value).toMatchObject({ slipNo: 2, dailySlipCount: 2 });
  });

  it('予定をまたいで、当日伝票累計台数が通しで増える（伝票No は予定ごとに 1 から）。出荷日が変われば 1 から', () => {
    createPlanOrThrow(s.plan);
    createPlanOrThrow(s.plan, { mixNumber: 'M002' });
    createPlanOrThrow(s.plan, { shipDate: '2026-12-02' });
    expect(create().value).toMatchObject({ slipNo: 1, dailySlipCount: 1 });
    expect(create({ branchNo: 2 }).value).toMatchObject({ slipNo: 1, dailySlipCount: 2 });
    expect(create().value).toMatchObject({ slipNo: 2, dailySlipCount: 3 });
    expect(create({ shipDate: '2026-12-02' }).value).toMatchObject({
      slipNo: 1,
      dailySlipCount: 1,
    });
  });

  it('伝票No 999 まで振れて、1000 番目は conflict（保存しない）', () => {
    createPlanOrThrow(s.plan);
    s.db.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 999)
      INSERT INTO slips SELECT '2026-12-01', 1, 1, i, 'C0001', 'M001', i, 'TEST-01', '1.00', '08:00' FROM n`);
    const result = create();
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toBe(
      'この出荷予定は、伝票No を 999 まで使っているため、伝票を追加できません。',
    );
    expect(countRows(s.db, 'slips')).toBe(999);
  });

  it('当日伝票累計台数 9999 まで使っていれば conflict', () => {
    createPlanOrThrow(s.plan);
    s.db
      .prepare(
        "INSERT INTO slips VALUES ('2026-12-01', 1, 1, 1, 'C0001', 'M001', 9999, 'TEST-01', '1.00', '08:00')",
      )
      .run();
    const result = create();
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(result.errors[0]?.message).toContain('当日伝票累計台数を 9999 まで使っている');
  });
});

describe('BR41.3 欠番は埋めない・最大は再利用', () => {
  it('最大を削除すると、次の登録で同じ番号が振られる', () => {
    createPlanOrThrow(s.plan);
    const a = createSlipOrThrow(s.slip);
    const b = createSlipOrThrow(s.slip);
    expect(s.slip.slips.delete(b).ok).toBe(true);
    expect(create().value).toMatchObject({ slipNo: b.slipNo, dailySlipCount: b.dailySlipCount });
    expect(a.slipNo).toBe(1);
  });

  it('途中を削除しても振り直さず、欠番は埋めない', () => {
    createPlanOrThrow(s.plan);
    const first = createSlipOrThrow(s.slip);
    createSlipOrThrow(s.slip);
    createSlipOrThrow(s.slip);
    s.slip.slips.delete(first);
    expect(create().value).toMatchObject({ slipNo: 4, dailySlipCount: 4 });
    expect(s.slip.reference.listSlipsByDate('2026-12-01').value?.map((r) => r.slipNo)).toEqual([
      2, 3, 4,
    ]);
  });
});

describe('BR41.4 取引の中（途中の失敗で何も残らない）', () => {
  it('挿入の前の失敗で、伝票が残らず、次の登録が同じ番号になる', () => {
    const t = setupSlip({
      hooks: {
        beforeInsert: () => {
          throw new Error('テスト用の失敗');
        },
      },
    });
    createPlanOrThrow(t.plan);
    expect(() => t.slip.slips.create(slipInput() as never)).toThrow();
    expect(countRows(t.db, 'slips')).toBe(0);
    expect(t.db.inTransaction).toBe(false);
  });

  it('afterChecks の中の直接の SQL で予定が消えても、conflict で何も変わらない（NFR2.9）', () => {
    const t = setupSlip({
      hooks: {
        afterChecks: () => {
          t.db.exec('DELETE FROM plans');
        },
      },
    });
    createPlanOrThrow(t.plan);
    const result = t.slip.slips.create(slipInput() as never);
    expect(result.errors[0]?.kind).toBe('conflict');
    expect(countRows(t.db, 'slips')).toBe(0);
  });
});

describe('BR42.1 修正', () => {
  it('車番・製造量・発時刻だけ変わる。予定・番号は変わらない', () => {
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    const result = s.slip.slips.update(key, {
      vehicleNumber: 'TEST-02',
      quantity: '5.5',
      departureTime: '09:15',
      shipNo: 9,
      slipNo: 9,
      contractCode: 'C0002',
    } as never);
    expect(result.value).toMatchObject({
      ...key,
      vehicleNumber: 'TEST-02',
      quantity: '5.50',
      departureTime: '09:15',
      contractCode: 'C0001',
    });
    expect(s.slip.reference.getSlip(key).value).toMatchObject({
      vehicleNumber: 'TEST-02',
      dailySlipCount: key.dailySlipCount,
    });
  });

  it('バッチがあっても修正できる', () => {
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    s.slipPort.register(testSlipGuard(s.db, () => 3).guard);
    expect(
      s.slip.slips.update(key, { vehicleNumber: 'X', quantity: '1', departureTime: '01:00' }).ok,
    ).toBe(true);
  });

  it('伝票がなければ not_found。入力の誤りは invalid_input で、何も変わらない', () => {
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    const missing = s.slip.slips.update(
      { ...key, slipNo: 9 },
      { vehicleNumber: 'X', quantity: '1', departureTime: '01:00' },
    );
    expect(missing.errors[0]?.kind).toBe('not_found');
    expect(missing.errors[0]?.message).toContain('伝票No 9 がありません');
    const bad = s.slip.slips.update(key, {
      vehicleNumber: 'X',
      quantity: '0',
      departureTime: '01:00',
    });
    expect(bad.errors[0]?.kind).toBe('invalid_input');
    expect(s.slip.reference.getSlip(key).value?.quantity).toBe('4.00');
  });

  it('更新の途中の失敗（直接の CHECK 違反を起こすトリガー）で、元の値が残る', () => {
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    s.db.exec(
      "CREATE TRIGGER fail_update BEFORE UPDATE ON slips BEGIN SELECT RAISE(ABORT, 'x'); END",
    );
    expect(() =>
      s.slip.slips.update(key, { vehicleNumber: 'X', quantity: '1', departureTime: '01:00' }),
    ).toThrow();
    s.db.exec('DROP TRIGGER fail_update');
    expect(s.slip.reference.getSlip(key).value?.vehicleNumber).toBe('TEST-01');
  });
});

describe('BR43.1 削除', () => {
  it('バッチがなければ削除する。存在しなければ not_found', () => {
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    expect(s.slip.slips.delete(key).ok).toBe(true);
    expect(s.slip.slips.delete(key).errors[0]?.kind).toBe('not_found');
  });

  it('バッチがあれば in_use（件数つき・旧システムの文）。削除しない', () => {
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    s.slipPort.register(testSlipGuard(s.db, () => 2).guard);
    const result = s.slip.slips.delete(key);
    expect(result.errors[0]?.kind).toBe('in_use');
    expect(result.errors[0]?.message).toBe(
      'この出荷実績には動荷重（2 バッチ）が登録されているため、削除できません。先に「動荷重（表面水含む）」の画面でバッチを削除してください。',
    );
    expect(result.errors[0]?.details).toEqual({ byUsedBy: [{ usedBy: '動荷重', count: 2 }] });
    expect(countRows(s.db, 'slips')).toBe(1);
  });

  it('バッチの数え直しは、削除の取引の中で行う（確認のあとに足されたことにする）', () => {
    createPlanOrThrow(s.plan);
    const key = createSlipOrThrow(s.slip);
    let batches = 0;
    const handle = testSlipGuard(s.db, () => batches);
    s.slipPort.register(handle.guard);
    expect(s.slip.slips.delete({ ...key, slipNo: 9 }).errors[0]?.kind).toBe('not_found');
    batches = 1; // 画面が確かめたあとに、ほかの利用者がバッチを足した
    expect(s.slip.slips.delete(key).errors[0]?.kind).toBe('in_use');
    expect(handle.inTransaction).toEqual([true]);
    expect(handle.calls).toEqual(['2026-12-01/1/1/1']);
  });

  it('createPlanWithSlips の対照: 予定の伝票を全部消すまで、予定は消せない', () => {
    const plan = createPlanWithSlips(s, 2);
    expect(s.plan.plans.delete(plan).errors[0]?.kind).toBe('in_use');
  });
});
