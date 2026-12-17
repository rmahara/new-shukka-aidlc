import { randomUUID } from 'node:crypto';
import fastifyCookie from '@fastify/cookie';
import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Logger } from 'pino';
import { registerErrorHandling } from './http/errors.ts';
import { registerSecurityHeaders } from './http/headers.ts';
import { registerOpenApi } from './http/openapi.ts';
import { registerPipeline } from './http/pipeline.ts';
import { registerSpa } from './http/spa.ts';
import type { AuthService } from './identity/authService.ts';
import { registerAuthRoutes } from './identity/routes.ts';
import type { SessionStore } from './identity/sessionStore.ts';
import { registerBatchRoutes } from './batch/index.ts';
import type { BatchModule } from './batch/index.ts';
import { registerReportRoutes } from './report/index.ts';
import type { ReportModule } from './report/index.ts';
import { registerMasterRoutes } from './master/index.ts';
import type { MasterModule } from './master/index.ts';
import { registerPlanRoutes } from './plan/index.ts';
import type { PlanModule } from './plan/index.ts';
import { registerSlipRoutes } from './slip/index.ts';
import type { SlipModule } from './slip/index.ts';

/** 本文の大きさの上限（NFR8.19）。 */
export const BODY_LIMIT_BYTES = 1024 * 1024;

export interface AppDeps {
  readonly logger: Logger;
  readonly auth: AuthService;
  readonly sessions: SessionStore;
  readonly allowedOrigins: readonly string[];
  /** Vite のビルドの出力（index.html とハッシュ付きのファイル）の場所。 */
  readonly webRoot: string;
  /** u3（マスタ・設定）の部品一式。渡されたときだけ、u3 の操作（C8）を登録する。 */
  readonly master?: MasterModule;
  /** u4（出荷予定）の部品一式。渡されたときだけ、u4 の操作（C8）を登録する。 */
  readonly plan?: PlanModule;
  /** u5（出荷実績）の部品一式。渡されたときだけ、u5 の操作（C8）を登録する。 */
  readonly slip?: SlipModule;
  /** u6（動荷重）の部品一式。渡されたときだけ、u6 の操作（C8）を登録する。 */
  readonly batch?: BatchModule;
  /** u7（帳票）の部品一式。渡されたときだけ、u7 の操作（C8）を登録する。 */
  readonly report?: ReportModule;
}

/** Fastify の組み立て。待ち受けは、呼び出し側（main.ts・テスト）が行う。 */
export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({
    loggerInstance: deps.logger,
    genReqId: () => randomUUID(),
    // 要求ごとの既定のログは出さない（本文などを含めない。記録するのはイベントだけ。NFR8.17）。
    logController: new Fastify.LogController({
      disableRequestLogging: true,
      requestIdLogLabel: 'requestId',
    }),
    bodyLimit: BODY_LIMIT_BYTES,
  }) as unknown as FastifyInstance;

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(fastifyCookie);
  await registerOpenApi(app);
  registerPipeline(app, { auth: deps.auth, allowedOrigins: deps.allowedOrigins });
  registerSecurityHeaders(app);
  const spaFallback = await registerSpa(app, deps.webRoot);
  registerErrorHandling(app, { spaFallback });
  registerAuthRoutes(app, { auth: deps.auth, sessions: deps.sessions });
  if (deps.master !== undefined) {
    registerMasterRoutes(app, { auth: deps.auth, logger: deps.logger, master: deps.master });
  }
  if (deps.plan !== undefined) {
    registerPlanRoutes(app, { auth: deps.auth, logger: deps.logger, plan: deps.plan });
  }
  if (deps.slip !== undefined) {
    registerSlipRoutes(app, { auth: deps.auth, logger: deps.logger, slip: deps.slip });
  }
  if (deps.batch !== undefined) {
    registerBatchRoutes(app, { auth: deps.auth, logger: deps.logger, batch: deps.batch });
  }
  if (deps.report !== undefined) {
    registerReportRoutes(app, { auth: deps.auth, logger: deps.logger, report: deps.report });
  }
  return app;
}
