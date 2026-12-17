import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  contractInput,
  mixInput,
  reflectedFineLines,
  seedBins,
  seedMix,
} from '../support/builders.ts';
import { call, createMasterHarness } from '../support/harness.ts';
import type { MasterHarness } from '../support/harness.ts';

// NFR9.2・NFR9.4・NFR9.5・NFR7.12: サンプルの規模での時間の目標。HTTP の入口（inject）から、データベースまで通して測る。
// 読み出し 200 回の平均 50 ミリ秒以内、書き込み 100 回の平均 200 ミリ秒以内、反映 100 回の平均 100 ミリ秒以内、
// 契約 1,000 件・配合 1,000 件の一覧が 1 秒以内。ほかのテストと同時に動かさない（vitest.config.ts の timing の実行）。
const READ_COUNT = 200;
const WRITE_COUNT = 100;
const REFLECT_COUNT = 100;
const READ_LIMIT_MS = 50;
const WRITE_LIMIT_MS = 200;
const REFLECT_LIMIT_MS = 100;
const LIST_LIMIT_MS = 1000;
const LIST_SIZE = 1000;

// カバレッジの計測（v8）は処理を遅くするため、計測付きの実行（npm run check）では測らない。
// 測るときは `npx vitest run --project timing tests/u3/timing`。
const COVERAGE_ON = Boolean(
  (globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } })
    .__vitest_worker__?.config?.coverage?.enabled,
);

let h: MasterHarness;

beforeAll(async () => {
  h = await createMasterHarness({ level: 'silent' });
  seedBins(h.master);
  seedMix(h.master);
  await call(h, 'POST', '/api/contracts', 'admin', contractInput());
});

afterAll(async () => {
  await h.app.close();
});

async function averageMs(count: number, run: (i: number) => Promise<void>): Promise<number> {
  const start = performance.now();
  for (let i = 0; i < count; i += 1) await run(i);
  return (performance.now() - start) / count;
}

describe.skipIf(COVERAGE_ON)('マスタの性能（サンプルの規模）', () => {
  it('読み出し（使用状況・契約の一覧）200 回の平均が 50 ミリ秒以内（NFR9.2）', async () => {
    const average = await averageMs(READ_COUNT, async (i) => {
      const res =
        i % 2 === 0
          ? await call(h, 'GET', '/api/bins/3/usage', 'user')
          : await call(h, 'GET', '/api/contracts', 'user');
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(READ_LIMIT_MS);
  });

  it('書き込み（契約の修正）100 回の平均が 200 ミリ秒以内（NFR9.4）', async () => {
    const average = await averageMs(WRITE_COUNT, async (i) => {
      const res = await call(
        h,
        'PUT',
        '/api/contracts/C0001',
        'admin',
        contractInput({ remarks: `テスト備考${i}` }),
      );
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(WRITE_LIMIT_MS);
  });

  it('書き込み（配合の修正。ビン別の値の保存と、反映の一致の確認を含む）の平均も 200 ミリ秒以内', async () => {
    const average = await averageMs(WRITE_COUNT, async (i) => {
      const res = await call(
        h,
        'PUT',
        '/api/mixes/M001',
        'admin',
        mixInput({ remarks: `テスト${i}`, lines: reflectedFineLines() }),
      );
      expect(res.status).toBe(200);
    });
    expect(average).toBeLessThanOrEqual(WRITE_LIMIT_MS);
  });

  it('反映 100 回の平均が 100 ミリ秒以内（NFR9.5）', async () => {
    const lines = reflectedFineLines().map((l) => ({
      binNumber: l['binNumber'],
      ratio: l['ratio'],
      unitQuantity: l['unitQuantity'],
    }));
    const average = await averageMs(REFLECT_COUNT, async () => {
      const res = await call(h, 'POST', '/api/mixes/reflect', 'admin', {
        mixNumber: 'M001',
        lines,
      });
      expect(res.status).toBe(200);
      const row = res.body.value.tableUnitQuantities.find(
        (t: { binNumber: number }) => t.binNumber === 3,
      );
      expect(row.tableUnitQuantity).toBe('337');
    });
    expect(average).toBeLessThanOrEqual(REFLECT_LIMIT_MS);
  });

  it('契約 1,000 件・配合 1,000 件の一覧が、それぞれ 1 秒以内（NFR7.12）', async () => {
    for (let i = 2; i <= LIST_SIZE; i += 1) {
      const code = `C${String(i).padStart(4, '0')}`;
      expect(h.master.contracts.create(contractInput({ contractCode: code }) as never).ok).toBe(
        true,
      );
      const mix = mixInput({
        mixNumber: `M${String(i).padStart(4, '0')}`,
        lines: reflectedFineLines(),
      });
      expect(h.master.mixes.create(mix as never).ok).toBe(true);
    }
    let start = performance.now();
    const contracts = await call(h, 'GET', '/api/contracts', 'user');
    expect(performance.now() - start).toBeLessThanOrEqual(LIST_LIMIT_MS);
    expect(contracts.body.value).toHaveLength(LIST_SIZE);

    start = performance.now();
    const mixes = await call(h, 'GET', '/api/mixes', 'user');
    expect(performance.now() - start).toBeLessThanOrEqual(LIST_LIMIT_MS);
    expect(mixes.body.value).toHaveLength(LIST_SIZE);
  });
});
