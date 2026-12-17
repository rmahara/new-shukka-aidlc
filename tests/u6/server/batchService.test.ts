import { fail } from '../../../src/shared/result.ts';
import { createBatchModule } from '../../../src/server/batch/index.ts';
import { afterEach, describe, expect, it } from 'vitest';
import {
  batchInput,
  createBatchOrThrow,
  createSlipTarget,
  firstKind,
  insertBatchDirect,
  insertSlipDirect,
  rowCount,
  setupBatch,
  updateInput,
} from '../support/harness.ts';
import type { BatchSetup, BatchSetupOptions } from '../support/harness.ts';

// BR50.3・BR51.1〜BR51.4・BR52.5・BR53.1（AC5.1.x・AC5.2.3・NFR7.35〜NFR7.37）。
const opened: BatchSetup[] = [];
afterEach(() => {
  while (opened.length > 0) opened.pop()?.db.close();
});

function setup(options: BatchSetupOptions = {}): BatchSetup {
  const s = setupBatch(options);
  opened.push(s);
  createSlipTarget(s);
  return s;
}

const line = (binNumber: number, setting: string, measured: string, surface?: string) => ({
  binNumber,
  settingValue: setting,
  measuredValue: measured,
  ...(surface === undefined ? {} : { surfaceWaterRate: surface }),
});

function snapshot(s: BatchSetup): unknown {
  return {
    batches: s.db.prepare('SELECT * FROM batches ORDER BY 1,2,3,4,5').all(),
    lines: s.db.prepare('SELECT * FROM batch_lines ORDER BY 1,2,3,4,5,6').all(),
  };
}

