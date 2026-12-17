/** C0 共通の「結果」の形。画面もサーバーも、この形で成功と失敗を受け渡す。 */
export const ERROR_KINDS = [
  'invalid_input',
  'duplicate',
  'in_use',
  'forbidden',
  'unauthenticated',
  'not_found',
  'conflict',
  'unexpected',
] as const;
export type ErrorKind = (typeof ERROR_KINDS)[number];

export interface ResultError {
  readonly kind: ErrorKind;
  /** どの項目か。項目に結びつかないときは空文字。 */
  readonly field: string;
  /** 利用者に知らせる文（日本語）。 */
  readonly message: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface ResultWarning {
  readonly kind: string;
  readonly field: string;
  readonly message: string;
  readonly details: Readonly<Record<string, unknown>>;
}

export interface Result<T> {
  readonly ok: boolean;
  /** 成功のときの中身。失敗のときは null。 */
  readonly value: T | null;
  readonly errors: readonly ResultError[];
  readonly warnings: readonly ResultWarning[];
}

export function ok<T>(value: T, warnings: readonly ResultWarning[] = []): Result<T> {
  return { ok: true, value, errors: [], warnings };
}

export interface FailOptions {
  readonly field?: string;
  readonly details?: Readonly<Record<string, unknown>>;
}

export function fail(kind: ErrorKind, message: string, options: FailOptions = {}): Result<never> {
  return {
    ok: false,
    value: null,
    errors: [{ kind, field: options.field ?? '', message, details: options.details ?? {} }],
    warnings: [],
  };
}

/** 呼び出す側は、知らない kind を unexpected と同じに扱う（C0 の rules）。 */
export function isKnownErrorKind(kind: string): kind is ErrorKind {
  return (ERROR_KINDS as readonly string[]).includes(kind);
}
