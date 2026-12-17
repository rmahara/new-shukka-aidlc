import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ok } from '../../shared/result.ts';
import { unauthenticated } from './authService.ts';
import type { AuthService } from './authService.ts';
import { failureResultSchema, meValueSchema, resultOf } from '../http/schemas.ts';
import { SESSION_COOKIE } from '../http/pipeline.ts';
import { registerRoute } from '../http/routeDef.ts';
import type { SessionStore } from './sessionStore.ts';

const TAG = 'u1-foundation';
const MAX_FIELD_LENGTH = 1024;

const loginBody = z.object({
  userName: z.string().max(MAX_FIELD_LENGTH),
  password: z.string().max(MAX_FIELD_LENGTH),
});

const COOKIE_OPTIONS = { httpOnly: true, sameSite: 'strict', path: '/' } as const;

export interface AuthRoutesDeps {
  readonly auth: AuthService;
  readonly sessions: SessionStore;
}

/** C8 の u1 の 3 操作: login・logout・me。 */
export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { auth, sessions } = deps;

  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/auth/login',
    auth: 'none',
    tag: TAG,
    summary: 'ログイン',
    body: loginBody,
    responses: { 200: resultOf(meValueSchema), 400: failureResultSchema },
    // 本文の形が壊れているときも、誤りの種類を知らせず、同じ失敗に合流させる（NFR8.3）。
    badInput: () => auth.rejectLogin(),
    handler: async ({ body, request, reply }) => {
      const outcome = await auth.login(body.userName, body.password);
      if (outcome.session === undefined) return outcome.result;
      // ログイン済みでも、新しい sessionId に置き換える。
      const previous = request.cookies[SESSION_COOKIE];
      if (previous !== undefined) sessions.remove(previous);
      reply.setCookie(SESSION_COOKIE, outcome.session.sessionId, COOKIE_OPTIONS);
      return outcome.result;
    },
  });

  registerRoute(app, auth, {
    method: 'POST',
    url: '/api/auth/logout',
    auth: 'required',
    tag: TAG,
    summary: 'ログアウト',
    responses: { 200: resultOf(z.null()) },
    handler: async ({ session, reply }) => {
      if (session !== undefined) auth.logout(session);
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return ok(null);
    },
  });

  registerRoute(app, auth, {
    method: 'GET',
    url: '/api/auth/me',
    auth: 'peek',
    tag: TAG,
    summary: '現在の利用者名と権限',
    responses: { 200: resultOf(meValueSchema), 401: failureResultSchema },
    handler: async ({ session }) =>
      session === undefined ? unauthenticated(false) : auth.me(session),
  });
}
