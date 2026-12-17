import { openDatabase } from '../../src/server/db/database.ts';
import { createBatchModule } from '../../src/server/batch/index.ts';
import { createDeletionGuardPort, createMasterModule } from '../../src/server/master/index.ts';
import { createPlanModule, createPlanUsagePort } from '../../src/server/plan/index.ts';
import { createReportModule } from '../../src/server/report/index.ts';
import { DEFAULT_LAYOUT } from '../../src/server/report/layout.ts';
import type { LayoutFit } from '../../src/server/report/layout.ts';
import { createSlipModule, createSlipUsagePort } from '../../src/server/slip/index.ts';
import type { SlipSheet } from '../../src/shared/report.ts';
import { unitWeighingOutcome } from './reportResult.ts';
import { collectByRanges } from './ranges.ts';
import type { FetchRange } from './ranges.ts';
import { slipKeyId } from './truthSchema.ts';

// 補助の経路: HTTP を通さず、u7 のサービスを直接呼ぶ。ページ分けの方式（`exact-integer`・`legacy-float32`）を切り替えて、
// どちらが旧アプリの結果に合うかを比べるために使う（HTTP の経路は、サーバーの既定の方式で固定）。

function sheetsById(sheets: readonly SlipSheet[]): Map<string, SlipSheet> {
  return new Map(sheets.map((s) => [slipKeyId(s), s]));
}

/** コピーの DB（一時のコピー。書き込みは起きない）から、全伝票の単位量計量印字記録を、指定の方式で作る。 */
export async function sheetsInProcess(
  copyPath: string,
  dates: readonly string[],
  fit: LayoutFit,
): Promise<Map<string, SlipSheet>> {
  const db = openDatabase(copyPath);
  try {
    const guard = createDeletionGuardPort(db);
    const master = createMasterModule(db, guard);
    const plan = createPlanModule(db, master, createPlanUsagePort());
    const slip = createSlipModule(db, master, plan, createSlipUsagePort());
    const batch = createBatchModule(db, master, slip);
    const report = createReportModule(
      db,
      {
        master: master.reference,
        plan: plan.reference,
        slip: slip.reference,
        batch: batch.reference,
      },
      { layout: { ...DEFAULT_LAYOUT, fit } },
    );
    const sheets = await collectByRanges(dates, (range: FetchRange) => {
      const { result } = report.reports.createUnitWeighing({
        shipDateFrom: range.dateFrom,
        shipDateTo: range.dateTo,
        shipNoFrom: range.shipNoFrom ?? '',
        shipNoTo: range.shipNoTo ?? '',
        printCriteria: true,
      });
      return Promise.resolve(unitWeighingOutcome(result, () => undefined));
    });
    return sheetsById(sheets);
  } finally {
    db.close();
  }
}
