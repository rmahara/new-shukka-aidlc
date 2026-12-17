import { requestResult } from '../api/client.ts';
import type { Result } from '../../shared/result.ts';
import { listContracts as listContractsApi, listMixes as listMixesApi } from '../master/api.ts';
import type { PlanForm, PlanKey, PlanListValue, PlanRow, PlanUpdateBody } from './types.ts';

// u4 の画面が呼ぶ API（C8 の u4 の 5 操作と、選択肢のための u3 の一覧）を、ここに集める。
// 画面のテストは、この入口（または fetch）だけを差し替える。

const enc = encodeURIComponent;

export function targetUrl(key: PlanKey): string {
  return `/api/plans/${enc(key.shipDate)}/${key.shipNo}/${key.branchNo}`;
}

/** 出荷日を省略すれば、サーバーが、今日（なければ一番新しい日）を選ぶ。 */
export const listPlans = (shipDate?: string): Promise<Result<PlanListValue>> =>
  requestResult(shipDate === undefined ? '/api/plans' : `/api/plans?shipDate=${enc(shipDate)}`, {
    method: 'GET',
  });
export const listPlanDates = (): Promise<Result<readonly string[]>> =>
  requestResult('/api/plans/dates', { method: 'GET' });
export const createPlan = (body: PlanForm): Promise<Result<PlanKey>> =>
  requestResult('/api/plans', { method: 'POST', body });
export const updatePlan = (key: PlanKey, body: PlanUpdateBody): Promise<Result<PlanRow>> =>
  requestResult(targetUrl(key), { method: 'PUT', body });
export const deletePlan = (key: PlanKey): Promise<Result<null>> =>
  requestResult(targetUrl(key), { method: 'DELETE' });

// 契約・配合の選択肢（u3 の一覧。ログインで読める）。
export const listContracts = listContractsApi;
export const listMixes = listMixesApi;
