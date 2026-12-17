import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Logger } from 'pino';
import { z } from 'zod';
import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { failureResultSchema, resultOf } from '../http/schemas.ts';
import { registerRoute } from '../http/routeDef.ts';
import type { AuthService } from '../identity/authService.ts';
import { isValidShipDate } from '../plan/index.ts';
import { batchKeyText, slipKeyText } from './batchKey.ts';
import { INVALID_TARGET_MESSAGE, parseBatchTarget } from './batchTarget.ts';
import { BATCH_BODY_LIMIT_BYTES } from './limits.ts';
import type { BatchModule } from './module.ts';
import { withOperationLog } from './operationLog.ts';
import type { BatchOperation } from './operationLog.ts';
import {
  batchCreateBody,
  batchDetailValue,
  batchKeyValue,
  batchListValue,
  batchUpdateBody,
  batchValue,
} from './schemas.ts';
import type { BatchCreateInput, BatchKey } from './types.ts';

export const TAG = 'u6-dynamic-load';

export interface BatchRoutesDeps {
  readonly auth: AuthService;
  readonly logger: Logger;
  readonly batch: BatchModule;
}

/** C8 の u6 の 5 操作（操作の一覧と実装の突き合わせのテストが使う）。すべて `required`（管理者でなくてよい）。 */
export const BATCH_OPERATIONS: readonly { readonly method: string; readonly url: string }[] = [
  { method: 'GET', url: '/api/batches' },
  { method: 'POST', url: '/api/batches' },
  { method: 'GET', url: '/api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}' },
  { method: 'PUT', url: '/api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}' },
  { method: 'DELETE', url: '/api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}' },
];

const TARGET_URL = '/api/batches/:shipDate/:shipNo/:branchNo/:slipNo/:batchNo';

function responsesFor(value: z.ZodType, failures: readonly number[]): Record<number, z.ZodType> {
  return {
    200: resultOf(value),
    ...Object.fromEntries(failures.map((code) => [code, failureResultSchema])),
  };
}

/** 形が正しくない宛先は、利用者が送った文字を記録に出さず、この固定の文字にする。 */
const INVALID_LOG_KEY = 'invalid';

function isIn(value: number | undefined, max: number): value is number {
  return value !== undefined && Number.isInteger(value) && value >= 1 && value <= max;
}

/** 登録の失敗の記録に出す、宛先の伝票のキー。入力したバッチ数・当日累計バッチ数は出さない。 */
function slipLogKey(body: BatchCreateInput): string {
  const { shipDate, shipNo, branchNo, slipNo } = body;
  if (shipDate === undefined || !isValidShipDate(shipDate)) return INVALID_LOG_KEY;
  if (!isIn(shipNo, 999) || !isIn(branchNo, 99) || !isIn(slipNo, 999)) return INVALID_LOG_KEY;
  return slipKeyText({ shipDate, shipNo, branchNo, slipNo });
}

function invalidTarget(): Result<never> {
  return fail('invalid_input', INVALID_TARGET_MESSAGE);
}

function targetOf(request: FastifyRequest): BatchKey | null {
  return parseBatchTarget(request.params as Record<string, string | undefined>);
}

function registerReadRoutes(app: FastifyInstance, deps: BatchRoutesDeps): void {
  const { auth, batch } = deps;
  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/batches',
    auth: 'required',
    tag: TAG,
    summary: '動荷重の一覧（出荷日の指定がなければ、伝票がある一番新しい日、なければ今日）',
    responses: responsesFor(batchListValue, [400, 401]),
    handler: async ({ request }) => {
      const shipDate = (request.query as { shipDate?: unknown } | undefined)?.shipDate;
      if (shipDate === undefined) return batch.screen.listForScreen();
      if (typeof shipDate !== 'string' || !isValidShipDate(shipDate)) {
        return fail('invalid_input', '出荷日は yyyy-MM-dd の形で指定してください。', {
          field: 'shipDate',
        });
      }
      return batch.screen.listForScreen(shipDate);
    },
  });
  registerRoute(app, auth, {
    method: 'GET',
    url: TARGET_URL,
    auth: 'required',
    tag: TAG,
    summary: 'バッチと明細（使用中のビンの行と、登録済みのビンの行）',
    responses: responsesFor(batchDetailValue, [400, 401, 404]),
    handler: async ({ request }) => {
      const key = targetOf(request);
      return key === null ? invalidTarget() : batch.screen.getBatch(key);
    },
  });
}

function registerWriteRoutes(app: FastifyInstance, deps: BatchRoutesDeps): void {
  const { auth, batch } = deps;
  const logged = <T>(
    operation: BatchOperation,
    key: string,
    work: () => Result<T>,
    keyOf?: (result: Result<T>) => string,
  ): Result<T> => withOperationLog(deps.logger, operation, key, work, keyOf);
  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/batches',
    auth: 'required',
    tag: TAG,
    summary: 'バッチの登録（バッチ数・当日累計バッチ数は利用者が決め、重複だけ禁止）',
    body: batchCreateBody,
    bodyLimit: BATCH_BODY_LIMIT_BYTES,
    responses: responsesFor(batchKeyValue, [400, 401, 409]),
    handler: async ({ body }) =>
      logged(
        'batch.create',
        slipLogKey(body),
        () => batch.batches.create(body),
        (result) => (result.value === null ? slipLogKey(body) : batchKeyText(result.value)),
      ),
  });
  registerRoute(app, auth, {
    method: 'PUT',
    url: TARGET_URL,
    auth: 'required',
    tag: TAG,
    summary: 'バッチの修正（当日累計バッチ数・計量時刻・練量・明細の入れ替え）',
    body: batchUpdateBody,
    bodyLimit: BATCH_BODY_LIMIT_BYTES,
    responses: responsesFor(batchValue, [400, 401, 404, 409]),
    handler: async ({ body, request }) => {
      const key = targetOf(request);
      if (key === null) return invalidTarget();
      return logged('batch.update', batchKeyText(key), () => batch.batches.update(key, body));
    },
  });
  registerRoute(app, auth, {
    method: 'DELETE',
    url: TARGET_URL,
    auth: 'required',
    tag: TAG,
    summary: 'バッチの削除（制限なし。明細も一緒に消える）',
    responses: responsesFor(z.null(), [400, 401, 404]),
    handler: async ({ request }) => {
      const key = targetOf(request);
      if (key === null) return invalidTarget();
      return logged('batch.delete', batchKeyText(key), () => batch.batches.delete(key));
    },
  });
}

/** C8 の u6 の 5 操作を登録する。すべて `required`。 */
export function registerBatchRoutes(app: FastifyInstance, deps: BatchRoutesDeps): void {
  registerReadRoutes(app, deps);
  registerWriteRoutes(app, deps);
}
