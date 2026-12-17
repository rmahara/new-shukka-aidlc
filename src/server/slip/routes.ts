import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';
import { z } from 'zod';
import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { failureResultSchema, resultOf } from '../http/schemas.ts';
import { registerRoute } from '../http/routeDef.ts';
import type { AuthService } from '../identity/authService.ts';
import { formatNumbers, isValidShipDate } from '../plan/index.ts';
import { SLIP_BODY_LIMIT_BYTES } from './limits.ts';
import type { SlipModule } from './module.ts';
import { withOperationLog } from './operationLog.ts';
import type { SlipOperation } from './operationLog.ts';
import {
  slipCreateBody,
  slipCreatedValue,
  slipDatesValue,
  slipListValue,
  slipUpdateBody,
  slipValue,
} from './schemas.ts';
import { slipKeyText } from './slipKey.ts';
import { INVALID_TARGET_MESSAGE, parseSlipTarget } from './slipTarget.ts';
import type { SlipCreateInput, SlipKey } from './types.ts';

export const TAG = 'u5-shipping-record';

export interface SlipRoutesDeps {
  readonly auth: AuthService;
  readonly logger: Logger;
  readonly slip: SlipModule;
}

/** C8 の u5 の 5 操作（操作の一覧と実装の突き合わせのテストが使う）。すべて `required`（管理者でなくてよい）。 */
export const SLIP_OPERATIONS: readonly { readonly method: string; readonly url: string }[] = [
  { method: 'GET', url: '/api/slips' },
  { method: 'GET', url: '/api/slips/dates' },
  { method: 'POST', url: '/api/slips' },
  { method: 'PUT', url: '/api/slips/{shipDate}/{shipNo}/{branchNo}/{slipNo}' },
  { method: 'DELETE', url: '/api/slips/{shipDate}/{shipNo}/{branchNo}/{slipNo}' },
];

const TARGET_URL = '/api/slips/:shipDate/:shipNo/:branchNo/:slipNo';

function responsesFor(value: z.ZodType, failures: readonly number[]): Record<number, z.ZodType> {
  return {
    200: resultOf(value),
    ...Object.fromEntries(failures.map((code) => [code, failureResultSchema])),
  };
}

/** 形が正しくない宛先は、利用者が送った文字を記録に出さず、この固定の文字にする。 */
const INVALID_LOG_KEY = 'invalid';

/** 登録の失敗の記録に出す、宛先の予定のキー。 */
function planLogKey(body: SlipCreateInput): string {
  const { shipDate, shipNo, branchNo } = body;
  const valid =
    shipDate !== undefined &&
    isValidShipDate(shipDate) &&
    Number.isInteger(shipNo) &&
    Number.isInteger(branchNo) &&
    (shipNo ?? 0) >= 1 &&
    (shipNo ?? 0) <= 999 &&
    (branchNo ?? 0) >= 1 &&
    (branchNo ?? 0) <= 99;
  return valid ? `${shipDate} ${formatNumbers(shipNo ?? 0, branchNo ?? 0)}` : INVALID_LOG_KEY;
}

function invalidTarget(): Result<never> {
  return fail('invalid_input', INVALID_TARGET_MESSAGE);
}

function targetOf(request: FastifyRequest): SlipKey | null {
  return parseSlipTarget(request.params as Record<string, string | undefined>);
}

function registerReadRoutes(app: FastifyInstance, deps: SlipRoutesDeps): void {
  const { auth, slip } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/slips',
    auth: 'required',
    tag: TAG,
    summary: '出荷実績の一覧（出荷日の指定がなければ、伝票がある一番新しい日、なければ今日）',
    responses: responsesFor(slipListValue, [400, 401]),
    handler: async ({ request }) => {
      const shipDate = (request.query as { shipDate?: unknown } | undefined)?.shipDate;
      if (shipDate === undefined) return slip.reference.listForScreen();
      if (typeof shipDate !== 'string' || !isValidShipDate(shipDate)) {
        return fail('invalid_input', '出荷日は yyyy-MM-dd の形で指定してください。', {
          field: 'shipDate',
        });
      }
      return slip.reference.listForScreen(shipDate);
    },
  });
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/slips/dates',
    auth: 'required',
    tag: TAG,
    summary: '表示する出荷日の候補（伝票がある日。新しい順）',
    responses: responsesFor(slipDatesValue, [401]),
    handler: async () => slip.reference.listSlipDates(),
  });
}

function registerWriteRoutes(app: FastifyInstance, deps: SlipRoutesDeps): void {
  const { auth, slip } = deps;
  const logged = <T>(
    operation: SlipOperation,
    key: string,
    work: () => Result<T>,
    keyOf?: (result: Result<T>) => string,
  ): Result<T> => withOperationLog(deps.logger, operation, key, work, keyOf);
  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/slips',
    auth: 'required',
    tag: TAG,
    summary: '出荷実績（伝票）の登録（伝票No・当日伝票累計台数は自動で振る）',
    body: slipCreateBody,
    bodyLimit: SLIP_BODY_LIMIT_BYTES,
    responses: responsesFor(slipCreatedValue, [400, 401, 409]),
    handler: async ({ body }) =>
      logged(
        'slip.create',
        planLogKey(body),
        () => slip.slips.create(body),
        (result) => (result.value === null ? planLogKey(body) : slipKeyText(result.value)),
      ),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: TARGET_URL,
    auth: 'required',
    tag: TAG,
    summary: '出荷実績の修正（車番・製造量・発時刻だけ）',
    body: slipUpdateBody,
    bodyLimit: SLIP_BODY_LIMIT_BYTES,
    responses: responsesFor(slipValue, [400, 401, 404]),
    handler: async ({ body, request }) => {
      const key = targetOf(request);
      if (key === null) return invalidTarget();
      return logged('slip.update', slipKeyText(key), () => slip.slips.update(key, body));
    },
  });
  registerRoute(app, auth, {
    method: 'DELETE',
    url: TARGET_URL,
    auth: 'required',
    tag: TAG,
    summary: '出荷実績の削除（動荷重のバッチがあれば 409 の in_use）',
    responses: responsesFor(z.null(), [400, 401, 404, 409]),
    handler: async ({ request }) => {
      const key = targetOf(request);
      if (key === null) return invalidTarget();
      return logged('slip.delete', slipKeyText(key), () => slip.slips.delete(key));
    },
  });
}

/** C8 の u5 の 5 操作を登録する。すべて `required`。 */
export function registerSlipRoutes(app: FastifyInstance, deps: SlipRoutesDeps): void {
  registerReadRoutes(app, deps);
  registerWriteRoutes(app, deps);
}
