import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import { fail } from '../../shared/result.ts';
import type { ErrorKind, Result, ResultError } from '../../shared/result.ts';

/** C8 の HTTP の状態の対応。 */
export const STATUS_BY_KIND: Readonly<Record<ErrorKind, number>> = {
  invalid_input: 400,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  duplicate: 409,
  in_use: 409,
  conflict: 409,
  unexpected: 500,
};

export const UNEXPECTED_MESSAGE =
  '予期しないエラーが発生しました。しばらくしてからやり直してください';
export const INVALID_INPUT_MESSAGE = '入力内容が正しくありません';
export const NOT_FOUND_MESSAGE = '対象が見つかりません';

/** 結果に対応する HTTP の状態。知らない kind は unexpected（500）と同じに扱う。 */
export function statusFor(result: Result<unknown>): number {
  if (result.ok) return 200;
  const kind = result.errors[0]?.kind;
  return kind === undefined ? 500 : (STATUS_BY_KIND[kind] ?? 500);
}

/** 入力の検査に失敗したとき、login のように、失敗の形を揃えたい操作が差し替える。 */
export type BadInputResponder = () => Result<never> | Promise<Result<never>>;

declare module 'fastify' {
  interface FastifyContextConfig {
    badInput?: BadInputResponder;
  }
}

export interface ErrorHandlingOptions {
  /** `/api/` 以外の GET で、見つからない場所のとき呼ぶ（画面の index.html を返す）。 */
  readonly spaFallback?: (request: FastifyRequest, reply: FastifyReply) => Promise<FastifyReply>;
}

function fieldOf(instancePath: string): string {
  return instancePath.replace(/^\//, '').replace(/\//g, '.');
}

function validationErrors(validation: readonly { instancePath: string }[]): readonly ResultError[] {
  return validation.map((issue) => {
    const field = fieldOf(issue.instancePath);
    return {
      kind: 'invalid_input' as const,
      field,
      message: field === '' ? INVALID_INPUT_MESSAGE : `${field} の入力が正しくありません`,
      details: {},
    };
  });
}

function isApiPath(url: string): boolean {
  const path = url.split('?')[0] ?? '';
  return path === '/api' || path.startsWith('/api/');
}

function clientStatus(error: unknown): number | undefined {
  const status = (error as { statusCode?: unknown }).statusCode;
  return typeof status === 'number' && status >= 400 && status < 500 ? status : undefined;
}

/** 失敗の応答を、C0 の Result と C8 の状態に揃える（NFR8.19）。1 組だけ置く。 */
export function registerErrorHandling(
  app: FastifyInstance,
  options: ErrorHandlingOptions = {},
): void {
  app.setErrorHandler(async (error, request, reply) => {
    const badInput = request.routeOptions.config.badInput;
    if (hasZodFastifySchemaValidationErrors(error)) {
      if (badInput !== undefined) return reply.code(400).send(await badInput());
      const errors = validationErrors(error.validation);
      return reply.code(400).send({ ok: false, value: null, errors, warnings: [] });
    }
    // 大きすぎる本文（413）・壊れた本文・形式の違いは、C8 の対応にないので invalid_input（400）に揃える。
    if (clientStatus(error) !== undefined && !isResponseSerializationError(error)) {
      const result = (await badInput?.()) ?? fail('invalid_input', INVALID_INPUT_MESSAGE);
      return reply.code(400).send(result);
    }
    request.log.error(
      { event: 'app.unexpected', requestId: request.id, err: error },
      'app.unexpected',
    );
    return reply
      .code(500)
      .send(fail('unexpected', UNEXPECTED_MESSAGE, { details: { requestId: request.id } }));
  });

  app.setNotFoundHandler(async (request, reply) => {
    const isPage =
      (request.method === 'GET' || request.method === 'HEAD') && !isApiPath(request.url);
    if (isPage && options.spaFallback !== undefined) {
      return options.spaFallback(request, reply);
    }
    return reply.code(404).send(fail('not_found', NOT_FOUND_MESSAGE));
  });
}
