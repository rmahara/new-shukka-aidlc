import { existsSync } from 'node:fs';
import { parseReconcileArgs } from '../common/args.ts';
import type { ReconcileArgs } from '../common/args.ts';
import { ToolError, unexpectedError, usageError } from '../common/errors.ts';
import { EXIT } from '../common/exitCodes.ts';
import type { ExitCode } from '../common/exitCodes.ts';
import {
  printDifferences,
  printFailure,
  printLeftovers,
  printNotice,
  printReconcileSummary,
  printUsage,
} from '../common/output.ts';
import { checkPlace, defaultContext } from '../common/paths.ts';
import type { PathContext } from '../common/paths.ts';
import type { Difference, ReconcileSummary } from '../common/summary.ts';
import { countLeftovers, withWorkspaceAsync } from '../common/workspace.ts';
import { compare, partialSlipCount } from './compare.ts';
import { writeDiffReport } from './diffReport.ts';
import { fetchViaHttp } from './httpRoute.ts';
import type { HttpResult } from './httpRoute.ts';
import { sheetsInProcess } from './inProcess.ts';
import { comparePages } from './pages.ts';
import type { PageMatch } from './pages.ts';
import { copyTarget, readDbInfo, verifyCopy } from './targetCopy.ts';
import type { DbInfo } from './targetCopy.ts';
import { checkCoverage, checkRecheck } from './truthCheck.ts';
import type { Coverage } from './truthCheck.ts';
import { loadTruth } from './truthLoad.ts';
import { slipKeyId } from './truthSchema.ts';
import type { Truth } from './truthSchema.ts';

export interface ReconcileOptions {
  readonly targetPath: string;
  readonly truthPath: string;
  readonly truthRecheckPath?: string | undefined;
  readonly reportPath?: string | undefined;
  readonly allowPartial: boolean;
}

export interface ReconcileDeps {
  readonly context?: PathContext;
}

export interface ReconcileResult {
  readonly summary: ReconcileSummary;
  readonly differences: readonly Difference[];
  readonly exitCode: ExitCode;
  readonly ignoreChecked: boolean;
}

/** 突き合わせの経路を、ページ分けの 2 方式で補う。HTTP の経路と、直接の経路が食い違えば、想定外（4）。 */
async function pageMatchOf(
  truth: Truth,
  copy: string,
  info: DbInfo,
  http: HttpResult,
): Promise<PageMatch> {
  if (!truth.unitWeighing.some((s) => s.pages !== undefined)) {
    return { exactInteger: 0, legacyFloat32: 0, skipped: true, differences: [] };
  }
  const exact = await sheetsInProcess(copy, info.dates, 'exact-integer');
  const float = await sheetsInProcess(copy, info.dates, 'legacy-float32');
  for (const slip of truth.unitWeighing) {
    const id = slipKeyId(slip.key);
    const viaHttp = http.unitSlips.get(id);
    if (viaHttp !== undefined && JSON.stringify(viaHttp) !== JSON.stringify(exact.get(id))) {
      throw unexpectedError();
    }
  }
  return comparePages(truth, { exactInteger: exact, legacyFloat32: float });
}

/** 比べた値が 0 件・差あり は、`--allow-partial` でも 1。0 は、全件・全項目で差なしのときだけ。 */
function exitCodeOf(summary: ReconcileSummary, allowPartial: boolean): ExitCode {
  if (summary.valuesCompared === 0 || summary.differences > 0) return EXIT.differences;
  if (summary.fullCoverage) return EXIT.ok;
  return allowPartial ? EXIT.partial : EXIT.differences;
}

