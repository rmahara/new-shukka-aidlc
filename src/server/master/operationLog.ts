import type { Logger } from 'pino';
import type { Result } from '../../shared/result.ts';
import { StoreError } from './storeError.ts';

/** 操作の名前（observability-design §1）。 */
export type MasterOperation =
  | 'contract.create'
  | 'contract.update'
  | 'contract.delete'
  | 'mix.create'
  | 'mix.update'
  | 'mix.delete'
  | 'mix.reflect'
  | 'bin.create'
  | 'bin.update'
  | 'bin.delete'
  | 'settings.company.update'
  | 'settings.criteria.update';

/**
 * 例外から、記録してよい部分だけを取り出す（NFR8.33）。StoreError は、コードと固定の文だけ。
 * それ以外の例外は、種類の名前だけ（message に入力の値が入りうるため、出さない）。
 */
export function safeError(error: unknown): { type: string; code?: string; message: string } {
  if (error instanceof StoreError) {
    return { type: error.name, code: error.sqliteCode, message: error.message };
  }
  const type = error instanceof Error ? error.name : 'NonError';
  return { type, message: '想定外の失敗' };
}

/**
 * 書き込みの操作を包み、記録を 1 行出す（NFR8.32）。操作の名前・キー・結果・時間だけを受け取り、
 * 入力の本文は受け取らない（値が記録の呼び出しに届かない作り。NFR8.33）。
 * 成功と業務上の拒否は info、想定外の失敗は error。想定外の例外は、記録してから投げ直す。
 */
export function withOperationLog<T>(
  logger: Logger,
  operation: MasterOperation,
  key: string,
  work: () => Result<T>,
): Result<T> {
  const started = performance.now();
  const elapsed = (): number => Math.round(performance.now() - started);
  try {
    const result = work();
    const kind = result.ok ? 'ok' : (result.errors[0]?.kind ?? 'unexpected');
    const level = kind === 'unexpected' ? 'error' : 'info';
    logger[level](
      { event: 'master.write', operation, key, result: kind, durationMs: elapsed() },
      operation,
    );
    return result;
  } catch (error: unknown) {
    logger.error(
      {
        event: 'master.write',
        operation,
        key,
        result: 'unexpected',
        durationMs: elapsed(),
        err: safeError(error),
      },
      operation,
    );
    throw error;
  }
}
