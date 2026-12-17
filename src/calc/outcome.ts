import type { CalculationOutcome, Problem } from './types.ts';

export function success<T>(value: T): CalculationOutcome<T> {
  return { ok: true, value, problems: [] };
}

export function failure<T>(problems: readonly Problem[]): CalculationOutcome<T> {
  return { ok: false, problems };
}