describe('登録', () => {
  it('バッチと、設定値が入っている行だけの明細を保存し、キーを返す', () => {
    const s = setup();
    const key = createBatchOrThrow(s.batch, {
      lines: [line(1, '100', '99'), { binNumber: 2 }, line(3, '300', '298', '3.5')],
    });
    expect(key).toEqual({ shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1, batchNo: 1 });
    const detail = s.batch.screen.getBatch(key).value;
    expect(detail?.batch).toEqual({
      ...key,
      dailyBatchCount: 1,
      weighTime: '08:30',
      batchVolume: '2.00',
    });
    expect(detail?.lines.map((l) => l.binNumber)).toEqual([1, 3]);
  });

  it('伝票がなければ conflict（旧システムの文）。何も保存しない', () => {
    const s = setup();
    const result = s.batch.batches.create(batchInput({ slipNo: 5 }) as never);
    expect(firstKind(result)).toBe('conflict');
    expect(result.errors[0]?.message).toBe(
      '出荷日 2026-12-01 の出荷No 001-01 の伝票No 5 の出荷実績がありません（ほかの利用者が削除したかもしれません）。',
    );
    expect(rowCount(s.db, 'batches')).toBe(0);
  });

  it('バッチ数の重複は、field つきの duplicate（次の番号を示す）。何も変わらない', () => {
    const s = setup();
    createBatchOrThrow(s.batch);
    createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2 });
    const before = snapshot(s);
    const result = s.batch.batches.create(batchInput({ batchNo: 1, dailyBatchCount: 9 }) as never);
    expect(result.errors[0]).toMatchObject({ kind: 'duplicate', field: 'batchNo' });
    expect(result.errors[0]?.message).toBe(
      'バッチ数 1 は、出荷No 001-01 の伝票No 1 ですでに使っています。バッチ数は伝票の中の番号です。ほかの番号（次の番号は 3）を入力してください。',
    );
    expect(snapshot(s)).toEqual(before);
  });

  it('当日累計バッチ数の重複は、別の伝票でも、field つきの duplicate', () => {
    const s = setup();
    insertSlipDirect(s.db, { shipDate: '2026-12-01', shipNo: 2, branchNo: 1, slipNo: 1 }, 2);
    createBatchOrThrow(s.batch, { dailyBatchCount: 4 });
    const result = s.batch.batches.create(
      batchInput({ shipNo: 2, batchNo: 1, dailyBatchCount: 4 }) as never,
    );
    expect(result.errors[0]).toMatchObject({ kind: 'duplicate', field: 'dailyBatchCount' });
    expect(result.errors[0]?.message).toBe(
      '当日累計バッチ数 4 は、この出荷日に 出荷No 001-01 の伝票No 1 で使っています。当日累計バッチ数は 1 日の通し番号です。ほかの番号（次の番号は 5）を入力してください。',
    );
    expect(rowCount(s.db, 'batches')).toBe(1);
  });

  it('当日累計バッチ数は出荷日ごと。別の出荷日なら同じ番号でよい', () => {
    const s = setup();
    insertSlipDirect(s.db, { shipDate: '2026-12-02', shipNo: 1, branchNo: 1, slipNo: 1 }, 1);
    createBatchOrThrow(s.batch, { dailyBatchCount: 4 });
    expect(
      s.batch.batches.create(batchInput({ shipDate: '2026-12-02', dailyBatchCount: 4 }) as never)
        .ok,
    ).toBe(true);
  });

  it('両方が重なっていても、返すのは先に当たった 1 つ（バッチ数）', () => {
    const s = setup();
    createBatchOrThrow(s.batch);
    const result = s.batch.batches.create(batchInput() as never);
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]?.field).toBe('batchNo');
  });

  it('最大のバッチ数 99 の重複は、文に「次の番号」を出さない', () => {
    const s = setup();
    createBatchOrThrow(s.batch, { batchNo: 99 });
    const result = s.batch.batches.create(batchInput({ batchNo: 99, dailyBatchCount: 9 }) as never);
    expect(result.errors[0]?.message).toContain('使っていない番号を入力してください。');
    expect(result.errors[0]?.message).not.toContain('次の番号は');
  });

  it('当日累計バッチ数 999 の重複も、文に「次の番号」を出さない', () => {
    const s = setup();
    createBatchOrThrow(s.batch, { dailyBatchCount: 999 });
    const result = s.batch.batches.create(
      batchInput({ batchNo: 2, dailyBatchCount: 999 }) as never,
    );
    expect(result.errors[0]?.message).not.toContain('次の番号は');
  });

  it('本文の伝票のキーを使い、本文にない値は検査する（バッチ数は利用者が決める。自動で振らない）', () => {
    const s = setup();
    const result = s.batch.batches.create(batchInput({ batchNo: undefined }) as never);
    expect(result.errors.map((e) => e.field)).toEqual(['batchNo']);
    expect(createBatchOrThrow(s.batch, { batchNo: 7 }).batchNo).toBe(7);
  });
});

describe('番号の初期値と欠番（BR51.1〜BR51.3）', () => {
  function initial(s: BatchSetup): { daily: number | null; next: number | null } {
    const list = s.batch.screen.listForScreen('2026-12-01').value;
    return { daily: list?.nextDailyBatchCount ?? null, next: list?.slips[0]?.nextBatchNo ?? null };
  }

  it('バッチがなければ 1・1。あれば、最大 + 1', () => {
    const s = setup();
    expect(initial(s)).toEqual({ daily: 1, next: 1 });
    createBatchOrThrow(s.batch, { batchNo: 3, dailyBatchCount: 8 });
    expect(initial(s)).toEqual({ daily: 9, next: 4 });
  });

  it('欠番は詰めない: 2 を削除して 3 が残れば、初期値は 4。最大を削除すれば、同じ番号', () => {
    const s = setup();
    for (const n of [1, 2, 3]) createBatchOrThrow(s.batch, { batchNo: n, dailyBatchCount: n });
    s.batch.batches.delete({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      slipNo: 1,
      batchNo: 2,
    });
    expect(initial(s)).toEqual({ daily: 4, next: 4 });
    s.batch.batches.delete({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      slipNo: 1,
      batchNo: 3,
    });
    expect(initial(s)).toEqual({ daily: 2, next: 2 });
    // 欠番（2）を、重複でなければ入れられる。
    expect(createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2 }).batchNo).toBe(2);
  });

  it('当日累計バッチ数は、伝票をまたいで通す', () => {
    const s = setup();
    insertSlipDirect(s.db, { shipDate: '2026-12-01', shipNo: 2, branchNo: 1, slipNo: 1 }, 2);
    createBatchOrThrow(s.batch, { dailyBatchCount: 5 });
    createBatchOrThrow(s.batch, { shipNo: 2, dailyBatchCount: 6 });
    const list = s.batch.screen.listForScreen('2026-12-01').value;
    expect(list?.nextDailyBatchCount).toBe(7);
    expect(list?.slips.map((c) => c.nextBatchNo)).toEqual([2, 2]);
  });

  it('初期値が上限を超えるときは null（空にする）', () => {
    const s = setup();
    insertBatchDirect(
      s.db,
      { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1, batchNo: 99 },
      999,
    );
    expect(initial(s)).toEqual({ daily: null, next: null });
  });
});

