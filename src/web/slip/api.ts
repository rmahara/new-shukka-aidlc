import { requestResult } from '../api/client.ts';
import type { Result } from '../../shared/result.ts';
import { listPlans as listPlansApi } from '../plan/api.ts';
import type {
  SlipCreateBody,
  SlipCreated,
  SlipKey,
  SlipListValue,
  SlipRow,
  SlipUpdateBody,
} from './types.ts';

// u5 の画面が呼ぶ API（C8 の u5 の 5 操作と、予定の選択肢のための u4 の一覧）を、ここに集める。
// 画面のテストは、この入口（または fetch）だけを差し替える。

const enc = encodeURIComponent;

export function targetUrl(key: SlipKey): string {
  return `/api/slips/${enc(key.shipDate)}/${key.shipNo}/${key.branchNo}/${key.slipNo}`;
}

/** 出荷日を省略すれば、サーバーが、伝票がある一番新しい日（なければ今日）を選ぶ。 */
export const listSlips = (shipDate?: string): Promise<Result<SlipListValue>> =>
  requestResult(shipDate === undefined ? '/api/slips' : `/api/slips?shipDate=${enc(shipDate)}`, {
    method: 'GET',
  });
export const listSlipDates = (): Promise<Result<readonly string[]>> =>
  requestResult('/api/slips/dates', { method: 'GET' });
export const createSlip = (body: SlipCreateBody): Promise<Result<SlipCreated>> =>
  requestResult('/api/slips', { method: 'POST', body });
export const updateSlip = (key: SlipKey, body: SlipUpdateBody): Promise<Result<SlipRow>> =>
  requestResult(targetUrl(key), { method: 'PUT', body });
export const deleteSlip = (key: SlipKey): Promise<Result<null>> =>
  requestResult(targetUrl(key), { method: 'DELETE' });

// 予定の選択肢（u4 の一覧。その日の予定。ログインで読める）。
export const listPlansOfDate = listPlansApi;
