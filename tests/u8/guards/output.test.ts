import { describe, expect, it } from 'vitest';
import { dataError } from '../../../tools/common/errors.ts';
import {
  differenceLines,
  printDifferences,
  printFailure,
  printImportSummary,
  printNotice,
  printReconcileSummary,
} from '../../../tools/common/output.ts';
import type { Difference, ImportSummary, ReconcileSummary } from '../../../tools/common/summary.ts';
import { capture } from '../support/runTool.ts';

const MARKER = 'ZZ-MARKER-7Q';

const importSummary: ImportSummary = {
  tables: [{ legacy: 'M_BIN', read: 5, target: 'bins', written: 5 }],
  paddedByColumn: { 'plans.planned_quantity': 1 },
  elapsedMs: 12,
};

const reconcileSummary: ReconcileSummary = {
  slipsCompared: 1,
  slipsInDb: 3,
  valuesCompared: 10,
  matched: 10,
  differences: 0,
  notCompared: 2,
  warningSlips: 0,
  fullCoverage: false,
  partialSlips: 1,
  uncoveredDecimalPlaces: [3],
  elapsedMs: 5,
};

function diff(n: number): Difference {
  return {
    shipDate: '2026-12-01',
    shipNo: 1,
    branchNo: 1,
    slipNo: n,
    report: 'delivery-note',
    item: 'volumeText',
    batchNo: null,
    expected: '4.50',
    actual: '4.5',
    kind: 'mismatch',
  };
}

// 型のテスト: 値を渡せる引数がない。tsc（npm run typecheck）が、次の行の @ts-expect-error を確かめる。
export function typeChecks(): void {
  // @ts-expect-error 自由な文字は渡せない
  printNotice('自由な文');
  // @ts-expect-error 値を持つ項目は、要約の型にない
  const bad: ImportSummary = { ...importSummary, vehicleNumber: 'x' };
  void bad;
  // @ts-expect-error 失敗の知らせは ToolError だけを受ける
  printFailure('free text');
}

describe('出力（output.ts）', () => {
  it('要約の項目が固定されている（型に無い項目は、出力に出ない）', async () => {
    const sneaky = { ...importSummary, vehicleNumber: MARKER } as ImportSummary;
    const run = await capture(() => {
      printImportSummary(sneaky);
      return 0;
    });
    expect(run.all).not.toContain(MARKER);
    expect(run.stdout).toContain('M_BIN 5 件 → bins 5 件');
  });

  it('突き合わせの要約は、先頭の固定の 1 行で「未達」と分かる', async () => {
    const run = await capture(() => {
      printReconcileSummary(reconcileSummary);
      return 0;
    });
    expect(run.stdout.split('\n')[0]).toBe('FR9.3 は未達。比べた 1 / 3');
  });

  it('全件を比べたときは、別の固定の 1 行が先頭に出る', async () => {
    const run = await capture(() => {
      printReconcileSummary({ ...reconcileSummary, fullCoverage: true, slipsCompared: 3 });
      return 0;
    });
    expect(run.stdout.split('\n')[0]).toBe('全件を比べた（3 / 3）');
  });

  it('失敗の知らせは、固定の文と、理由の種類・表・列・キーだけ', async () => {
    const error = dataError(
      [{ table: 'plans', column: 'ship_no', key: '2026-12-01/1/1', reason: 'range' }],
      3,
    );
    const run = await capture(() => {
      printFailure(error);
      return 0;
    });
    expect(run.stderr).toContain('[range] plans.ship_no key=2026-12-01/1/1');
    expect(run.stderr).toContain('ほか 3 件');
  });

  it('差の一覧は、先頭に注意の行があり、画面は 200 件まで・総数が出る', async () => {
    const all = Array.from({ length: 250 }, (_v, i) => diff(i + 1));
    const run = await capture(() => {
      printDifferences(all);
      return 0;
    });
    const lines = run.stdout.split('\n');
    expect(lines[0]).toBe('この出力には、実在のデータが含まれうる。コミットしない');
    expect(lines.filter((l) => l.startsWith('  [mismatch]'))).toHaveLength(200);
    expect(run.stdout).toContain('総数 250');
    expect(differenceLines([diff(1)])[0]).toBe(lines[0]);
  });
});
