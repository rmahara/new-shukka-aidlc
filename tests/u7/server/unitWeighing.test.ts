import { describe, expect, it } from 'vitest';
import { computeForward } from '../../../src/calc/index.ts';
import type { UnitWeighingReport } from '../../../src/shared/report.ts';
import {
  createReportHarness,
  createSlipTarget,
  get,
  insertBatchDirect,
  insertSlipDirect,
} from '../support/harness.ts';
import type { ReportHarness } from '../support/harness.ts';

// 手計算の根拠（配合 M001: 細骨材 3 ビンの配合表単位量 337 / 295 / 211、容積割増 1.015、練量 2.00）。
//  e = 337 × 1.015 = 342.055 → f = 342、k = f × 練量 = 684、m = 684 ÷ 2 ÷ 1.015 = 336.945… → 336.9（桁 0 の +1 = 1 桁）。

const URL = '/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2026-12-01';

function addBatch(h: ReportHarness, key: ReturnType<typeof createSlipTarget>, lines: unknown[]) {
  const created = h.batch.batches.create({
    ...key,
    batchNo: 1,
    dailyBatchCount: 1,
    weighTime: '08:30',
    batchVolume: '2',
    lines,
  } as never);
  expect(created.ok).toBe(true);
}

async function report(h: ReportHarness, url = URL): Promise<UnitWeighingReport> {
  const r = await get(h, url);
  expect(r.status).toBe(200);
  return r.body.value as UnitWeighingReport;
}

