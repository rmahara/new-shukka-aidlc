import { fileURLToPath } from 'node:url';
import type { FastifyInstance } from 'fastify';
import type { DestinationStream, Logger } from 'pino';
import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import type { AppConfig } from './config.ts';
import { openDatabase } from './db/database.ts';
import type { Db } from './db/database.ts';
import { ensureSchema } from './db/schema.ts';
import { AuthService } from './identity/authService.ts';
import type { EventSink } from './identity/authService.ts';
import { ensureInitialUsers } from './identity/initialUsers.ts';
import { PasswordService } from './identity/passwordService.ts';
import { SessionStore } from './identity/sessionStore.ts';
import { UserStore } from './identity/userStore.ts';
import { createBatchModule, DYNAMIC_LOAD_UNIT, registerBatchGuards } from './batch/index.ts';
import { createReportModule } from './report/index.ts';
import { createLogger } from './logger.ts';
import {
  BUILT_IN_UNITS,
  createDeletionGuardPort,
  createMasterModule,
  verifyGuardRegistrations,
} from './master/index.ts';
import type { DeletionGuardPort } from './master/index.ts';
import {
  createPlanModule,
  createPlanUsagePort,
  PLAN_UNIT,
  registerPlanGuards,
  verifyPlanPortRegistrations,
} from './plan/index.ts';
import {
  createSlipModule,
  createSlipUsagePort,
  registerSlipGuards,
  SLIP_UNIT,
  verifySlipPortRegistrations,
} from './slip/index.ts';
import { printStartupNotice } from './startupNotice.ts';
import type { TextSink } from './startupNotice.ts';

const DEFAULT_WEB_ROOT = fileURLToPath(new URL('../../dist/web', import.meta.url));

export interface StartOptions {
  readonly webRoot?: string;
  /** テストで、ログの出力先を取り出すための差し替え。 */
  readonly logDestination?: DestinationStream;
  readonly stderr?: TextSink;
  /** 下流のユニット（u4・u6）が、削除の見張りを登録する場所。u4・u6 を作るときに、ここへ足す。 */
  readonly registerGuards?: (port: DeletionGuardPort) => void;
  /** 見張りの確認の対象にする、組み込まれたユニットの一覧（テストで差し替える）。 */
  readonly builtInUnits?: readonly string[];
}

export interface RunningServer {
  readonly app: FastifyInstance;
  readonly config: AppConfig;
  readonly sessions: SessionStore;
  readonly address: string;
  /** 待ち受け・タイマー・ログ・データベースを閉じる（停止の手順。NFR7.6）。 */
  stop(): Promise<void>;
}

function eventSink(logger: Logger): EventSink {
  return (level, event, fields) => {
    logger[level]({ event, ...fields }, event);
  };
}

/**
 * 起動の手順 1〜5（reliability-design §1）。どこかで失敗したら、待ち受けずに、開いたものを閉じて投げる。
 */
