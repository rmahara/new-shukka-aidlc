import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { REDACT_PATHS } from '../../../src/server/logger.ts';
import { createPlanOrThrow } from '../../u4/support/harness.ts';
import { call, createSlipHarness, resetSlipData, slipInput } from '../support/harness.ts';
import type { SlipHarness } from '../support/harness.ts';

// NFR8.47・NFR8.49: 書き込みの記録は、操作・キー・結果・時間だけ。入力の値を出さない。
let h: SlipHarness;
beforeAll(async () => {
  h = await createSlipHarness();
});
beforeEach(() => {
  resetSlipData(h.db);
  createPlanOrThrow(h.plan);
  h.logLines.length = 0;
});

const writes = () =>
  h.logLines
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .filter((e) => e['event'] === 'slip.write');

const SECRETS = ['SECRET-V9', '77.77', '07:41'];
const secretBody = (overrides: Record<string, unknown> = {}) =>
  slipInput({
    vehicleNumber: 'SECRET-V9',
    quantity: '77.77',
    departureTime: '07:41',
    ...overrides,
  });

describe('書き込みの記録（NFR8.49）', () => {
  it('登録・修正・削除が、操作・キー・結果・時間だけの 1 行を出す。登録のキーは振った番号', async () => {
    await call(h, 'POST', '/api/slips', 'user', secretBody());
    await call(h, 'PUT', '/api/slips/2026-12-01/1/1/1', 'user', {
      vehicleNumber: 'SECRET-V9',
      quantity: '77.77',
      departureTime: '07:41',
    });
    await call(h, 'DELETE', '/api/slips/2026-12-01/1/1/1', 'user');
    const entries = writes();
    expect(entries.map((e) => [e['operation'], e['key'], e['result']])).toEqual([
      ['slip.create', '2026-12-01 001-01 1', 'ok'],
      ['slip.update', '2026-12-01 001-01 1', 'ok'],
      ['slip.delete', '2026-12-01 001-01 1', 'ok'],
    ]);
    for (const e of entries) {
      expect(typeof e['durationMs']).toBe('number');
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

  it('失敗した登録のキーは、予定のキー（伝票No なし）。形が正しくなければ固定の invalid（送られた文字は出さない）', async () => {
    await call(h, 'POST', '/api/slips', 'user', secretBody({ shipNo: 5 }));
    await call(h, 'POST', '/api/slips', 'user', secretBody({ quantity: '0' }));
    await call(h, 'POST', '/api/slips', 'user', secretBody({ shipDate: 'x'.repeat(100) }));
    await call(h, 'DELETE', '/api/slips/2026-12-05/1/1/1', 'user');
    expect(writes().map((e) => [e['operation'], e['key'], e['result']])).toEqual([
      ['slip.create', '2026-12-01 005-01', 'conflict'],
      ['slip.create', '2026-12-01 001-01', 'invalid_input'],
      ['slip.create', 'invalid', 'invalid_input'],
      ['slip.delete', '2026-12-05 001-01 1', 'not_found'],
    ]);
    const text = h.logLines.join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('想定外の失敗は error で、StoreError の固定の文だけ。入力の値が出ない', async () => {
    h.db.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON slips BEGIN SELECT RAISE(ABORT, 'SECRET-V9 77.77 07:41'); END",
    );
    try {
      await call(h, 'POST', '/api/slips', 'user', secretBody());
    } finally {
      h.db.exec('DROP TRIGGER fail_insert');
    }
    const entry = writes()[0];
    expect(entry).toMatchObject({ operation: 'slip.create', result: 'unexpected', level: 50 });
    expect((entry?.['err'] as { message: string }).message).toBe('データの保存に失敗しました');
    const text = h.logLines.join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('読み出しは、書き込みの記録を出さない', async () => {
    await call(h, 'POST', '/api/slips', 'user', slipInput());
    h.logLines.length = 0;
    await call(h, 'GET', '/api/slips', 'user');
    await call(h, 'GET', '/api/slips/dates', 'user');
    expect(writes()).toEqual([]);
  });
});

describe('伏せる項目（NFR8.47）', () => {
  it.each(['vehicleNumber', 'quantity', 'departureTime'])(
    'REDACT_PATHS に %s（直下と *. つき）がある',
    (name) => {
      expect(REDACT_PATHS).toContain(name);
      expect(REDACT_PATHS).toContain(`*.${name}`);
    },
  );
});