describe('修正（BR52.5）', () => {
  it('バッチ単位の値を UPDATE し、明細を入れ替える。空欄にした行は消え、rowid は変わらない', () => {
    const s = setup();
    const key = createBatchOrThrow(s.batch, {
      lines: [
        line(1, '1', '1'),
        line(2, '2', '2'),
        line(3, '3', '3', '1.0'),
        line(4, '4', '4'),
        line(5, '5', '5'),
        line(6, '6', '6'),
      ],
    });
    const rowid = s.db.prepare('SELECT rowid FROM batches').get();
    const result = s.batch.batches.update(
      key,
      updateInput({
        dailyBatchCount: 9,
        weighTime: '10:20',
        batchVolume: '3.5',
        lines: [line(1, '10', '9'), line(2, '', ''), line(3, '30', '29'), line(6, '60', '59')],
      }) as never,
    );
    expect(result.ok).toBe(true);
    expect(s.db.prepare('SELECT rowid FROM batches').get()).toEqual(rowid);
    const detail = s.batch.screen.getBatch(key).value;
    expect(detail?.batch).toMatchObject({
      dailyBatchCount: 9,
      weighTime: '10:20',
      batchVolume: '3.50',
    });
    expect(detail?.lines.map((l) => [l.binNumber, l.settingValue, l.surfaceWaterRate])).toEqual([
      [1, '10', null],
      [3, '30', null],
      [6, '60', null],
    ]);
  });

  it('自分と同じ当日累計バッチ数なら成功。別のバッチの番号は duplicate（field つき）', () => {
    const s = setup();
    const a = createBatchOrThrow(s.batch, { batchNo: 1, dailyBatchCount: 1 });
    createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2 });
    expect(s.batch.batches.update(a, updateInput({ dailyBatchCount: 1 }) as never).ok).toBe(true);
    const clash = s.batch.batches.update(a, updateInput({ dailyBatchCount: 2 }) as never);
    expect(clash.errors[0]).toMatchObject({ kind: 'duplicate', field: 'dailyBatchCount' });
    expect(s.batch.screen.getBatch(a).value?.batch.dailyBatchCount).toBe(1);
  });

  it('宛先がなければ not_found（旧システムの文）', () => {
    const s = setup();
    const result = s.batch.batches.update(
      { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1, batchNo: 4 },
      updateInput() as never,
    );
    expect(firstKind(result)).toBe('not_found');
    expect(result.errors[0]?.message).toBe(
      '出荷日 2026-12-01 の出荷No 001-01 の伝票No 1 のバッチ数 4 がありません（ほかの利用者が削除したかもしれません）。',
    );
  });

  it('検査の誤りがあれば、バッチも明細も変わらない', () => {
    const s = setup();
    const key = createBatchOrThrow(s.batch);
    const before = snapshot(s);
    const result = s.batch.batches.update(
      key,
      updateInput({ weighTime: '99:99', lines: [] }) as never,
    );
    expect(result.errors.map((e) => e.field)).toEqual(['weighTime', 'lines']);
    expect(snapshot(s)).toEqual(before);
  });
});