export async function startServer(
  env: Readonly<Record<string, string | undefined>>,
  options: StartOptions = {},
): Promise<RunningServer> {
  const config = loadConfig(env); // 1. 設定の読み込みと検査
  const logger = createLogger(config.logLevel, options.logDestination);
  const db: Db = openDatabase(config.dbPath); // 2. データベースを開く
  const sessions = new SessionStore();
  let app: FastifyInstance | undefined;
  try {
    ensureSchema(db);
    const users = new UserStore(db);
    const passwords = await PasswordService.create(); // 4. ダミーのハッシュ（本物と同じ条件）
    const generated = await ensureInitialUsers(users, passwords, {
      // 3. User を 2 人にそろえる
      adminPassword: config.adminPassword,
      userPassword: config.userPassword,
    });
    const auth = new AuthService({ users, sessions, passwords, events: eventSink(logger) });
    sessions.startSweeper();
    // u3: 削除の見張りの口を作り、下流のユニットの登録を受ける（C7）。
    const guardPort = createDeletionGuardPort(db);
    options.registerGuards?.(guardPort);
    const master = createMasterModule(db, guardPort);
    // u4: 予定の使用状況の口（u5 が登録する）と、u3 の口への見張りの登録（reliability-design §4）。
    const plan = createPlanModule(db, master, createPlanUsagePort());
    // 組み込みの一覧をテストが決めたとき（builtInUnits を渡したとき）は、見張りの登録も、そのテストが決める。
    if (options.builtInUnits === undefined) registerPlanGuards(guardPort, plan);
    // u5: 伝票の使用状況の口（u6 が登録する）と、u4 の口への見張りの登録（reliability-design §4）。
    const slip = createSlipModule(db, master, plan, createSlipUsagePort());
    if (options.builtInUnits === undefined) registerSlipGuards(plan.port, slip);
    // u6: u3 の口（Bin）と u5 の口への見張りの登録（reliability-design §4）。u5 の登録のあと・確認の前。
    const batch = createBatchModule(db, master, slip);
    if (options.builtInUnits === undefined) registerBatchGuards(guardPort, slip.port, batch);
    // u7: 読み出し専用（表・見張り・口を持たない）。u3〜u6 の読み出しの口だけを使う。
    const report = createReportModule(db, {
      master: master.reference,
      plan: plan.reference,
      slip: slip.reference,
      batch: batch.reference,
    });
    app = await buildApp({
      logger,
      auth,
      sessions,
      allowedOrigins: config.allowedOrigins,
      webRoot: options.webRoot ?? DEFAULT_WEB_ROOT,
      master,
      plan,
      slip,
      batch,
      report,
    });
    // 起動の手順の最後（待ち受ける前）: 見張りの登録が揃っていなければ、起動を止める（BR16.3）。
    const builtInUnits = options.builtInUnits ?? [
      ...BUILT_IN_UNITS,
      PLAN_UNIT,
      SLIP_UNIT,
      DYNAMIC_LOAD_UNIT,
    ];
    verifyGuardRegistrations(guardPort, logger, builtInUnits);
    verifyPlanPortRegistrations(plan.port, logger, builtInUnits);
    verifySlipPortRegistrations(slip.port, logger, builtInUnits);
    const address = await app.listen({ port: config.port, host: config.host }); // 5. 待ち受け
    printStartupNotice(generated, options.stderr); // 成功したあとで、1 回だけ
    logger.info({ event: 'app.start', address }, 'app.start');
    const running = app;
    return {
      app: running,
      config,
      sessions,
      address,
      stop: async () => {
        logger.info({ event: 'app.stop' }, 'app.stop');
        sessions.stopSweeper();
        await running.close();
        logger.flush();
        db.close();
      },
    };
  } catch (error: unknown) {
    sessions.stopSweeper();
    await app?.close().catch(() => undefined);
    db.close();
    throw error;
  }
}

function reasonOf(error: unknown): string {
  // 理由は、パスワードや環境変数の値を含まない文だけ（ConfigError・DatabaseOpenError は値を持たない）。
  if (
    error instanceof Error &&
    (error.name === 'ConfigError' ||
      error.name === 'DatabaseOpenError' ||
      error.name === 'GuardCheckError' ||
      error.name === 'PlanPortCheckError' ||
      error.name === 'SlipPortCheckError')
  ) {
    return error.message;
  }
  return '起動に失敗しました。詳細は、ログの仕組みを有効にして確かめてください';
}

async function main(): Promise<void> {
  let server: RunningServer;
  try {
    server = await startServer(process.env);
  } catch (error: unknown) {
    process.stderr.write(`起動に失敗しました: ${reasonOf(error)}\n`);
    process.exit(1);
  }
  let stopping = false;
  const shutdown = (): void => {
    if (stopping) return;
    stopping = true;
    server.stop().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  // 操作の外へ漏れた例外は、記録して止める（壊れた状態のまま動かさない。NFR7.8）。
  const fatal = (error: unknown): void => {
    server.app.log.error({ event: 'app.unexpected', err: error }, 'app.unexpected');
    process.exit(1);
  };
  process.on('uncaughtException', fatal);
  process.on('unhandledRejection', fatal);
}

if (import.meta.main) {
  void main();
}
