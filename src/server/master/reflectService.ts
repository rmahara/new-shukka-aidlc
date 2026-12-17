import type { Problem } from '../../calc/index.ts';
import { ok } from '../../shared/result.ts';
import type { Result, ResultError } from '../../shared/result.ts';
import type { BinStore } from './binStore.ts';
import type { MixStore } from './mixStore.ts';
import { invalidFromErrors, invalidInput } from './results.ts';
import { reflectWithMaster } from './reflectInput.ts';
import { validateMixLines } from './validateMixLines.ts';
import type { MixLineRaw } from './validateMixLines.ts';

export interface ReflectRequest {
  /** 修正の画面からの呼び出しでは、配合番号を渡す（保存済みの単位量と同じ値を、桁の検査から外すため。BR13.2）。 */
  readonly mixNumber?: string | undefined;
  readonly lines?: readonly MixLineRaw[] | undefined;
}

export interface ReflectValue {
  readonly tableUnitQuantities: readonly {
    readonly binNumber: number;
    readonly tableUnitQuantity: string | null;
  }[];
}

/** u2 の problems を、そのまま invalid_input の errors に直す（BR13.1）。 */
export function problemsToErrors(problems: readonly Problem[]): ResultError[] {
  return problems.map((problem) => ({
    kind: 'invalid_input' as const,
    field: problem.field,
    message: problem.message,
    details: {},
  }));
}

/** 配合表単位量への反映（BR13.1）。保存しない。読み出しだけなので、取引は使わない。 */
export class ReflectService {
  readonly #bins: BinStore;
  readonly #mixes: MixStore;

  constructor(bins: BinStore, mixes: MixStore) {
    this.#bins = bins;
    this.#mixes = mixes;
  }

  reflect(request: ReflectRequest): Result<ReflectValue> {
    const inUseBins = this.#bins.list(true);
    const savedLines =
      request.mixNumber === undefined || request.mixNumber === ''
        ? []
        : this.#mixes.getLines(request.mixNumber);
    const checked = validateMixLines(request.lines ?? [], {
      inUseBins,
      savedLines,
      withTable: false,
    });
    if (!checked.ok) return invalidInput(checked.issues);
    const outcome = reflectWithMaster(inUseBins, checked.value);
    if (!outcome.ok) return invalidFromErrors(problemsToErrors(outcome.problems));
    return ok({
      tableUnitQuantities: inUseBins.map((bin) => ({
        binNumber: bin.binNumber,
        tableUnitQuantity: outcome.values.get(bin.binNumber) ?? null,
      })),
    });
  }
}
