import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { runReconcileCli } from '../../../tools/reconcile/run.ts';
import { importInto, makeFixture } from '../support/fixture.ts';
import type { Fixture } from '../support/fixture.ts';
import { sampleVehicleTruth, writeTruth } from '../support/handTruth.ts';
import { sampleShape } from '../support/legacyDb.ts';
import type { LegacyData, Row } from '../support/legacyDb.ts';
import { capture } from '../support/runTool.ts';

// NFR9.27〜NFR9.29: 取り込み・突き合わせの時間。ほかのテストと同時に動かさない（timing の実行）。
// カバレッジの計測は処理を遅くするので、計測付きの実行では測らない。
const COVERAGE_ON = Boolean(
  (globalThis as { __vitest_worker__?: { config?: { coverage?: { enabled?: boolean } } } })
    .__vitest_worker__?.config?.coverage?.enabled,
);
const run = COVERAGE_ON ? describe.skip : describe;

const SAMPLE_RUNS = 20;
const IMPORT_LIMIT_MS = 5_000;
const RECONCILE_LIMIT_MS = 60_000;
const KB_PER_MB = 1024;

const fixtures: Fixture[] = [];
afterAll(() => {
  for (const f of fixtures) f.cleanup();
});

function report(line: string): void {
  process.stdout.write('[u8 timing] ' + line + '\n');
}

run('NFR9.27: サンプルの規模の取り込みは 5 秒以内（20 回の最大）', () => {
  it('536 行規模で、20 回とも 5 秒以内。旧 DB の読みは 2 回の通し（検査・書き込み）× 9 表 = 18 回で、伝票の数によらず一定', async () => {
    const fixture = makeFixture(sampleShape());
    fixtures.push(fixture);
    const times: number[] = [];
    for (let i = 0; i < SAMPLE_RUNS; i += 1) {
      let reads = 0;
      const started = performance.now();
      importInto(
        fixture,
        { onRead: () => (reads += 1) },
        { targetPath: join(fixture.dir, 'target-' + String(i) + '.db') },
      );
      times.push(performance.now() - started);
      expect(reads).toBe(18);
    }
    const max = Math.max(...times);
    report(
      'import 536 rows: max ' + String(Math.round(max)) + ' ms of ' + String(SAMPLE_RUNS) + ' runs',
    );
    expect(max).toBeLessThanOrEqual(IMPORT_LIMIT_MS);
  }, 300_000);
});

run('NFR9.29: サンプルの規模の突き合わせは 60 秒以内', () => {
  it('36 伝票の納入書の突き合わせが、起動・ログイン・帳票・比べる・止めるまで通して 60 秒以内で、36 伝票を比べて差なし', async () => {
    const fixture = makeFixture(sampleShape());
    fixtures.push(fixture);
    importInto(fixture);
    const truth = writeTruth(fixture.dir, sampleVehicleTruth(36));
    const started = performance.now();
    const result = await capture(() =>
      runReconcileCli(
        ['--target', fixture.targetPath, '--truth', truth],
        {},
        { context: fixture.context },
      ),
    );
    const elapsed = performance.now() - started;
    report('reconcile 36 slips: ' + String(Math.round(elapsed)) + ' ms');
    // 36 伝票とも 1 項目（車番）だけの控え（complete なし）なので、差はないが「全件」にはならない（終了コード 1）。
    expect(result.code).toBe(1);
    expect(result.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 36 / 36');
    expect(result.stdout).toContain('差: 0');
    expect(elapsed).toBeLessThanOrEqual(RECONCILE_LIMIT_MS);
  }, 120_000);
});

// 動荷重 100,000 行（伝票 5,000・バッチ 20,000・1 バッチ 5 行）。21 日に分ける（1 日のバッチ累計は 999 まで）。
const BIG_DAYS = 21;
const BIG_SLIPS_PER_DAY = 248;
const BIG_BATCHES_PER_SLIP = 4;
const BIG_BINS = 5;

function bigData(): LegacyData {
  const base = sampleShape();
  const plans: Row[] = [];
  const slips: Row[] = [];
  const lines: Row[] = [];
  for (let d = 1; d <= BIG_DAYS; d += 1) {
    const date = '2026-12-' + String(d).padStart(2, '0');
    plans.push({
      SHUKKA_BI: date,
      SHUKKA_NO: 1,
      EDABAN: 1,
      KEIYAKU_CD: 'C0001',
      HAIGO_NO: 'M1',
      YOTEI_SURYO: '8.00',
      KAISHI_JIKOKU: '08:00',
      BIKO: null,
    });
    let batchCount = 0;
    for (let s = 1; s <= BIG_SLIPS_PER_DAY; s += 1) {
      const key = { SHUKKA_BI: date, SHUKKA_NO: 1, EDABAN: 1, RUIKEI_DAISU: s };
      slips.push({
        ...key,
        KEIYAKU_CD: 'C0001',
        HAIGO_NO: 'M1',
        SHA_BAN: 'テスト車' + String(s),
        SEIZO_RYO: '4.00',
        HATSU_JIKOKU: '09:00',
        TOJITSU_RUIKEI_DAISU: s,
      });
      for (let b = 1; b <= BIG_BATCHES_PER_SLIP; b += 1) {
        batchCount += 1;
        for (let bin = 1; bin <= BIG_BINS; bin += 1) {
          lines.push({
            ...key,
            BATCH_NO: b,
            BIN_NO: bin,
            RUIKEI_BATCH_NO: batchCount,
            KEIRYO_JIKOKU: '08:00',
            NERI_RYO: '2.00',
            SETTEI_CHI: '100.0',
            KEIRYO_CHI: '100.5',
            HYOMENSUI_RITSU: null,
          });
        }
      }
    }
  }
  return { ...base, T_YOTEI: plans, T_YOTEI_SHIJI: [], T_JISSEKI: slips, T_DOKAJU: lines };
}

run('NFR9.28（目安）: 大きな規模でも取り込める。時間とメモリは記録するだけ', () => {
  it('動荷重 100,000 行を、1 つの取引で取り込み、成功する（時間・メモリは失敗にしない）', () => {
    const data = bigData();
    expect(data.T_DOKAJU.length).toBeGreaterThanOrEqual(100_000);
    const fixture = makeFixture(data);
    fixtures.push(fixture);
    const started = performance.now();
    const result = importInto(fixture);
    const elapsed = performance.now() - started;
    const batchLines = result.summary.tables.find((t) => t.legacy === 'T_DOKAJU');
    expect(batchLines?.read).toBe(data.T_DOKAJU.length);
    expect(batchLines?.written).toBe(data.T_DOKAJU.length);
    // maxRSS は、キロバイト単位（Node の resourceUsage）。
    const maxRssMb = Math.round(process.resourceUsage().maxRSS / KB_PER_MB);
    report(
      'import ' +
        String(data.T_DOKAJU.length) +
        ' rows: ' +
        String(Math.round(elapsed)) +
        ' ms, maxRSS ' +
        String(maxRssMb) +
        ' MB',
    );
  }, 600_000);
});
