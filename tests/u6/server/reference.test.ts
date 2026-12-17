import { afterEach, describe, expect, it } from 'vitest';
import { countExecutions } from '../../u4/support/queryCounter.ts';
import {
  createBatchOrThrow,
  createSlipTarget,
  insertBatchDirect,
  insertSlipDirect,
  rowCount,
  setupBatch,
} from '../support/harness.ts';
import type { BatchSetup, CreatedBatchKey, SlipTarget } from '../support/harness.ts';

// BR55.1（C6 listBatchesOfSlips）と画面の読み出し（BR54.1・NFR9.15・NFR9.16・NFR8.56）。
const opened: BatchSetup[] = [];
afterEach(() => {
  while (opened.length > 0) opened.pop()?.db.close();
});

function setup(options: Parameters<typeof setupBatch>[0] = {}): BatchSetup {
  const s = setupBatch(options);
  opened.push(s);
  return s;
}

const slip = (shipNo: number, slipNo = 1, shipDate = '2026-12-01'): SlipTarget => ({
  shipDate,
  shipNo,
  branchNo: 1,
  slipNo,
});

describe('C6 listBatchesOfSlips', () => {
  it('伝票のキー順・バッチ数順に並べ、明細はビン番号順。値は保存した 10 進の文字のまま', () => {
    const s = setup();
    for (const n of [10, 2]) insertSlipDirect(s.db, slip(n), n);
    insertBatchDirect(s.db, { ...slip(10), batchNo: 1 }, 1, '08:00', [
      [3, '1.50', '2.0', '3.5'],
      [1, '007', '1', null],
    ]);
    insertBatchDirect(s.db, { ...slip(2), batchNo: 2 }, 3, '08:00');
    insertBatchDirect(s.db, { ...slip(2), batchNo: 1 }, 2, '08:00');
    const result = s.batch.reference.listBatchesOfSlips([slip(10), slip(2)]);
    expect(result.ok).toBe(true);
    expect(result.value?.map((r) => [r.batch.shipNo, r.batch.batchNo])).toEqual([
      [2, 1],
      [2, 2],
      [10, 1],
    ]);
    expect(result.value?.[2]?.lines).toEqual([
      { binNumber: 1, settingValue: '007', measuredValue: '1', surfaceWaterRate: null },
      { binNumber: 3, settingValue: '1.50', measuredValue: '2.0', surfaceWaterRate: '3.5' },
    ]);
    expect(result.value?.[2]?.batch.batchVolume).toBe('2.00');
  });

  it('同じキーの重複は除く。バッチがない伝票は結果に出ない', () => {
    const s = setup();
    insertSlipDirect(s.db, slip(1), 1);
    insertSlipDirect(s.db, slip(2), 2);
    insertBatchDirect(s.db, { ...slip(1), batchNo: 1 }, 1);
    const result = s.batch.reference.listBatchesOfSlips([slip(1), slip(1), slip(2)]);
    expect(result.value).toHaveLength(1);
  });

  it('形が正しくないキーは、例外にせず捨てる（範囲外・実在しない日付・整数でない）', () => {
    const s = setup();
    insertSlipDirect(s.db, slip(1), 1);
    insertBatchDirect(s.db, { ...slip(1), batchNo: 1 }, 1);
    const bad = [
      { ...slip(1), shipNo: 0 },
      { ...slip(1), shipDate: '2026-02-30' },
      { ...slip(1), slipNo: 1.5 },
      { ...slip(1), branchNo: 100 },
      { ...slip(1), shipNo: Number.NaN },
    ];
    expect(s.batch.reference.listBatchesOfSlips(bad)).toMatchObject({ ok: true, value: [] });
    expect(s.batch.reference.listBatchesOfSlips([...bad, slip(1)]).value).toHaveLength(1);
  });

  const keys = (count: number): SlipTarget[] =>
    Array.from({ length: count }, (_, i) => ({
      shipDate: '2026-12-01',
      shipNo: (i % 999) + 1,
      branchNo: Math.floor(i / 999) + 1,
      slipNo: 1,
    }));

  it.each([
    ['キー 0 件', () => [], 0],
    ['キー 1 件', () => keys(1), 2],
    ['キー 500 件', () => keys(500), 2],
    ['キー 501 件', () => keys(501), 4],
    ['同じキー 600 件', () => Array.from({ length: 600 }, () => keys(1)[0] as SlipTarget), 2],
    ['形が正しくないキーだけ', () => [{ ...keys(1)[0], shipNo: 0 } as SlipTarget], 0],
  ])('問い合わせの回数（%s）', (_name, make, expected) => {
    let counter: ReturnType<typeof countExecutions> | undefined;
    const s = setup({ prepareDb: (db) => (counter = countExecutions(db)) });
    counter?.reset();
    s.batch.reference.listBatchesOfSlips(make());
    expect(counter?.count()).toBe(expected);
  });

  it('参照は何も変更しない（前後で行の数が同じ）', () => {
    const s = setup();
    insertSlipDirect(s.db, slip(1), 1);
    insertBatchDirect(s.db, { ...slip(1), batchNo: 1 }, 1);
    s.batch.reference.listBatchesOfSlips([slip(1)]);
    expect([rowCount(s.db, 'batches'), rowCount(s.db, 'batch_lines')]).toEqual([1, 1]);
  });
});

