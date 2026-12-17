import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { call, createPlanHarness, planInput, resetPlanData } from '../support/harness.ts';
import type { PlanHarness } from '../support/harness.ts';

// NFR8.39・NFR8.41: 書き込みの記録は、操作・キー・結果・時間だけ。入力の値を出さない。
let h: PlanHarness;
beforeAll(async () => {
  h = await createPlanHarness();
});
beforeEach(() => {
  resetPlanData(h.db);
  h.logLines.length = 0;
});

const writes = () =>
  h.logLines
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .filter((e) => e['event'] === 'plan.write');

const SECRETS = ['秘密の備考', '98.76', 'C0001', 'M001'];

describe('書き込みの記録（NFR8.41）', () => {
  it('登録・修正・削除が、操作・キー・結果・時間だけの 1 行を出す。登録のキーは振った番号', async () => {
    const body = planInput({ remarks: '秘密の備考', plannedQuantity: '98.76' });
    await call(h, 'POST', '/api/plans', 'user', body);
    await call(h, 'PUT', '/api/plans/2026-12-01/1/1', 'user', {
      plannedQuantity: '98.76',
      startTime: '09:00',
      remarks: '秘密の備考',
    });
    await call(h, 'DELETE', '/api/plans/2026-12-01/1/1', 'user');
    const entries = writes();
    expect(entries.map((e) => [e['operation'], e['key'], e['result']])).toEqual([
      ['plan.create', '2026-12-01 001-01', 'ok'],
      ['plan.update', '2026-12-01 001-01', 'ok'],
      ['plan.delete', '2026-12-01 001-01', 'ok'],
    ]);
    for (const e of entries) {
      expect(typeof e['durationMs']).toBe('number');
      // 入力の値を持つ項目（本文など）がない。出る項目は、固定の 4 つと、記録の基本の項目だけ。
      const extra = Object.keys(e).filter(
        (k) =>
          ![
            'durationMs',
            'event',
            'key',
            'level',
            'msg',
            'operation',
            'requestId',
            'result',
            'time',
            'hostname',
            'pid',
          ].includes(k),
      );
      expect(extra).toEqual([]);
    }
    const text = h.logLines.join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('失敗した登録のキーは、出荷日だけ（番号が振られていない）。結果の種類が出る', async () => {
    await call(h, 'POST', '/api/plans', 'user', planInput());
    await call(h, 'POST', '/api/plans', 'user', planInput());
    await call(h, 'POST', '/api/plans', 'user', planInput({ plannedQuantity: '0' }));
    await call(h, 'DELETE', '/api/plans/2026-12-05/1/1', 'user');
    expect(writes().map((e) => [e['operation'], e['key'], e['result']])).toEqual([
      ['plan.create', '2026-12-01 001-01', 'ok'],
      ['plan.create', '2026-12-01', 'duplicate'],
      ['plan.create', '2026-12-01', 'invalid_input'],
      ['plan.delete', '2026-12-05 001-01', 'not_found'],
    ]);
  });

  it('想定外の失敗は error で、StoreError の固定の文だけ。入力の値が出ない', async () => {
    h.db.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON plans BEGIN SELECT RAISE(ABORT, '秘密の備考'); END",
    );
    try {
      await call(
        h,
        'POST',
        '/api/plans',
        'user',
        planInput({ remarks: '秘密の備考', plannedQuantity: '98.76' }),
      );
    } finally {
      h.db.exec('DROP TRIGGER fail_insert');
    }
    const entry = writes()[0];
    expect(entry).toMatchObject({ operation: 'plan.create', result: 'unexpected', level: 50 });
    expect((entry?.['err'] as { message: string }).message).toBe('データの保存に失敗しました');
    const text = h.logLines.join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('読み出しは、書き込みの記録を出さない', async () => {
    await call(h, 'POST', '/api/plans', 'user', planInput());
    h.logLines.length = 0;
    await call(h, 'GET', '/api/plans', 'user');
    await call(h, 'GET', '/api/plans/dates', 'user');
    expect(writes()).toEqual([]);
  });
});
