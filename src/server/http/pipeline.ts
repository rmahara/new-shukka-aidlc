import type { FastifyInstance, FastifyRequest } from 'fastify';
import { fail } from '../../shared/result.ts';
import type { AuthService } from '../identity/authService.ts';
import type { Session } from '../identity/sessionStore.ts';
import { statusFor } from './errors.ts';
import { isOriginAllowed } from './origin.ts';

export const SESSION_COOKIE = 'sid';
export const ORIGIN_DENIED_MESSAGE = 'この場所からの操作は受け付けられません';

/** 操作ごとの宣言（security-design §1）。 */
export type AuthMode = 'none' | 'peek' | 'required' | 'required-admin';

declare module 'fastify' {
  interface FastifyRequest {
    session: Session | undefined;
  }
  interface FastifyContextConfig {
    auth?: AuthMode;
  }
}

export interface PipelineOptions {
  readonly auth: AuthService;
  readonly allowedOrigins: readonly string[];
}

/**
 * 宣言（auth）のない /api/ の操作は、既定で拒否する（required と同じ。未ログインは 401）。
 * 存在しない場所（404）と、/api/ 以外（画面のファイル）は、Session を見ない。
 */
function effectiveAuthMode(request: FastifyRequest): AuthMode {
  const declared = request.routeOptions.config.auth;
  if (declared !== undefined) return declared;
  const isApi = /^\/api(\/|\?|$)/.test(request.url);
  return isApi && !request.is404 ? 'required' : 'none';
}

/**
 * 入口の流れ（requestId は Fastify が付与する）:
 * Origin の確認 → Session の確認。入力の検査（Zod）と権限の確認は、操作の定義（routeDef.ts）が続ける。
 */
export function registerPipeline(app: FastifyInstance, options: PipelineOptions): void {
  app.decorateRequest('session', undefined);

  app.addHook('onRequest', async (request, reply) => {
    const origin = request.headers.origin;
    if (!isOriginAllowed(request.method, origin, options.allowedOrigins)) {
      request.log.warn(
        { event: 'auth.denied', reason: 'forbidden', url: request.url },
        'auth.denied',
      );
      return reply.code(403).send(fail('forbidden', ORIGIN_DENIED_MESSAGE));
    }

    const mode = effectiveAuthMode(request);
    if (mode === 'none') return;

    const touch = mode !== 'peek';
    const outcome = options.auth.authenticate(request.cookies[SESSION_COOKIE], touch);
    if (outcome.kind === 'denied') {
      request.log.warn(
        { event: 'auth.denied', reason: 'unauthenticated', url: request.url },
        'auth.denied',
      );
      return reply.code(statusFor(outcome.result)).send(outcome.result);
    }
    request.session = outcome.session;
  });
}
