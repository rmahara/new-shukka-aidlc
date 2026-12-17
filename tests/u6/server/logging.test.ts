import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { REDACT_PATHS } from '../../../src/server/logger.ts';
import {
  batchInput,
  call,
  createBatchHarness,
  createSlipTarget,
  targetUrl,
  updateInput,
} from '../support/harness.ts';
import type { BatchHarness } from '../support/harness.ts';

// NFR8.47・NFR8.49・NFR8.56: 書き込みの記録は、操作・キー・結果・時間だけ。入力の値と明細を出さない。
let h: BatchHarness;
beforeAll(async () => {
  h = await createBatchHarness();
});
beforeEach(() => {
  h.db.exec('DELETE FROM batches; DELETE FROM slips; DELETE FROM plans;');
  createSlipTarget(h);
  h.logLines.length = 0;
});

const KEY = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1, batchNo: 1 };
const writes = () =>
  h.logLines
    .map((l) => JSON.parse(l) as Record<string, unknown>)
    .filter((e) => e['event'] === 'batch.write');

const SECRETS = ['SECRET-1', '77.77', '07:41', '55555', '66666', '33.3'];
const secretBody = (overrides: Record<string, unknown> = {}) =>
  batchInput({
    weighTime: '07:41',
    batchVolume: '77.77',
    lines: [
      { binNumber: 1, settingValue: '55555', measuredValue: '66666' },
      { binNumber: 3, settingValue: '5', measuredValue: '6', surfaceWaterRate: '33.3' },
    ],
    ...overrides,
  });

const ALLOWED = [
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
];

describe('書き込みの記録（NFR8.49）', () => {
  it('登録・修正・削除が、操作・キー・結果・時間だけの 1 行を出す。登録のキーは、成功のときだけバッチ数まで', async () => {
    await call(h, 'POST', '/api/batches', 'user', secretBody());
    await call(
      h,
      'PUT',
      targetUrl(KEY),
      'user',
      updateInput({ batchVolume: '77.77', weighTime: '07:41' }),
    );
    await call(h, 'DELETE', targetUrl(KEY), 'user');
    const entries = writes();
    expect(entries.map((e) => [e['operation'], e['key'], e['result']])).toEqual([
      ['batch.create', '2026-12-01 001-01 1 1', 'ok'],
      ['batch.update', '2026-12-01 001-01 1 1', 'ok'],
      ['batch.delete', '2026-12-01 001-01 1 1', 'ok'],
    ]);
    for (const e of entries) {
      expect(typeof e['durationMs']).toBe('number');
      expect(Object.keys(e).filter((k) => !ALLOWED.includes(k))).toEqual([]);
    }
    const text = h.logLines.join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('失敗した登録のキーは、伝票のキーだけ（バッチ数なし）。形が正しくなければ固定の invalid', async () => {
    await call(h, 'POST', '/api/batches', 'user', secretBody({ slipNo: 5 }));
    await call(h, 'POST', '/api/batches', 'user', secretBody({ batchVolume: '0' }));
    await call(h, 'POST', '/api/batches', 'user', secretBody({ shipDate: 'x'.repeat(100) }));
    await call(h, 'DELETE', targetUrl({ ...KEY, batchNo: 9 }), 'user');
    expect(writes().map((e) => [e['operation'], e['key'], e['result']])).toEqual([
      ['batch.create', '2026-12-01 001-01 5', 'conflict'],
      ['batch.create', '2026-12-01 001-01 1', 'invalid_input'],
      ['batch.create', 'invalid', 'invalid_input'],
      ['batch.delete', '2026-12-01 001-01 1 9', 'not_found'],
    ]);
    const text = h.logLines.join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('想定外の失敗は error で、固定の文だけ。入力の値が出ない', async () => {
    h.db.exec(
      "CREATE TRIGGER fail_insert BEFORE INSERT ON batch_lines BEGIN SELECT RAISE(ABORT, 'SECRET-1 77.77 55555'); END",
    );
    try {
      await call(h, 'POST', '/api/batches', 'user', secretBody());
    } finally {
      h.db.exec('DROP TRIGGER fail_insert');
    }
    const entry = writes()[0];
    expect(entry).toMatchObject({ operation: 'batch.create', result: 'unexpected', level: 50 });
    expect((entry?.['err'] as { message: string }).message).toBe('データの保存に失敗しました');
    const text = h.logLines.join('');
    for (const secret of SECRETS) expect(text).not.toContain(secret);
  });

  it('読み出しは、書き込みの記録を出さない', async () => {
    await call(h, 'POST', '/api/batches', 'user', batchInput());
    h.logLines.length = 0;
    await call(h, 'GET', '/api/batches', 'user');
    await call(h, 'GET', targetUrl(KEY), 'user');
    expect(writes()).toEqual([]);
  });
});

describe('伏せる項目（NFR8.47）', () => {
  it.each([
    'settingValue',
    'measuredValue',
    'surfaceWaterRate',
    'batchVolume',
    'weighTime',
    'lines',
  ])('REDACT_PATHS に %s（直下と *. つき）がある', (name) => {
    expect(REDACT_PATHS).toContain(name);
    expect(REDACT_PATHS).toContain(`*.${name}`);
  });
});
