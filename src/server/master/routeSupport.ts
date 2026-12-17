import type { Logger } from 'pino';
import type { z } from 'zod';
import type { Result } from '../../shared/result.ts';
import { failureResultSchema, resultOf } from '../http/schemas.ts';
import type { AuthService } from '../identity/authService.ts';
import type { MasterModule } from './module.ts';
import type { MasterOperation } from './operationLog.ts';
import { MAX_BIN_NUMBER } from './types.ts';

export const TAG = 'u3-master';

export interface MasterRoutesDeps {
  readonly auth: AuthService;
  readonly logger: Logger;
  readonly master: MasterModule;
}

/** 書き込みの操作を、操作の記録で包む（operationLog）。 */
export type Logged = <T>(op: MasterOperation, key: string, work: () => Result<T>) => Result<T>;

/** 宛先（URL の `:name`）の値。 */
export function codeParam(request: { params: unknown }, name: string): string {
  return String((request.params as Record<string, string>)[name] ?? '');
}

/**
 * マスタの書き込み・反映の本文の上限（64KB。NFR8.26）。u1 の BODY_LIMIT_BYTES（1MB）より小さいので、
 * 操作ごとの bodyLimit として設ける。
 */
export const MASTER_BODY_LIMIT_BYTES = 64 * 1024;

const MAX_KEY_LOG_LENGTH = 32;

/** 記録に出すキー（契約コードなど）。長い値は切る（本文の値を記録に流さないため）。 */
export function logKey(value: string | number | undefined): string {
  return String(value ?? '').slice(0, MAX_KEY_LOG_LENGTH);
}

/** C8 に書く応答の状態ごとのスキーマ。成功は 200、失敗は C0 の Result の形。 */
export function responsesFor(
  value: z.ZodType,
  failures: readonly number[],
): Record<number, z.ZodType> {
  return {
    200: resultOf(value),
    ...Object.fromEntries(failures.map((code) => [code, failureResultSchema])),
  };
}

export const READ_FAILURES = [401] as const;
export const CREATE_FAILURES = [400, 401, 403, 409] as const;
export const UPDATE_FAILURES = [400, 401, 403, 404, 409] as const;
export const DELETE_FAILURES = [401, 403, 404, 409] as const;

/**
 * 宛先のビン番号（文字）を、整数にする。数字だけ・1〜13 のとき以外は null。
 * 文字から整数への変換は、桁を 1 つずつ足して行う（number への変換関数を使わない。T14）。
 */
export function parseBinNumber(text: string): number | null {
  if (!/^[0-9]{1,2}$/.test(text)) return null;
  let value = 0;
  for (const char of text) value = value * 10 + (char.charCodeAt(0) - 48);
  return value >= 1 && value <= MAX_BIN_NUMBER ? value : null;
}