describe('削除（BR53.1）', () => {
  it('制限なく削除でき、明細も消える。ほかのバッチの明細は残る', () => {
    const s = setup();
    const a = createBatchOrThrow(s.batch);
    createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2 });
    expect(s.batch.batches.delete(a).ok).toBe(true);
    expect(rowCount(s.db, 'batches')).toBe(1);
    expect(rowCount(s.db, 'batch_lines')).toBe(2);
    expect(s.batch.screen.getBatch(a).errors[0]?.kind).toBe('not_found');
  });

  it('存在しないバッチの削除は not_found。データは変わらない', () => {
    const s = setup();
    createBatchOrThrow(s.batch);
    const before = snapshot(s);
    const result = s.batch.batches.delete({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      slipNo: 1,
      batchNo: 9,
    });
    expect(firstKind(result)).toBe('not_found');
    expect(snapshot(s)).toEqual(before);
  });
});

describe('途中の失敗で何も残らない（NFR7.35・NFR7.36・NFR7.40）', () => {
  it('登録で、明細の 2 行目の前に例外が出ると、バッチも明細も残らない。次の登録は同じ番号で成功する', () => {
    let boom = true;
    const s = setup({
      batchHooks: {
        beforeLineWrite: (index) => {
          if (boom && index === 1) throw new Error('boom');
        },
      },
    });
    expect(() => s.batch.batches.create(batchInput() as never)).toThrow();
    expect(rowCount(s.db, 'batches')).toBe(0);
    expect(rowCount(s.db, 'batch_lines')).toBe(0);
    expect(s.db.inTransaction).toBe(false);
    boom = false;
    expect(createBatchOrThrow(s.batch).batchNo).toBe(1);
  });

  it('修正で、入れ直しの 2 行目の前に例外が出ると、元のバッチ単位の値と元の明細が残る', () => {
    let boom = false;
    const s = setup({
      batchHooks: {
        beforeLineWrite: (index) => {
          if (boom && index === 1) throw new Error('boom');
        },
      },
    });
    const key = createBatchOrThrow(s.batch);
    const before = snapshot(s);
    boom = true;
    expect(() =>
      s.batch.batches.update(
        key,
        updateInput({
          dailyBatchCount: 5,
          weighTime: '11:11',
          lines: [line(1, '8', '8'), line(2, '9', '9')],
        }) as never,
      ),
    ).toThrow();
    expect(snapshot(s)).toEqual(before);
  });

  it('重複・伝票がない・検査の誤りのとき、何も増えない', () => {
    const s = setup();
    createBatchOrThrow(s.batch);
    const before = snapshot(s);
    s.batch.batches.create(batchInput() as never);
    s.batch.batches.create(batchInput({ slipNo: 9 }) as never);
    s.batch.batches.create(batchInput({ batchNo: 2, weighTime: 'x' }) as never);
    expect(snapshot(s)).toEqual(before);
  });
});

describe('他のユニットの読み出しの失敗は隠さない（想定外の失敗。検査の誤りにしない）', () => {
  function withFailingBins(s: BatchSetup) {
    const reference = Object.create(s.master.reference) as typeof s.master.reference;
    reference.listBins = () => fail('unexpected', 'x');
    return createBatchModule(s.db, { ...s.master, reference }, s.slip);
  }

  it('ビンの読み出しが失敗したら、登録・修正・画面の読み出しは投げる。「マスタにありません」の誤りにならず、何も保存しない', () => {
    const s = setup();
    const key = createBatchOrThrow(s.batch);
    const broken = withFailingBins(s);
    const before = snapshot(s);
    expect(() =>
      broken.batches.create(batchInput({ batchNo: 2, dailyBatchCount: 2 }) as never),
    ).toThrow();
    expect(() => broken.batches.update(key, updateInput() as never)).toThrow();
    expect(() => broken.screen.listForScreen('2026-12-01')).toThrow();
    expect(() => broken.screen.getBatch(key)).toThrow('計量ビンのマスタを読み出せませんでした');
    expect(snapshot(s)).toEqual(before);
    expect(s.db.inTransaction).toBe(false);
  });

  it('バッチ単位の検査の誤りがあるときの明細の検査も、同じに投げる', () => {
    const s = setup();
    const broken = withFailingBins(s);
    expect(() => broken.batches.create(batchInput({ weighTime: 'x' }) as never)).toThrow();
  });
});
