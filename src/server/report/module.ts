import type { Db } from '../db/database.ts';
import { ReportService } from './reportService.ts';
import type { ReportHooks } from './reportService.ts';
import type { ReportReaders } from './sources.ts';

/** u7 の部品一式。表も、見張りも、口も持たない（読み出し専用）。 */
export interface ReportModule {
  readonly reports: ReportService;
  /** 記録の時間を測る時計（テストが差し替える）。 */
  readonly now: () => number;
}

/** `hooks` は、テスト用の差し込み。本番は渡さない。 */
export function createReportModule(
  db: Db,
  readers: ReportReaders,
  hooks: ReportHooks = {},
): ReportModule {
  return {
    reports: new ReportService(db, readers, hooks),
    now: hooks.now ?? ((): number => performance.now()),
  };
}