function summarize(
  parts: {
    compared: ReturnType<typeof compare>;
    pages: PageMatch;
    http: HttpResult;
    info: DbInfo;
    coverage: Coverage;
    partialSlips: number;
  },
  differences: readonly Difference[],
  started: number,
): ReconcileSummary {
  const { compared, pages, http, info, coverage, partialSlips } = parts;
  const slipsCompared = compared.slipIdsCompared.size;
  const fullCoverage =
    info.slips.length > 0 &&
    slipsCompared === info.slips.length &&
    compared.missingInNew === 0 &&
    partialSlips === 0 &&
    compared.valuesCompared > 0;
  return {
    slipsCompared,
    slipsInDb: info.slips.length,
    valuesCompared: compared.valuesCompared,
    matched: compared.matched,
    differences: differences.length,
    notCompared: compared.missingInNew,
    warningSlips: http.warningSlips,
    fullCoverage,
    partialSlips,
    uncoveredDecimalPlaces: coverage.uncoveredDecimalPlaces,
    pageMatch: {
      exactInteger: pages.exactInteger,
      legacyFloat32: pages.legacyFloat32,
      skipped: pages.skipped,
    },
    elapsedMs: Date.now() - started,
  };
}

function checkReportPlace(path: string | undefined, context: PathContext): boolean {
  if (path === undefined) return true;
  const place = checkPlace(path, context);
  if (existsSync(place.path)) throw usageError('report', 'path');
  return place.ignoreChecked;
}

export async function reconcile(
  options: ReconcileOptions,
  deps: ReconcileDeps = {},
): Promise<ReconcileResult> {
  const context = deps.context ?? defaultContext();
  const target = checkPlace(options.targetPath, context);
  const truthPlace = checkPlace(options.truthPath, context);
  const recheckPlace =
    options.truthRecheckPath === undefined ? null : checkPlace(options.truthRecheckPath, context);
  const reportChecked = checkReportPlace(options.reportPath, context);
  const truth = loadTruth(truthPlace.path);
  if (recheckPlace !== null) checkRecheck(truth, loadTruth(recheckPlace.path));
  const started = Date.now();
  const result = await withWorkspaceAsync(context, async (dir) => {
    const copy = copyTarget(target.path, dir);
    verifyCopy(target.path, copy);
    const info = readDbInfo(copy);
    const coverage = checkCoverage(truth, info.slips.length, info.decimalPlaces);
    const noteKeys = truth.deliveryNotes.map((n) => n.key);
    const http = await fetchViaHttp(copy, dir, info.dates, noteKeys);
    const compared = compare({ truth, unitSlips: http.unitSlips, notes: http.notes });
    const pages = await pageMatchOf(truth, copy, info, http);
    const differences = [...compared.differences, ...pages.differences];
    const partialSlips = partialSlipCount(truth);
    const summary = summarize(
      { compared, pages, http, info, coverage, partialSlips },
      differences,
      started,
    );
    return { summary, differences };
  });
  if (options.reportPath !== undefined && result.differences.length > 0) {
    writeDiffReport(checkPlace(options.reportPath, context).path, result.differences);
  }
  const exitCode = exitCodeOf(result.summary, options.allowPartial);
  return {
    ...result,
    exitCode,
    ignoreChecked:
      target.ignoreChecked &&
      truthPlace.ignoreChecked &&
      (recheckPlace?.ignoreChecked ?? true) &&
      reportChecked,
  };
}

function printResult(result: ReconcileResult): void {
  printReconcileSummary(result.summary);
  printDifferences(result.differences);
  if (!result.ignoreChecked) printNotice('ignore-unchecked');
}

/** 入口から呼ぶ。引数を読み、突き合わせ、出力し、終了コードを返す。 */
export async function runReconcileCli(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  deps: ReconcileDeps = {},
): Promise<ExitCode> {
  try {
    const args: ReconcileArgs | { kind: 'help' } = parseReconcileArgs(argv, env);
    if (args.kind === 'help') {
      printUsage('reconcile');
      return EXIT.ok;
    }
    const context = deps.context ?? defaultContext();
    if (countLeftovers(context) > 0) printLeftovers(countLeftovers(context));
    const result = await reconcile(args, { ...deps, context });
    printResult(result);
    return result.exitCode;
  } catch (error: unknown) {
    const failure = error instanceof ToolError ? error : unexpectedError();
    printFailure(failure);
    if (failure.exitCode === EXIT.usage) printUsage('reconcile');
    return failure.exitCode;
  }
}
