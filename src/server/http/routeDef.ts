import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { z } from 'zod';
import type { Result } from '../../shared/result.ts';
import type { AuthService } from '../identity/authService.ts';
import type { Session } from '../identity/sessionStore.ts';
import { statusFor } from './errors.ts';
import type { BadInputResponder } from './errors.ts';
import type { AuthMode } from './pipeline.ts';

export interface RouteContext<TBody> {
  readonly body: TBody;
  readonly session: Session | undefined;
  readonly request: FastifyRequest;
  readonly reply: FastifyReply;
}

/**
 * 操作の定義。認証の要否と必要な権限（auth）を、1 か所に必ず書く（u3 以降も同じ）。
 * 入力の検査と OpenAPI は、同じスキーマ（Zod）から作る。
 */
export interface RouteDef<TBodySchema extends z.ZodType | undefined = undefined> {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  readonly url: string;
  readonly auth: AuthMode;
  readonly tag: string;
  readonly summary: string;
  readonly body?: TBodySchema;
  /** C8 に書いた応答の状態ごとのスキーマ。 */
  readonly responses: Readonly<Record<number, z.ZodType>>;
  /** 入力の検査に失敗したときの応答を、操作が決めたいとき（login）。 */
  readonly badInput?: BadInputResponder;
  /** 操作ごとの本文の上限（バイト）。全体の上限（BODY_LIMIT_BYTES）より小さい値だけ使う。省略すれば全体の上限。 */
  readonly bodyLimit?: number;
  readonly handler: (
    ctx: RouteContext<TBodySchema extends z.ZodType ? z.infer<TBodySchema> : undefined>,
  ) => Promise<Result<unknown>>;
}

export function registerRoute<TBodySchema extends z.ZodType | undefined = undefined>(
  app: FastifyInstance,
  auth: AuthService,
  def: RouteDef<TBodySchema>,
): void {
  const config: { auth: AuthMode; badInput?: BadInputResponder } = { auth: def.auth };
  if (def.badInput !== undefined) config.badInput = def.badInput;

  app.withTypeProvider<ZodTypeProvider>().route({
    method: def.method,
    url: def.url,
    ...(def.bodyLimit === undefined ? {} : { bodyLimit: def.bodyLimit }),
    config,
    schema: {
      tags: [def.tag],
      summary: def.summary,
      ...(def.body === undefined ? {} : { body: def.body }),
      response: def.responses,
    },
    preHandler: async (request, reply) => {
      if (def.auth !== 'required-admin') return;
      const check = auth.requireAdmin(request.session);
      if (!check.ok) return reply.code(statusFor(check)).send(check);
    },
    handler: async (request, reply) => {
      const result = await def.handler({
        body: request.body as never,
        session: request.session,
        request,
        reply,
      });
      return reply.code(statusFor(result)).send(result);
    },
  });
}