describe('単位量計量印字記録（BR61〜BR64）', () => {
  it('0 件の条件は、空の帳票（会社名は空・差の桁は 0・ページなし）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    const r = await report(h);
    expect(r).toMatchObject({
      slipCount: 0,
      pageCount: 0,
      slips: [],
      warnings: [],
      companyName: '',
      differenceDigits: 0,
      printCriteria: true,
    });
    expect(r.formulaLines).toHaveLength(22);
  });

  it('1 伝票・1 バッチ: ヘッダー 12 項目・列・行（手計算の値）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    const key = createSlipTarget(h);
    addBatch(h, key, [
      { binNumber: 3, settingValue: '674', measuredValue: '673' },
      { binNumber: 4, settingValue: '590', measuredValue: '591' },
    ]);
    const r = await report(h);
    const sheet = r.slips[0]!;
    expect(sheet.header.map((i) => [i.name, i.valueText])).toEqual([
      ['出荷日付', '2026/12/01'],
      ['施工者名', 'テスト施工'],
      ['配合番号', 'M001'],
      ['出荷No', '001-01'],
      ['現 場 名', 'テスト現場C0001'],
      ['呼 び 方', 'テスト配合 A'],
      ['伝票No', '1'],
      ['車    番', 'TEST-01'],
      ['製 造 量', '4.00'],
      ['容積割増', '1.015'],
      ['発 時 刻', '08:30'],
      ['時    刻', '08:30'],
    ]);
    expect(sheet.columns.map((c) => [c.binNumber, c.columnName])).toEqual([
      [3, '細骨材①'],
      [4, '細骨材②'],
      [5, '細骨材③'],
    ]);
    const row = (kind: string) => sheet.rows.find((x) => x.kind === kind)!;
    expect(row('planValue').cells).toEqual(['337', '295', '211']);
    expect(row('volumeGuaranteed').cells[0]).toBe('342.0550');
    expect(row('volumeGuaranteed').label).toBe('e 容積保証（1.015）');
    expect(row('rounded').cells).toEqual(['342', '299', '214']);
    expect(row('settingValue').cells).toEqual(['684', '598', '428']);
    expect(row('settingUnitQuantity').cells[0]).toBe('336.9');
    expect(row('capacityChanged').subLabel).toBe('(2.00m3)');
    expect(row('measuredValue').cells).toEqual(['673', '591', '']);
    expect(row('verdict').cells[0]).toBe('合格');
    expect(sheet.rows).toHaveLength(8 + 15 + 1);
    expect(sheet.pages).toEqual([
      { pageNo: 1, pageInSlip: 1, rowFrom: 0, rowTo: 23, rowScale: 1, showFormula: true },
    ]);
  });

  it('printCriteria=false は基準の行を作らない（行は 23）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    addBatch(h, createSlipTarget(h), [{ binNumber: 3, settingValue: '674', measuredValue: '673' }]);
    const r = await report(h, `${URL}&printCriteria=false`);
    expect(r.slips[0]!.rows.some((x) => x.kind === 'criterion')).toBe(false);
    expect(r.slips[0]!.rows).toHaveLength(23);
  });

  it('列に入りきらないビン・未使用のビンは警告に出し、値は入れない（BR62.3）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    const key = createSlipTarget(h);
    h.db
      .prepare(
        "INSERT INTO bins (bin_number, category, material_name, bin_symbol, decimal_places, is_in_use) VALUES (8, 4, 'テスト材料8', 'S8', 0, 1)",
      )
      .run();
    addBatch(h, key, [
      { binNumber: 3, settingValue: '674', measuredValue: '673' },
      { binNumber: 8, settingValue: '10', measuredValue: '10' },
      { binNumber: 7, settingValue: '10', measuredValue: '10' },
    ]);
    h.db.prepare('UPDATE bins SET is_in_use = 0 WHERE bin_number = 7').run();
    const r = await report(h);
    const prefix = '出荷日 2026-12-01 の出荷No 001-01 の伝票No 1: ';
    expect(r.warnings).toEqual([
      `${prefix}ビン 8（細骨材）は細骨材の列（3 列）に入りきらないため、帳票に出していません。`,
      `${prefix}ビン 7（粗骨材）は計量ビンマスタで未使用のため、帳票に出していません。`,
    ]);
    expect(r.slips[0]!.columns.map((c) => c.binNumber)).toEqual([3, 4, 5]);
  });

  it('動荷重がない伝票も、帳票になる（バッチ行なし・8 行）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    createSlipTarget(h);
    const r = await report(h);
    expect(r.slips[0]!.rows).toHaveLength(8 + 1);
    expect(r.pageCount).toBe(1);
  });

  it('ページ番号は、帳票全体の通し番号。バッチが増えるとページが増える', async () => {
    const h = await createReportHarness({ level: 'silent' });
    for (let slipNo = 1; slipNo <= 2; slipNo += 1) {
      insertSlipDirect(h.db, { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo }, slipNo);
    }
    for (let batchNo = 1; batchNo <= 6; batchNo += 1) {
      insertBatchDirect(
        h.db,
        { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1, batchNo },
        batchNo,
        '08:30',
        [[3, '100', '99', null]],
      );
    }
    const r = await report(h);
    // 6 バッチ: 8 + 15 × 6 + 1 = 99 行 > 89 行 → 2 ページ。2 伝票目は 1 ページ。
    expect(r.slips[0]!.pages.map((p) => [p.pageNo, p.pageInSlip])).toEqual([
      [1, 1],
      [2, 2],
    ]);
    expect(r.slips[1]!.pages.map((p) => p.pageNo)).toEqual([3]);
    expect(r.pageCount).toBe(3);
  });
});

