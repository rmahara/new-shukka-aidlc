import type {
  CalculationOutcome,
  ForwardBin,
  JudgeBin,
  JudgeCriteria,
  Problem,
  ReflectBin,
} from '../../../src/calc/index.ts';

// テスト用の組み立て。材料・数値は、調査メモの架空の例と、作った値だけ（NFR5.2）。

export const rb = (
  binNumber: number,
  category: number,
  decimalPlaces: number,
  ratio: string | null,
  unitQuantity: string | null,
): ReflectBin => ({ binNumber, category, decimalPlaces, ratio, unitQuantity });

export const fb = (
  binNumber: number,
  category: number,
  decimalPlaces: number,
  instructionValue: string | null,
  surfaceWaterRate: string | null = null,
): ForwardBin => ({ binNumber, category, decimalPlaces, instructionValue, surfaceWaterRate });

export const jb = (
  binNumber: number,
  category: number,
  decimalPlaces: number,
  settingTotal: string | null,
  measuredTotal: string | null,
): JudgeBin => ({ binNumber, category, decimalPlaces, settingTotal, measuredTotal });

export const criteria = (
  thresholds: JudgeCriteria['thresholds'] = {},
  differenceDigits = 1,
): JudgeCriteria => ({ thresholds, differenceDigits });

/** 成功の結果の値を取り出す。失敗なら、テストを失敗にする。 */
export function valueOf<T>(outcome: CalculationOutcome<T>): T {
  if (!outcome.ok) throw new Error(`成功のはずが失敗: ${JSON.stringify(outcome.problems)}`);
  return outcome.value;
}

/** 失敗の Problem の一覧を取り出す。成功なら、テストを失敗にする。 */
export function problemsOf<T>(outcome: CalculationOutcome<T>): readonly Problem[] {
  if (outcome.ok) throw new Error('失敗のはずが成功');
  return outcome.problems;
}

/** 入力の型を外して、誤った入力を作る。 */
export function bad<T>(value: unknown): T {
  return value as T;
}
