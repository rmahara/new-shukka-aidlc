import { afterEach, describe, expect, it } from 'vitest';
import {
  batchInput,
  createBatchOrThrow,
  createSlipTarget,
  rowCount,
  setupBatch,
  updateInput,
} from '../support/harness.ts';
import type { BatchSetup } from '../support/harness.ts';
import { binInput } from '../../u3/support/builders.ts';

// BR50.2・BR52.1〜BR52.4（NFR1.11・NFR8.52）。誤りは欄ごとにすべて集め、文に入力の値を入れない。
const opened: BatchSetup[] = [];
afterEach(() => {
  while (opened.length > 0) opened.pop()?.db.close();
});

function setup(): BatchSetup {
  const s = setupBatch();
  opened.push(s);
  createSlipTarget(s);
  // ビン 8: 使用しないビン（混和剤）。ビン 12 はマスタにない。
  s.master.bins.create(binInput(8, { category: 6, binSymbol: 'A8', isInUse: false }) as never);
  return s;
}

function issues(
  s: BatchSetup,
  overrides: Record<string, unknown>,
): { field: string; message: string }[] {
  const result = s.batch.batches.create(batchInput(overrides) as never);
  return result.errors.map((e) => ({ field: e.field, message: e.message }));
}

const line = (
  binNumber: number,
  setting?: string,
  measured?: string,
  surface?: string,
): Record<string, unknown> => ({
  binNumber,
  ...(setting === undefined ? {} : { settingValue: setting }),
  ...(measured === undefined ? {} : { measuredValue: measured }),
  ...(surface === undefined ? {} : { surfaceWaterRate: surface }),
});

