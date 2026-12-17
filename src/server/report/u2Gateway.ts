import {
  assignColumns,
  computeBackward,
  computeDeliveryNoteItems,
  computeForward,
  formatDecimal,
  judge,
} from '../../calc/index.ts';
import type {
  BackwardInput,
  BackwardResult,
  CalculationOutcome,
  ColumnAssignment,
  ColumnBin,
  DeliveryNoteInput,
  DeliveryNoteItems,
  ForwardInput,
  ForwardOutput,
  JudgeInput,
  JudgeResult,
} from '../../calc/index.ts';
import { ReportCalcProblem, ReportStageError } from './errors.ts';
import type { ReportStage } from './errors.ts';

// u2（src/calc）を読み込む唯一のファイル。段階の名前つきの包みで呼ぶ（reliability-design §2）。
//  - problems → ReportCalcProblem（伝票ごとに集めて invalid_input にする。BR60.4）
//  - 例外 → ReportStageError（固定の文・cause なし。想定外の失敗）

/** u2 の 6 つの公開の操作。テストが `hooks.calc` で、一部を差し替える。 */
export interface Calculator {
  readonly assignColumns: (bins: readonly ColumnBin[]) => CalculationOutcome<ColumnAssignment>;
  readonly computeForward: (input: ForwardInput) => CalculationOutcome<ForwardOutput>;
  readonly judge: (input: JudgeInput) => CalculationOutcome<JudgeResult>;
  readonly computeBackward: (input: BackwardInput) => CalculationOutcome<BackwardResult>;
  readonly computeDeliveryNoteItems: (
    input: DeliveryNoteInput,
  ) => CalculationOutcome<DeliveryNoteItems>;
  readonly formatDecimal: (value: string | null, digits: number) => CalculationOutcome<string>;
}

export const DEFAULT_CALCULATOR: Calculator = {
  assignColumns,
  computeForward,
  judge,
  computeBackward,
  computeDeliveryNoteItems,
  formatDecimal,
};

/** 段階つきの呼び出し。ok でなければ ReportCalcProblem、例外なら ReportStageError。 */
function run<T>(stage: ReportStage, work: () => CalculationOutcome<T>, field?: string): T {
  let outcome: CalculationOutcome<T>;
  try {
    outcome = work();
  } catch {
    throw new ReportStageError(stage);
  }
  if (!outcome.ok) {
    // 値は持たない（u2 の problems は固定の文と field だけ）。format は、呼び出し側が付けた名前を field にする。
    throw new ReportCalcProblem(
      stage,
      outcome.problems.map((p) => ({
        field: field ?? p.field,
        message: p.message,
      })),
    );
  }
  return outcome.value;
}

export class U2Gateway {
  readonly #calc: Calculator;

  constructor(calc: Partial<Calculator> = {}) {
    this.#calc = { ...DEFAULT_CALCULATOR, ...calc };
  }

  columns(bins: readonly ColumnBin[]): ColumnAssignment {
    return run('columns', () => this.#calc.assignColumns(bins));
  }

  forward(input: ForwardInput): ForwardOutput {
    return run('forward', () => this.#calc.computeForward(input));
  }

  judge(input: JudgeInput): JudgeResult {
    return run('judge', () => this.#calc.judge(input));
  }

  backward(input: BackwardInput): BackwardResult {
    return run('backward', () => this.#calc.computeBackward(input));
  }

  deliveryNote(input: DeliveryNoteInput): DeliveryNoteItems {
    return run('deliveryNote', () => this.#calc.computeDeliveryNoteItems(input));
  }

  /** 表示用の固定桁の文字（桁 0〜4）。空欄は空の文字。field は、失敗のときの名前。 */
  format(value: string | null, digits: number, field: string): string {
    return run('format', () => this.#calc.formatDecimal(value, digits), field);
  }
}
