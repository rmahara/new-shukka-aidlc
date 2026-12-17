import type { Result } from '../../shared/result.ts';
import { requestResult } from '../api/client.ts';
import type {
  BatchCreateBody,
  BatchDetailValue,
  BatchKey,
  BatchListValue,
  BatchUpdateBody,
  BatchValue,
} from './types.ts';

// u6 の画面が呼ぶ API（C8 の u6 の 5 操作）を、ここに集める。画面のテストは、この入口だけを差し替える。

export function targetUrl(key: BatchKey): string {
  const { shipDate, shipNo, branchNo, slipNo, batchNo } = key;
  return `/api/batches/${encodeURIComponent(shipDate)}/${shipNo}/${branchNo}/${slipNo}/${batchNo}`;
}

/** 出荷日を省略すれば、サーバーが、伝票がある一番新しい日（なければ今日）を選ぶ。 */
export const listBatches = (shipDate?: string): Promise<Result<BatchListValue>> =>
  requestResult(
    shipDate === undefined
      ? '/api/batches'
      : `/api/batches?shipDate=${encodeURIComponent(shipDate)}`,
    { method: 'GET' },
  );
export const getBatch = (key: BatchKey): Promise<Result<BatchDetailValue>> =>
  requestResult(targetUrl(key), { method: 'GET' });
export const createBatch = (body: BatchCreateBody): Promise<Result<BatchKey>> =>
  requestResult('/api/batches', { method: 'POST', body });
export const updateBatch = (key: BatchKey, body: BatchUpdateBody): Promise<Result<BatchValue>> =>
  requestResult(targetUrl(key), { method: 'PUT', body });
export const deleteBatch = (key: BatchKey): Promise<Result<null>> =>
  requestResult(targetUrl(key), { method: 'DELETE' });