describe('バッチ単位の検査（BR50.2）', () => {
  it('すべて空なら、欄ごとの誤りをすべて集めて返す。保存しない', () => {
    const s = setup();
    const result = s.batch.batches.create({} as never);
    const fields = result.errors.map((e) => e.field);
    expect(result.errors.every((e) => e.kind === 'invalid_input')).toBe(true);
    expect(fields).toEqual(
      expect.arrayContaining([
        'shipDate',
        'shipNo',
        'branchNo',
        'slipNo',
        'batchNo',
        'dailyBatchCount',
        'weighTime',
        'batchVolume',
        'lines',
      ]),
    );
    expect(rowCount(s.db, 'batches')).toBe(0);
  });

  it('バッチ単位の誤りと明細の誤りを、同じ集めに入れる', () => {
    const s = setup();
    const result = issues(s, { weighTime: '', lines: [line(1, '100', '')] });
    expect(result.map((r) => r.field)).toEqual(['weighTime', 'lines[0].measuredValue']);
  });

  it('当日累計バッチ数・バッチ数は 1 以上の整数。上限を超えると範囲の文', () => {
    const s = setup();
    expect(issues(s, { dailyBatchCount: 0 })).toEqual([
      { field: 'dailyBatchCount', message: '当日累計バッチ数は 1 以上を入力してください。' },
    ]);
    expect(issues(s, { dailyBatchCount: 1000 })[0]?.message).toBe(
      '当日累計バッチ数は 1〜999 の整数で入力してください。',
    );
    expect(issues(s, { batchNo: 100 })[0]?.message).toBe(
      'バッチ数は 1〜99 の整数で入力してください。',
    );
    expect(issues(s, { batchNo: 1.5 })[0]?.field).toBe('batchNo');
  });

  it.each([['24:00'], ['8:30'], ['12:60'], ['abc'], ['']])('計量時刻 %s は誤り', (value) => {
    const s = setup();
    const result = issues(s, { weighTime: value });
    expect(result[0]?.field).toBe('weighTime');
    if (value !== '') {
      expect(result[0]?.message).toBe('計量時刻は HH:mm の形（例: 08:30）で入力してください。');
    }
  });

  it('計量時刻の前後の空白は除いて保存する', () => {
    const s = setup();
    createBatchOrThrow(s.batch, { weighTime: ' 09:05 ' });
    expect(s.batch.screen.listForScreen('2026-12-01').value?.batches[0]?.weighTime).toBe('09:05');
  });

  it.each([
    ['0', '練量は 0 より大きい値を入力してください。'],
    ['0.00', '練量は 0 より大きい値を入力してください。'],
    ['100', '練量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['1.234', '練量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['-1', '練量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['１', '練量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['1e1', '練量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
    ['1,5', '練量は整数 2 桁、小数 2 桁以内の数値で入力してください。'],
  ])('練量 %s は誤り', (value, message) => {
    const s = setup();
    expect(issues(s, { batchVolume: value })).toEqual([{ field: 'batchVolume', message }]);
  });

  it('練量は小数 2 桁にそろえて保存する（2 → 2.00、007.5 → 7.50）。99.99 は通る', () => {
    const s = setup();
    createBatchOrThrow(s.batch, { batchVolume: '2' });
    createBatchOrThrow(s.batch, { batchVolume: '007.5', batchNo: 2, dailyBatchCount: 2 });
    createBatchOrThrow(s.batch, { batchVolume: '99.99', batchNo: 3, dailyBatchCount: 3 });
    const volumes = s.batch.screen
      .listForScreen('2026-12-01')
      .value?.batches.map((b) => b.batchVolume);
    expect(volumes).toEqual(['2.00', '7.50', '99.99']);
  });

  it('練量が 32 文字を超えると、桁の検査をせず、長さの誤り 1 件', () => {
    const s = setup();
    expect(issues(s, { batchVolume: '1'.repeat(33) })).toEqual([
      { field: 'batchVolume', message: '練量は 32 文字以内で入力してください。' },
    ]);
  });

  it('伝票のキーの形の誤り（出荷日・番号）は invalid_input', () => {
    const s = setup();
    expect(issues(s, { shipDate: '2026-02-30' })[0]?.field).toBe('shipDate');
    expect(issues(s, { shipDate: '1999-01-01' })[0]?.field).toBe('shipDate');
    expect(issues(s, { shipNo: 0 })[0]?.field).toBe('shipNo');
    expect(issues(s, { branchNo: 100 })[0]?.field).toBe('branchNo');
    expect(issues(s, { slipNo: 1000 })[0]?.field).toBe('slipNo');
  });
});

describe('明細の行（BR52.1）', () => {
  it('計量ビンマスタにないビンは誤り（ビン番号を示す）', () => {
    const s = setup();
    expect(issues(s, { lines: [line(12, '1', '1'), line(1, '1', '1')] })).toEqual([
      { field: 'lines[0].binNumber', message: 'ビン番号 12 は計量ビンマスタにありません。' },
    ]);
  });

  it('使用しないビン（登録済みでもない）に値を入れると誤り。値のない行は無視する', () => {
    const s = setup();
    expect(issues(s, { lines: [line(8, '1', '1'), line(1, '1', '1')] })).toEqual([
      {
        field: 'lines[0].binNumber',
        message: 'テスト材料8は使用しないビンのため、入力できません。',
      },
    ]);
    expect(issues(s, { lines: [line(8, '', ''), line(1, '1', '1')] })).toEqual([]);
  });

  it('同じビンが 2 回あると誤り', () => {
    const s = setup();
    expect(issues(s, { lines: [line(1, '1', '1'), line(1, '2', '2')] })).toEqual([
      { field: 'lines[1].binNumber', message: 'テスト材料1のビンが 2 回指定されています。' },
    ]);
  });

  it('ビン番号が整数でない行は誤り', () => {
    const s = setup();
    expect(issues(s, { lines: [{ settingValue: '1', measuredValue: '1' }] })[0]).toEqual({
      field: 'lines[0].binNumber',
      message: 'ビン番号は 1〜13 の整数で指定してください。',
    });
  });

  it('14 行以上は、行ごとの検査に入らず、lines の誤り 1 件だけ', () => {
    const s = setup();
    const rows = Array.from({ length: 14 }, () => line(1, 'x', 'x'));
    expect(issues(s, { lines: rows })).toEqual([
      { field: 'lines', message: '明細は 13 行までです。' },
    ]);
    expect(rowCount(s.db, 'batches')).toBe(0);
  });
});

describe('設定値と計量値の対（BR52.2）', () => {
  it('設定値だけ・計量値だけの空欄は、それぞれの誤り', () => {
    const s = setup();
    expect(issues(s, { lines: [line(1, '1', ''), line(3, '', '2')] })).toEqual([
      { field: 'lines[0].measuredValue', message: 'テスト材料1の計量値を入力してください。' },
      { field: 'lines[1].settingValue', message: 'テスト材料3の設定値を入力してください。' },
    ]);
  });

  it('骨材で、表面水率だけがあると、対の誤り', () => {
    const s = setup();
    expect(issues(s, { lines: [line(3, '', '', '2.5'), line(1, '1', '1')] })).toEqual([
      {
        field: 'lines[0].surfaceWaterRate',
        message: 'テスト材料3の表面水率を入れるときは、設定値と計量値も入力してください。',
      },
    ]);
  });

  it('入力のある行が 1 つもなければ、lines の誤り', () => {
    const s = setup();
    expect(issues(s, { lines: [line(1, '', ''), line(3, ' ', ' ')] })).toEqual([
      { field: 'lines', message: '設定値と計量値を 1 ビン以上入力してください。' },
    ]);
    expect(issues(s, { lines: [] })[0]?.field).toBe('lines');
    expect(issues(s, { lines: undefined })[0]?.field).toBe('lines');
  });
});

describe('値の桁（BR52.3）', () => {
  it.each([
    ['整数 6 桁', '123456', 1],
    ['小数が多い（ビン 1 は小数桁 0）', '1.5', 1],
    ['マイナス', '-1', 1],
    ['全角', '１', 1],
    ['指数', '1e2', 1],
    ['カンマ', '1,5', 1],
    ['小数桁 1 のビンで 2 桁', '1.25', 2],
  ])('%s は誤り', (_name, value, bin) => {
    const s = setup();
    const result = issues(s, { lines: [line(bin, value, '1')] });
    expect(result.map((r) => r.field)).toEqual(['lines[0].settingValue']);
    expect(result[0]?.message).toContain('整数 5 桁');
    expect(JSON.stringify(result)).not.toContain(value);
  });

  it('小数桁 0 のビンの文は「整数 5 桁の数値」。小数桁 1 は「小数 1 桁以内」', () => {
    const s = setup();
    expect(issues(s, { lines: [line(1, '1.5', '1')] })[0]?.message).toBe(
      'テスト材料1の設定値は整数 5 桁の数値で入力してください。',
    );
    expect(issues(s, { lines: [line(2, '1', '1.25')] })[0]?.message).toBe(
      'テスト材料2の計量値は整数 5 桁、小数 1 桁以内の数値で入力してください。',
    );
  });

  it('0・99999・先頭の 0 は通り、先頭の 0 だけ直して保存する（末尾の 0 は残す）', () => {
    const s = setup();
    const key = createBatchOrThrow(s.batch, {
      lines: [line(1, '0', '99999'), line(2, '007', '1.0'), line(3, '1', '1', '05.0')],
    });
    const lines = s.batch.screen.getBatch(key).value?.lines;
    expect(lines).toEqual([
      { binNumber: 1, settingValue: '0', measuredValue: '99999', surfaceWaterRate: null },
      { binNumber: 2, settingValue: '7', measuredValue: '1.0', surfaceWaterRate: null },
      { binNumber: 3, settingValue: '1', measuredValue: '1', surfaceWaterRate: '5.0' },
    ]);
  });

  it('32 文字を超える欄は、長さの誤り 1 件（桁の検査をしない）', () => {
    const s = setup();
    expect(issues(s, { lines: [line(1, '1'.repeat(33), '1')] })).toEqual([
      {
        field: 'lines[0].settingValue',
        message: 'テスト材料1の設定値は 32 文字以内で入力してください。',
      },
    ]);
  });

  it('修正で、保存済みの値と同じ値なら、ビンの小数桁を減らしたあとも通る。違う値は通らない', () => {
    const s = setup();
    const key = createBatchOrThrow(s.batch, { lines: [line(2, '1.5', '2.5')] });
    s.db.exec('UPDATE bins SET decimal_places = 0 WHERE bin_number = 2');
    const same = s.batch.batches.update(
      key,
      updateInput({ lines: [line(2, '1.50', '2.5')] }) as never,
    );
    expect(same.ok).toBe(true);
    expect(s.batch.screen.getBatch(key).value?.lines[0]?.settingValue).toBe('1.50');
    const other = s.batch.batches.update(
      key,
      updateInput({ lines: [line(2, '1.6', '2.5')] }) as never,
    );
    expect(other.errors.map((e) => e.field)).toEqual(['lines[0].settingValue']);
    // 登録では、同じ値でも許さない（保存済みの値がない）。
    const create = issues(s, { batchNo: 2, dailyBatchCount: 2, lines: [line(2, '1.5', '2')] });
    expect(create.map((r) => r.field)).toEqual(['lines[0].settingValue']);
  });
});

describe('表面水率は骨材だけ（BR52.4）', () => {
  it('骨材でないビンの行の表面水率は、1 件の誤りだけ（対の誤りを重ねない）', () => {
    const s = setup();
    const message = 'テスト材料1は骨材ではないため、表面水率は入力できません。';
    expect(issues(s, { lines: [line(1, '', '', '2'), line(3, '1', '1')] })).toEqual([
      { field: 'lines[0].surfaceWaterRate', message },
    ]);
    expect(issues(s, { lines: [line(1, '1', '1', '2')] })).toEqual([
      { field: 'lines[0].surfaceWaterRate', message },
    ]);
  });

  it.each([['100'], ['1.25'], ['-1'], ['x']])('骨材の表面水率 %s は誤り', (value) => {
    const s = setup();
    const result = issues(s, { lines: [line(3, '1', '1', value)] });
    expect(result).toEqual([
      {
        field: 'lines[0].surfaceWaterRate',
        message: 'テスト材料3の表面水率は整数 2 桁、小数 1 桁以内の数値で入力してください。',
      },
    ]);
  });

  it('骨材の表面水率は、空欄・99.9・0 が通る', () => {
    const s = setup();
    const key = createBatchOrThrow(s.batch, {
      lines: [line(3, '1', '1'), line(4, '1', '1', '99.9'), line(5, '1', '1', '0')],
    });
    expect(s.batch.screen.getBatch(key).value?.lines.map((l) => l.surfaceWaterRate)).toEqual([
      null,
      '99.9',
      '0',
    ]);
  });
});

describe('安全（NFR8.53・NFR8.55）', () => {
  it("' OR '1'='1 のような値は、検査の誤りになるだけで、表に影響しない", () => {
    const s = setup();
    const result = issues(s, { lines: [line(1, "' OR '1'='1", '1')] });
    expect(result[0]?.field).toBe('lines[0].settingValue');
    expect(rowCount(s.db, 'batches')).toBe(0);
    expect(rowCount(s.db, 'batch_lines')).toBe(0);
  });

  it('誤りの文に、入力された値（練量・時刻・設定値・表面水率）が出ない', () => {
    const s = setup();
    const result = s.batch.batches.create(
      batchInput({
        weighTime: '98:77',
        batchVolume: '8888888.123',
        lines: [line(1, '7777777', '6666666'), line(3, '5555.5', '4', '3333.3')],
      }) as never,
    );
    const text = JSON.stringify(result.errors);
    for (const value of ['98:77', '8888888', '7777777', '6666666', '5555.5', '3333.3']) {
      expect(text).not.toContain(value);
    }
  });
});
