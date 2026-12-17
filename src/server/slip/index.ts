// u5（出荷実績＝伝票）の公開の入口。下流のユニット（u6・u7）と、アプリの組み立て（app.ts・main.ts）は、ここから使う。
import type { PlanUsagePort } from '../plan/index.ts';
import type { SlipModule } from './module.ts';

export { registerSlipRoutes, SLIP_OPERATIONS } from './routes.ts';
export type { SlipRoutesDeps } from './routes.ts';
export { createSlipModule } from './module.ts';
export type { SlipModule, SlipModuleHooks } from './module.ts';
export { createSlipUsagePort } from './usagePort.ts';
export type { SlipUsageGuard, SlipUsagePort } from './usagePort.ts';
export { SlipReference } from './reference.ts';
export { formatSlipKey, parseSlipKey } from './slipKey.ts';
export {
  SLIP_PORT_EXPECTED,
  SlipPortCheckError,
  verifySlipPortRegistrations,
} from './portCheck.ts';
export type { SlipHooks } from './slipService.ts';
export type * from './types.ts';

/** u5 が組み込まれたことを示す名前。起動の確認の対象の一覧（BUILT_IN_UNITS に足して使う）に入れる。 */
export const SLIP_UNIT = 'u5';

/** u5 の見張りを、u4 の予定の使用状況の口に登録する（BR43.2）。 */
export function registerSlipGuards(port: PlanUsagePort, slip: SlipModule): void {
  port.register(slip.guard);
}