describe('画面の読み出し（BR54.1・BR54.2）', () => {
  it('開いたときの表示日は、伝票がある最新の日。なければ今日（差し替えた Today）', () => {
    const s = setup({ batchHooks: { today: () => '2030-05-05' } });
    expect(s.batch.screen.listForScreen().value).toMatchObject({
      shipDate: '2030-05-05',
      dates: [],
    });
    insertSlipDirect(s.db, slip(1, 1, '2026-12-01'), 1);
    insertSlipDirect(s.db, slip(1, 1, '2026-12-09'), 1);
    const list = s.batch.screen.listForScreen().value;
    expect(list?.shipDate).toBe('2026-12-09');
    expect(list?.dates).toEqual(['2026-12-09', '2026-12-01']);
    expect(s.batch.screen.listForScreen('2026-12-01').value?.shipDate).toBe('2026-12-01');
  });

  it('一覧の行に、車番・配合番号・現場名を足し、伝票の選択肢に表示用の文を付ける', () => {
    const s = setup();
    const target = createSlipTarget(s);
    createBatchOrThrow(s.batch);
    const list = s.batch.screen.listForScreen('2026-12-01').value;
    expect(list?.batches[0]).toMatchObject({
      ...target,
      batchNo: 1,
      vehicleNumber: 'TEST-01',
      mixNumber: 'M001',
      siteName: 'テスト現場C0001',
    });
    expect(list?.slips[0]).toMatchObject({
      label: '001-01　伝票No 1　08:30　テスト現場C0001',
      mixName: 'テスト配合 A',
      quantity: '4.00',
      nextBatchNo: 2,
    });
    expect(list?.bins.map((b) => b.binNumber)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('伝票がない日は、伝票の選択肢が空で、配合・契約を読まない', () => {
    const s = setup();
    const list = s.batch.screen.listForScreen('2026-01-01').value;
    expect(list).toMatchObject({ batches: [], slips: [], nextDailyBatchCount: 1 });
  });

  it('並びは、計量時刻・当日累計バッチ数の順（時刻が同じなら通し番号）', () => {
    const s = setup();
    createSlipTarget(s);
    createBatchOrThrow(s.batch, { batchNo: 1, dailyBatchCount: 3, weighTime: '09:00' });
    createBatchOrThrow(s.batch, { batchNo: 2, dailyBatchCount: 2, weighTime: '09:00' });
    createBatchOrThrow(s.batch, { batchNo: 3, dailyBatchCount: 1, weighTime: '10:00' });
    const order = s.batch.screen.listForScreen('2026-12-01').value?.batches.map((b) => b.batchNo);
    expect(order).toEqual([2, 1, 3]);
  });

  function seedDay(s: BatchSetup, batches: number): void {
    // 10 伝票に分けてバッチを入れる（バッチ数は 1 伝票に 99 まで）。
    const per = Math.ceil(batches / 10);
    let daily = 1;
    for (let n = 1; n <= 10; n += 1) {
      insertSlipDirect(s.db, slip(n), n);
      for (let b = 1; b <= per && daily <= batches; b += 1) {
        insertBatchDirect(s.db, { ...slip(n), batchNo: b }, daily, '08:00', [
          [1, '1', '1', null],
          [3, '2', '2', '1.0'],
        ]);
        daily += 1;
      }
    }
  }

  it('問い合わせの回数は、バッチが 10 件の日と 100 件の日で同じで、7 回以内（出荷日を指定しても省略しても）', () => {
    let counter: ReturnType<typeof countExecutions> | undefined;
    const s = setup({ prepareDb: (db) => (counter = countExecutions(db)) });
    seedDay(s, 100);
    insertSlipDirect(s.db, slip(1, 1, '2026-12-02'), 1);
    for (let n = 1; n <= 10; n += 1) {
      insertBatchDirect(s.db, { ...slip(1, 1, '2026-12-02'), batchNo: n }, n);
    }
    const counts: number[] = [];
    for (const call of [
      () => s.batch.screen.listForScreen('2026-12-01'),
      () => s.batch.screen.listForScreen('2026-12-02'),
      () => s.batch.screen.listForScreen(),
    ]) {
      counter?.reset();
      expect(call().ok).toBe(true);
      counts.push(counter?.count() ?? -1);
    }
    expect(counts.every((c) => c <= 7)).toBe(true);
    expect(counts[0]).toBe(counts[1]);
  });

  it('バッチ 1 件の読み出しは 4 回以内（明細が何行でも）', () => {
    let counter: ReturnType<typeof countExecutions> | undefined;
    const s = setup({ prepareDb: (db) => (counter = countExecutions(db)) });
    createSlipTarget(s);
    const key: CreatedBatchKey = createBatchOrThrow(s.batch);
    counter?.reset();
    expect(s.batch.screen.getBatch(key).ok).toBe(true);
    expect(counter?.count()).toBeLessThanOrEqual(4);
  });

  it('バッチ 1 件の行は、使用中のビンと、登録済みで使用を外したビン', () => {
    const s = setup();
    createSlipTarget(s);
    const key = createBatchOrThrow(s.batch);
    s.db.exec('UPDATE bins SET is_in_use = 0 WHERE bin_number IN (1, 6)');
    const detail = s.batch.screen.getBatch(key).value;
    expect(detail?.bins.map((b) => b.binNumber)).toEqual([1, 2, 3, 4, 5, 7]);
    expect(detail?.lines.map((l) => l.binNumber)).toEqual([1, 3]);
  });
});
