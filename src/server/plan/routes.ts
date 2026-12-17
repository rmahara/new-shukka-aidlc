import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';
import { z } from 'zod';
import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { failureResultSchema, resultOf } from '../http/schemas.ts';
import { registerRoute } from '../http/routeDef.ts';
import type { AuthService } from '../identity/authService.ts';
import { INVALID_TARGET_MESSAGE, parsePlanTarget } from './planTarget.ts';
import { MAX_KEY_LOG_LENGTH, PLAN_BODY_LIMIT_BYTES } from './limits.ts';
import type { PlanModule } from './module.ts';
import { withOperationLog } from './operationLog.ts';
import type { PlanOperation } from './operationLog.ts';
import { formatNumbers, isValidShipDate } from './planKey.ts';
import {
  planCreateBody,
  planDatesValue,
  planKeyValue,
  planListValue,
  planUpdateBody,
  planValue,
} from './schemas.ts';
import type { PlanKey } from './types.ts';

export const TAG = 'u4-shipping-plan';

export interface PlanRoutesDeps {
  readonly auth: AuthService;
  readonly logger: Logger;
  readonly plan: PlanModule;
}

/** C8 の u4 の 5 操作（操作の一覧と実装の突き合わせのテストが使う）。すべて `required`（管理者でなくてよい）。 */
export const PLAN_OPERATIONS: readonly { readonly method: string; readonly url: string }[] = [
  { method: 'GET', url: '/api/plans' },
  { method: 'GET', url: '/api/plans/dates' },
  { method: 'POST', url: '/api/plans' },
  { method: 'PUT', url: '/api/plans/{shipDate}/{shipNo}/{branchNo}' },
  { method: 'DELETE', url: '/api/plans/{shipDate}/{shipNo}/{branchNo}' },
];

const TARGET_URL = '/api/plans/:shipDate/:shipNo/:branchNo';

function responsesFor(value: z.ZodType, failures: readonly number[]): Record<number, z.ZodType> {
  return {
    200: resultOf(value),
    ...Object.fromEntries(failures.map((code) => [code, failureResultSchema])),
  };
}

function logKey(value: string | undefined): string {
  return (value ?? '').slice(0, MAX_KEY_LOG_LENGTH);
}

function keyText(key: PlanKey): string {
  return `${key.shipDate} ${formatNumbers(key.shipNo, key.branchNo)}`;
}

function invalidTarget(): Result<never> {
  return fail('invalid_input', INVALID_TARGET_MESSAGE);
}

function targetOf(request: FastifyRequest): PlanKey | null {
  return parsePlanTarget(request.params as Record<string, string | undefined>);
}

function registerReadRoutes(app: FastifyInstance, deps: PlanRoutesDeps): void {
  const { auth, plan } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/plans',
    auth: 'required',
    tag: TAG,
    summary: '出荷予定の一覧（出荷日の指定がなければ、今日、なければ一番新しい日）',
    responses: responsesFor(planListValue, [400, 401]),
    handler: async ({ request }) => {
      const shipDate = (request.query as { shipDate?: unknown } | undefined)?.shipDate;
      if (shipDate === undefined) return plan.reference.listForScreen();
      if (typeof shipDate !== 'string' || !isValidShipDate(shipDate)) {
        return fail('invalid_input', '出荷日は yyyy-MM-dd の形で指定してください。', {
          field: 'shipDate',
        });
      }
      return plan.reference.listForScreen(shipDate);
    },
  });
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/plans/dates',
    auth: 'required',
    tag: TAG,
    summary: '表示する出荷日の候補（予定がある日。新しい順）',
    responses: responsesFor(planDatesValue, [401]),
    handler: async () => plan.reference.listPlanDates(),
  });
}

function registerWriteRoutes(app: FastifyInstance, deps: PlanRoutesDeps): void {
  const { auth, plan } = deps;
  const logged = <T>(
    operation: PlanOperation,
    key: string,
    work: () => Result<T>,
    keyOf?: (result: Result<T>) => string,
  ): Result<T> => withOperationLog(deps.logger, operation, key, work, keyOf);
  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/plans',
    auth: 'required',
    tag: TAG,
    summary: '出荷予定の登録（出荷No・枝番は自動で振る）',
    body: planCreateBody,
    bodyLimit: PLAN_BODY_LIMIT_BYTES,
    responses: responsesFor(planKeyValue, [400, 401, 409]),
    handler: async ({ body }) =>
      logged(
        'plan.create',
        logKey(body.shipDate),
        () => plan.plans.create(body),
        (result) => (result.value === null ? logKey(body.shipDate) : keyText(result.value)),
      ),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: TARGET_URL,
    auth: 'required',
    tag: TAG,
    summary: '出荷予定の修正（予定数量・開始時刻・備考だけ）',
    body: planUpdateBody,
    bodyLimit: PLAN_BODY_LIMIT_BYTES,
    responses: responsesFor(planValue, [400, 401, 404]),
    handler: async ({ body, request }) => {
      const key = targetOf(request);
      if (key === null) return invalidTarget();
      return logged('plan.update', keyText(key), () => plan.plans.update(key, body));
    },
  });
  registerRoute(app, auth, {
    method: 'DELETE',
    url: TARGET_URL,
    auth: 'required',
    tag: TAG,
    summary: '出荷予定の削除（実績の伝票があれば 409 の in_use。指示値も一緒に削除）',
    responses: responsesFor(z.null(), [400, 401, 404, 409]),
    handler: async ({ request }) => {
      const key = targetOf(request);
      if (key === null) return invalidTarget();
      return logged('plan.delete', keyText(key), () => plan.plans.delete(key));
    },
  });
}

/** C8 の u4 の 5 操作を登録する。すべて `required`。 */
export function registerPlanRoutes(app: FastifyInstance, deps: PlanRoutesDeps): void {
  registerReadRoutes(app, deps);
  registerWriteRoutes(app, deps);
}
