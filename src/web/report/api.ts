import { requestResult } from '../api/client.ts';
import type { Result } from '../../shared/result.ts';
import type { DeliveryNote, UnitWeighingReport } from '../../shared/report.ts';
import { listSlipDates as listSlipDatesApi } from '../slip/api.ts';

// u7 の画面が呼ぶ API（C8 の u7 の 2 操作と、初期値のための u5・u3 の読み出し）を、ここに集める。
// 帳票は保存しない。基準の保存（管理者だけ）は、u3 の操作を呼ぶ。

const enc = encodeURIComponent;

export interface UnitWeighingQuery {
  readonly shipDateFrom: string;
  readonly shipDateTo: string;
  readonly shipNoFrom: string;
  readonly shipNoTo: string;
  readonly printCriteria: boolean;
}

export interface CriteriaValue {
  readonly cementThreshold: string;
  readonly admixtureThreshold: string;
  readonly waterThreshold: string;
  readonly fineAggregateThreshold: string;
  readonly coarseAggregateThreshold: string;
  readonly chemicalThreshold: string;
  readonly differenceDigits: number;
}

export interface DeliveryTarget {
  readonly shipDate: string;
  readonly shipNo: string;
  readonly branchNo: string;
  readonly slipNo: string;
}

export function getUnitWeighing(query: UnitWeighingQuery): Promise<Result<UnitWeighingReport>> {
  const params = new URLSearchParams({
    shipDateFrom: query.shipDateFrom,
    shipDateTo: query.shipDateTo,
    printCriteria: String(query.printCriteria),
  });
  if (query.shipNoFrom !== '') params.set('shipNoFrom', query.shipNoFrom);
  if (query.shipNoTo !== '') params.set('shipNoTo', query.shipNoTo);
  return requestResult(`/api/reports/unit-weighing?${params.toString()}`, { method: 'GET' });
}

export const getDeliveryNote = (target: DeliveryTarget): Promise<Result<DeliveryNote>> =>
  requestResult(
    `/api/reports/delivery-note/${enc(target.shipDate)}/${enc(target.shipNo)}/${enc(target.branchNo)}/${enc(target.slipNo)}`,
    { method: 'GET' },
  );

export const getCriteria = (): Promise<Result<CriteriaValue>> =>
  requestResult('/api/settings/report-criteria', { method: 'GET' });

export const saveCriteria = (body: CriteriaValue): Promise<Result<CriteriaValue>> =>
  requestResult('/api/settings/report-criteria', { method: 'PUT', body });

export const listSlipDates = listSlipDatesApi;
