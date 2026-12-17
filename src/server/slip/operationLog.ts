import type { Logger } from 'pino';
import type { Result } from '../../shared/result.ts';
import { safeError } from '../master/index.ts';

/** 操作の名前（observability-design §1）。 */
export type SlipOperation = 'slip.create' | 'slip.update' | 'slip.delete';

/**
 * 書き込みの操作を包み、記録を 1 行出す（NFR8.49）。出すのは、操作の名前・キー・結果・時間だけ。
 * 入力の本文は受け取らない（値が記録の呼び出しに届かない作り。NFR8.47）。
 * 成功と業務上の拒否は info、想定外の失敗は error。想定外の例外は、記録してから投げ直す。
 * `keyOf` は、結果から記録に出すキーを決める（登録は、成功したとき、振った番号つき）。
 */
export function withOperationLog<T>(
  logger: Logger,
  operation: SlipOperation,
  key: string,
  work: () => Result<T>,
  keyOf?: (result: Result<T>) => string,
): Result<T> {
  const started = performance.now();
  const elapsed = (): number => Math.round(performance.now() - started);
  try {
    const result = work();
    const kind = result.ok ? 'ok' : (result.errors[0]?.kind ?? 'unexpected');
    const level = kind === 'unexpected' ? 'error' : 'info';
    logger[level](
      {
        event: 'slip.write',
        operation,
        key: keyOf === undefined ? key : keyOf(result),
        result: kind,
        durationMs: elapsed(),
      },
      operation,
    );
    return result;
  } catch (error: unknown) {
    logger.error(
      {
        event: 'slip.write',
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
