import type { MeResponse } from '../../shared/auth.ts';
import { fail, isKnownErrorKind } from '../../shared/result.ts';
import type { Result, ResultError, ResultWarning } from '../../shared/result.ts';

export const NETWORK_ERROR_MESSAGE = '通信に失敗しました。接続を確かめて、もう一度試してください';
export const UNEXPECTED_RESPONSE_MESSAGE =
  '予期しない応答でした。しばらくしてからやり直してください';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function normalizeError(raw: unknown): ResultError {
  const e = isRecord(raw) ? raw : {};
  const kind =
    typeof e['kind'] === 'string' && isKnownErrorKind(e['kind']) ? e['kind'] : 'unexpected';
  return {
    kind,
    field: typeof e['field'] === 'string' ? e['field'] : '',
    message: typeof e['message'] === 'string' ? e['message'] : UNEXPECTED_RESPONSE_MESSAGE,
    details: isRecord(e['details']) ? e['details'] : {},
  };
}

function normalizeWarning(raw: unknown): ResultWarning {
  const w = isRecord(raw) ? raw : {};
  return {
    kind: typeof w['kind'] === 'string' ? w['kind'] : 'warning',
    field: typeof w['field'] === 'string' ? w['field'] : '',
    message: typeof w['message'] === 'string' ? w['message'] : '',
    details: isRecord(w['details']) ? w['details'] : {},
  };
}

/** 応答の本文を C0 の Result にそろえる。知らない kind は unexpected と同じに扱う。 */
export function toResult<T>(body: unknown): Result<T> {
  if (!isRecord(body) || typeof body['ok'] !== 'boolean') {
    return fail('unexpected', UNEXPECTED_RESPONSE_MESSAGE);
  }
  const errors = Array.isArray(body['errors']) ? body['errors'].map(normalizeError) : [];
  const warnings = Array.isArray(body['warnings']) ? body['warnings'].map(normalizeWarning) : [];
  if (body['ok'] === false && errors.length === 0) {
    return fail('unexpected', UNEXPECTED_RESPONSE_MESSAGE);
  }
  return {
    ok: body['ok'],
    value: body['ok'] ? ((body['value'] ?? null) as T | null) : null,
    errors,
    warnings,
  };
}

/** C8 の操作を呼び、結果を Result で返す。通信の失敗・壊れた応答も Result の失敗にする。 */
export async function requestResult<T>(
  path: string,
  init: { method: 'GET' | 'POST' | 'PUT' | 'DELETE'; body?: unknown },
): Promise<Result<T>> {
  try {
    const hasBody = init.body !== undefined;
    const response = await fetch(path, {
      method: init.method,
      credentials: 'same-origin',
      ...(hasBody
        ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(init.body) }
        : {}),
    });
    return toResult<T>(await response.json());
  } catch {
    return fail('unexpected', NETWORK_ERROR_MESSAGE);
  }
}

export function login(userName: string, password: string): Promise<Result<MeResponse>> {
  return requestResult<MeResponse>('/api/auth/login', {
    method: 'POST',
    body: { userName, password },
  });
}

export function logout(): Promise<Result<null>> {
  return requestResult<null>('/api/auth/logout', { method: 'POST' });
}

export function fetchMe(): Promise<Result<MeResponse>> {
  return requestResult<MeResponse>('/api/auth/me', { method: 'GET' });
}
