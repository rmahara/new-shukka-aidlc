import type { FastifyInstance } from 'fastify';
import type { Logger } from 'pino';
import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { DeliveryNote, UnitWeighingReport } from '../../shared/report.ts';
import { registerRoute } from '../http/routeDef.ts';
import type { AuthService } from '../identity/authService.ts';
import { parseUnitWeighingQuery } from './condition.ts';
import { INVALID_DELIVERY_TARGET_MESSAGE, parseDeliveryTarget } from './deliveryTarget.ts';
import { slipKeyLog } from './display.ts';
import type { ReportModule } from './module.ts';
import { withReportLog } from './operationLog.ts';
import { reportResponses } from './schemas.ts';
import type { ReportMeasure, ReportOutcome, UnitWeighingCondition } from './types.ts';

export const TAG = 'u7-reporting';

export interface ReportRoutesDeps {
  readonly auth: AuthService;
  readonly logger: Logger;
  readonly report: ReportModule;
}

/** C8 の u7 の 2 操作（操作の一覧と実装の突き合わせのテストが使う）。どちらも `required`（管理者でなくてよい）。 */
export const REPORT_OPERATIONS: readonly { readonly method: string; readonly url: string }[] = [
  { method: 'GET', url: '/api/reports/unit-weighing' },
  { method: 'GET', url: '/api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}' },
];

const INVALID_LOG_KEY = 'invalid';

const NO_MEASURE: ReportMeasure = {
  readMs: null,
  buildMs: null,
  slipCount: 0,
  pageCount: null,
  warningCount: 0,
  printCriteria: null,
  failedSlips: [],
  failedFields: [],
  omittedSlips: 0,
};

function rejected<T>(result: Result<never>): ReportOutcome<T> {
  return { result: result as Result<T>, measure: NO_MEASURE };
}

/** 記録に出す、条件のキー（検査を通った値だけ。出荷No の空欄は `*`）。 */
function rangeKey(c: UnitWeighingCondition): string {
  return `${c.shipDateFrom}..${c.shipDateTo} ${c.shipNoFrom || '*'}..${c.shipNoTo || '*'}`;
}

function registerUnitWeighing(app: FastifyInstance, deps: ReportRoutesDeps): void {
  const { auth, logger, report } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/reports/unit-weighing',
    auth: 'required',
    tag: TAG,
    summary:
      '単位量計量印字記録（query: shipDateFrom・shipDateTo は必須、shipNoFrom・shipNoTo は省略可、printCriteria は true か false で省略すれば true。保存しない）',
    responses: reportResponses([400, 401]),
    handler: async ({ request }) => {
      const parsed = parseUnitWeighingQuery(request.query);
      const key = parsed.ok ? rangeKey(parsed.value) : INVALID_LOG_KEY;
      return withReportLog<UnitWeighingReport>(
        logger,
        report.now,
        'report.unitWeighing',
        key,
        () => {
          if (!parsed.ok) {
            const errors = parsed.issues.map((i) => ({
              kind: 'invalid_input' as const,
              field: i.field,
              message: i.message,
              details: {},
            }));
            return rejected({ ok: false, value: null, errors, warnings: [] });
          }
          return report.reports.createUnitWeighing(parsed.value);
        },
      );
    },
  });
}

function registerDeliveryNote(app: FastifyInstance, deps: ReportRoutesDeps): void {
  const { auth, logger, report } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/reports/delivery-note/:shipDate/:shipNo/:branchNo/:slipNo',
    auth: 'required',
    tag: TAG,
    summary: '納入書（1 つの伝票。保存しない）',
    responses: reportResponses([400, 401, 404]),
    handler: async ({ request }) => {
      const target = parseDeliveryTarget(request.params as Record<string, string | undefined>);
      const key = target === null ? INVALID_LOG_KEY : slipKeyLog(target);
      return withReportLog<DeliveryNote>(logger, report.now, 'report.deliveryNote', key, () =>
        target === null
          ? rejected(fail('invalid_input', INVALID_DELIVERY_TARGET_MESSAGE))
          : report.reports.createDeliveryNote(target),
      );
    },
  });
}

export function registerReportRoutes(app: FastifyInstance, deps: ReportRoutesDeps): void {
  registerUnitWeighing(app, deps);
  registerDeliveryNote(app, deps);
}
