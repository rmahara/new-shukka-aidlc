import type { ResultError } from '../../shared/result.ts';

/** Result の errors から、指定した欄（field）のものだけを選ぶ（C10 FieldError）。 */
export function errorsForField(
  errors: readonly ResultError[],
  field: string,
): readonly ResultError[] {
  return errors.filter((e) => e.field === field);
}

export interface FieldErrorProps {
  readonly field: string;
  readonly errors: readonly ResultError[];
}

/** 欄の近くに出すエラー。欄の input には aria-describedby={`${field}-error`} を結びつける。 */
export function FieldError({ field, errors }: FieldErrorProps) {
  const own = errorsForField(errors, field);
  if (own.length === 0) return null;
  return (
    <p id={`${field}-error`} className="field-error" data-testid={`field-error-${field}`}>
      <span aria-hidden="true">✖</span> {own.map((e) => e.message).join(' ')}
    </p>
  );
}
