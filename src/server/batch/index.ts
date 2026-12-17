// u6（動荷重＝バッチ）の公開の入口。下流のユニット（u7）と、アプリの組み立て（app.ts・main.ts）は、ここから使う。
// ストア・検査・入れ物は公開しない（u6 の中だけ）。
import type { DeletionGuardPort } from '../master/index.ts';
import type { SlipUsagePort } from '../slip/index.ts';
import { registerGuards } from './guards.ts';
import type { BatchModule } from './module.ts';

export { registerBatchRoutes, BATCH_OPERATIONS } from './routes.ts';
export type { BatchRoutesDeps } from './routes.ts';
export { createBatchModule } from './module.ts';
export type { BatchModule, BatchModuleHooks } from './module.ts';
export { BatchReference } from './reference.ts';
export type { BatchHooks } from './batchService.ts';
export type * from './types.ts';

/** u6 が組み込まれたことを示す名前。起動の確認の対象の一覧（BUILT_IN_UNITS に足して使う）に入れる。 */
export const DYNAMIC_LOAD_UNIT = 'u6';

/** u6 の見張りを、u3 の口（`Bin`）と u5 の口に登録する（BR53.2・BR53.3）。 */
export function registerBatchGuards(
  guardPort: DeletionGuardPort,
  slipPort: SlipUsagePort,
  batch: BatchModule,
): void {
  registerGuards(guardPort, slipPort, batch);
}
