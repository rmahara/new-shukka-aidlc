// u4（出荷予定）の公開の入口。下流のユニット（u5・u7）と、アプリの組み立て（app.ts・main.ts）は、ここから使う。
import type { DeletionGuardPort } from '../master/index.ts';
import type { PlanModule } from './module.ts';

export { registerPlanRoutes, PLAN_OPERATIONS } from './routes.ts';
export type { PlanRoutesDeps } from './routes.ts';
export { createPlanModule } from './module.ts';
export type { PlanModule, PlanModuleHooks } from './module.ts';
export { createPlanUsagePort } from './usagePort.ts';
export type { PlanUsageGuard, PlanUsagePort } from './usagePort.ts';
export { PlanReference } from './reference.ts';
export {
  formatPlanKey,
  parsePlanKey,
  digitsToInt,
  isValidShipDate,
  formatNumbers,
} from './planKey.ts';
export { localToday } from './today.ts';
export type { Today } from './today.ts';
export { mergeCounts } from './usageCounts.ts';
export {
  PLAN_PORT_EXPECTED,
  PlanPortCheckError,
  verifyPlanPortRegistrations,
} from './portCheck.ts';
export type { PlanHooks } from './planService.ts';
export type * from './types.ts';

/** u4 が組み込まれたことを示す名前。起動の確認の対象の一覧（BUILT_IN_UNITS に足して使う）に入れる。 */
export const PLAN_UNIT = 'u4';

/** u4 の見張りを、u3 の削除の見張りの口に登録する（Contract・Mix・Bin。BR34.2）。 */
export function registerPlanGuards(port: DeletionGuardPort, plan: PlanModule): void {
  port.register('Contract', plan.guards.Contract);
  port.register('Mix', plan.guards.Mix);
  port.register('Bin', plan.guards.Bin);
}
