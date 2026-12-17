import { requestResult } from '../api/client.ts';
import type { Result } from '../../shared/result.ts';
import type {
  Bin,
  CompanySetting,
  Contract,
  MixBody,
  MixLineBody,
  MixWithLines,
  ReflectValue,
  Usage,
} from './types.ts';

// u3 の画面が呼ぶ API（C8 の 19 操作のうち、画面が使うもの）を、ここに集める。
// 画面のテストは、この入口（または fetch）だけを差し替える。

const enc = encodeURIComponent;

// --- 契約 ---
export const listContracts = (): Promise<Result<readonly Contract[]>> =>
  requestResult('/api/contracts', { method: 'GET' });
export const createContract = (body: Contract): Promise<Result<Contract>> =>
  requestResult('/api/contracts', { method: 'POST', body });
export const updateContract = (code: string, body: Contract): Promise<Result<Contract>> =>
  requestResult(`/api/contracts/${enc(code)}`, { method: 'PUT', body });
export const deleteContract = (code: string): Promise<Result<null>> =>
  requestResult(`/api/contracts/${enc(code)}`, { method: 'DELETE' });

// --- 配合 ---
export const listMixes = (): Promise<Result<readonly MixWithLines[]>> =>
  requestResult('/api/mixes', { method: 'GET' });
export const createMix = (body: MixBody): Promise<Result<MixWithLines>> =>
  requestResult('/api/mixes', { method: 'POST', body });
export const updateMix = (number: string, body: MixBody): Promise<Result<MixWithLines>> =>
  requestResult(`/api/mixes/${enc(number)}`, { method: 'PUT', body });
export const deleteMix = (number: string): Promise<Result<null>> =>
  requestResult(`/api/mixes/${enc(number)}`, { method: 'DELETE' });
export const reflectMix = (
  mixNumber: string,
  lines: readonly MixLineBody[],
): Promise<Result<ReflectValue>> =>
  requestResult('/api/mixes/reflect', { method: 'POST', body: { mixNumber, lines } });

// --- 計量ビン ---
export const listBins = (): Promise<Result<readonly Bin[]>> =>
  requestResult('/api/bins', { method: 'GET' });
export const createBin = (body: Bin): Promise<Result<Bin>> =>
  requestResult('/api/bins', { method: 'POST', body });
export const updateBin = (binNumber: number, body: Bin): Promise<Result<Bin>> =>
  requestResult(`/api/bins/${binNumber}`, { method: 'PUT', body });
export const deleteBin = (binNumber: number): Promise<Result<null>> =>
  requestResult(`/api/bins/${binNumber}`, { method: 'DELETE' });
export const binUsage = (binNumber: number): Promise<Result<Usage>> =>
  requestResult(`/api/bins/${binNumber}/usage`, { method: 'GET' });

// --- 会社名・工場名 ---
export const getCompany = (): Promise<Result<CompanySetting>> =>
  requestResult('/api/settings/company', { method: 'GET' });
export const saveCompany = (body: CompanySetting): Promise<Result<CompanySetting>> =>
  requestResult('/api/settings/company', { method: 'PUT', body });
