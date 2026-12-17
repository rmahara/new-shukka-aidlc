// u3（マスタ・設定）の公開の入口。下流のユニット（u4〜u8）と、アプリの組み立て（app.ts・main.ts）は、ここから使う。
import type { Db } from '../db/database.ts';
import { createDeletionGuardPortFor } from './deletionGuard.ts';
import type { DeletionGuardPort } from './deletionGuard.ts';

export { registerMasterRoutes } from './routes.ts';
export { createMasterModule } from './module.ts';
export type { MasterModule } from './module.ts';
export type { MasterRoutesDeps } from './routeSupport.ts';
export {
  BUILT_IN_UNITS,
  EXPECTED_REGISTRANTS,
  GuardCheckError,
  verifyGuardRegistrations,
} from './guardCheck.ts';
export { USED_BY, USED_BY_PRIORITY } from './deletionGuard.ts';
export type {
  DeletionGuard,
  DeletionGuardPort,
  GuardTargetKind,
  UsageReport,
  UsedByCount,
} from './deletionGuard.ts';
export { MasterReference } from './reference.ts';
export type { MixesAndContracts } from './reference.ts';
export type * from './types.ts';

/** 削除の見張りの口（C7）を作る。アプリを組み立てる 1 か所で作り、登録する側（u4・u6）に渡す。 */
export function createDeletionGuardPort(db: Db): DeletionGuardPort {
  return createDeletionGuardPortFor(db);
}

// u4 以降のユニットが、保存・検査の共通の部品を使うための入口（u3 の書き方を再利用する）。
export { StoreError, mapStoreError, writeTransaction } from './storeError.ts';
export { IN_CHUNK_SIZE, runStatement } from './sqlSupport.ts';
export type { Statement } from './sqlSupport.ts';
export { safeError } from './operationLog.ts';
export {
  checkDecimal,
  checkText,
  digitsMessage,
  issuesToErrors,
  maxLengthMessage,
  requiredMessage,
  toValidated,
  trimmed,
} from './fieldChecks.ts';
export type { Issue, Validated } from './fieldChecks.ts';
export { invalidInput, notFound } from './results.ts';