describe('作れない伝票（BR60.4）', () => {
  it('1 件でも作れなければ全体が invalid_input。先頭 5 件と、ほかの件数を知らせる', async () => {
    const h = await createReportHarness({
      level: 'silent',
      reportHooks: {
        calc: {
          computeForward: (input) => {
            const ok = computeForward(input);
            return ok;
          },
          judge: () => ({
            ok: false,
            value: null,
            problems: [{ field: 'bins[0].settingTotal', message: 'テスト用の固定の文' }],
          }),
        },
      },
    });
    for (let i = 1; i <= 7; i += 1) {
      insertSlipDirect(h.db, { shipDate: '2026-12-01', shipNo: i, branchNo: 1, slipNo: 1 }, i);
    }
    const r = await get(h, URL);
    expect(r.status).toBe(400);
    expect(r.body.ok).toBe(false);
    expect(r.body.errors).toHaveLength(6);
    expect(r.body.errors[0].message).toBe(
      '出荷日 2026-12-01 の出荷No 001-01 の伝票No 1 の帳票を作れませんでした。',
    );
    expect(r.body.errors[0].details.problems).toEqual(['bins[0].settingTotal']);
    expect(r.body.errors[5].message).toBe('ほかに 2 件の伝票も作れませんでした。');
  });

  it('u2 の例外は、固定の文の unexpected。値・cause を出さない', async () => {
    const h = await createReportHarness({
      reportHooks: {
        calc: {
          judge: () => {
            throw new Error('SECRET-VALUE-12345');
          },
        },
      },
    });
    createSlipTarget(h);
    const r = await get(h, URL);
    expect(r.status).toBe(500);
    expect(JSON.stringify(r.body)).not.toContain('SECRET');
    expect(h.logLines.join('\n')).not.toContain('SECRET');
    expect(h.logLines.join('\n')).toContain('"stage":"judge"');
  });
});

describe('逆算の結果にバッチがない（想定外）', () => {
  it('空の値にせず、固定の文の unexpected にする（stage は backward）', async () => {
    const h = await createReportHarness({
      reportHooks: {
        calc: {
          computeBackward: () => ({
            ok: true,
            value: { perBatch: [], backwardMixValues: [] },
            problems: [],
          }),
        },
      },
    });
    addBatch(h, createSlipTarget(h), [{ binNumber: 3, settingValue: '674', measuredValue: '673' }]);
    const r = await get(h, URL);
    expect(r.status).toBe(500);
    expect(r.body.ok).toBe(false);
    expect(r.body.errors[0].kind).toBe('unexpected');
    expect(h.logLines.join('\n')).toContain('"stage":"backward"');
  });
});

describe('遅い帳票の記録（NFR8.66）', () => {
  it('5 秒を超え、100 伝票以下なら warn。時間と件数だけで、値は出ない', async () => {
    let tick = 0;
    const h = await createReportHarness({
      reportHooks: {
        // 呼ぶたびに 6 秒進む時計: 全体が 5 秒を超える。
        now: () => {
          tick += 6000;
          return tick;
        },
      },
    });
    addBatch(h, createSlipTarget(h), [{ binNumber: 3, settingValue: '674', measuredValue: '673' }]);
    h.logLines.length = 0;
    const r = await get(h, URL);
    expect(r.status).toBe(200);
    const lines = h.logLines.filter((l) => l.includes('report.read'));
    expect(lines).toHaveLength(1);
    const entry = JSON.parse(lines[0]!);
    expect(entry.level).toBe(40);
    expect(entry.durationMs).toBeGreaterThan(5000);
    expect(entry).toMatchObject({ slipCount: 1, result: 'ok' });
    expect(typeof entry.readMs).toBe('number');
    expect(typeof entry.buildMs).toBe('number');
    const joined = lines[0]!;
    expect(joined).not.toContain('TEST-01');
    expect(joined).not.toContain('テスト現場');
    expect(joined).not.toContain('674');
  });

  it('5 秒以内なら info', async () => {
    const h = await createReportHarness();
    createSlipTarget(h);
    h.logLines.length = 0;
    await get(h, URL);
    const entry = JSON.parse(h.logLines.filter((l) => l.includes('report.read'))[0]!);
    expect(entry.level).toBe(30);
  });
});

describe('上限（BR61.1）', () => {
  it('伝票が 501 件を超えると invalid_input（field は shipDateFrom）', async () => {
    const h = await createReportHarness({ level: 'silent' });
    h.db.transaction(() => {
      for (let shipNo = 1; shipNo <= 501; shipNo += 1) {
        insertSlipDirect(h.db, { shipDate: '2026-12-01', shipNo, branchNo: 1, slipNo: 1 }, shipNo);
      }
    })();
    const r = await get(h, URL);
    expect(r.status).toBe(400);
    expect(r.body.errors[0].field).toBe('shipDateFrom');
    expect(r.body.errors[0].message).toContain('500 件を超えています');
  });
});
