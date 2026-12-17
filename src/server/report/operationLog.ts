import type { Logger } from 'pino';
import type { Result } from '../../shared/result.ts';
import { ReportReadError, ReportStageError } from './errors.ts';
import type { PartialTiming } from './errors.ts';
import { SLOW_REPORT_MAX_SLIPS, SLOW_REPORT_MS } from './limits.ts';
import type { ReportMeasure, ReportOutcome } from './types.ts';

export type ReportOperation = 'report.unitWeighing' | 'report.deliveryNote';

/**
 * 帳票の作成を包み、記録を 1 行だけ出す（NFR8.x）。記録に出すのは、操作の名前・キー・結果・時間・件数だけ。
 * 入力の値・数値・車番は出さない。想定外の例外は、記録してから投げ直す。
 */
export function withReportLog<T>(
  logger: Logger,
  now: () => number,
  operation: ReportOperation,
  key: string,
  work: () => ReportOutcome<T>,
): Result<T> {
  const started = now();
  const elapsed = (): number => Math.round(now() - started);
  try {
    const { result, measure } = work();
    const kind = result.ok ? 'ok' : (result.errors[0]?.kind ?? 'unexpected');
    const durationMs = elapsed();
    const slow = durationMs > SLOW_REPORT_MS && measure.slipCount <= SLOW_REPORT_MAX_SLIPS;
    const level = kind === 'unexpected' ? 'error' : slow ? 'warn' : 'info';
    logger[level](
      { event: 'report.read', operation, key, result: kind, durationMs, ...fieldsOf(measure) },
      operation,
    );
    return result;
  } catch (error: unknown) {
    logger.error(
      {
        event: 'report.read',
        operation,
        key,
        result: 'unexpected',
        durationMs: elapsed(),
        ...failureOf(error),
      },
      operation,
    );
    throw error;
  }
}

function fieldsOf(m: ReportMeasure): Record<string, unknown> {
  return {
    readMs: m.readMs,
    buildMs: m.buildMs,
    slipCount: m.slipCount,
    pageCount: m.pageCount,
    warningCount: m.warningCount,
    printCriteria: m.printCriteria,
    ...(m.failedSlips.length > 0 ? { failedSlips: m.failedSlips } : {}),
    ...(m.failedFields.length > 0 ? { failedFields: m.failedFields } : {}),
    ...(m.omittedSlips > 0 ? { omittedSlips: m.omittedSlips } : {}),
  };
}

/** 例外から、記録してよい部分だけ（段階・口・読み出しの名前と、取れた時間）。message・cause は出さない。 */
function failureOf(error: unknown): Record<string, unknown> {
  const timing = (error as Partial<PartialTiming>) ?? {};
  const times = { readMs: timing.readMs ?? null, buildMs: timing.buildMs ?? null };
  if (error instanceof ReportStageError) return { ...times, stage: error.stage };
  if (error instanceof ReportReadError) {
    return { ...times, source: error.source, step: error.step };
  }
  return { ...times, errorType: error instanceof Error ? error.name : 'NonError' };
}
