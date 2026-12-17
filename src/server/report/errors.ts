// u7 が投げる例外。固定の文だけを持ち、元の例外を cause に持たない（decimal.js の入力の値が記録に出ないため。NFR8.62）。

export type ReportStage =
  | 'sum'
  | 'round'
  | 'columns'
  | 'forward'
  | 'judge'
  | 'backward'
  | 'format'
  | 'deliveryNote'
  | 'paginate'
  | 'assemble';

export type ReportSourceName = 'C3' | 'C4' | 'C5' | 'C6';

export type ReportStep =
  'slips' | 'batches' | 'plans' | 'mixes' | 'bins' | 'company' | 'criteria' | 'slip' | 'planSlips';

/** 取れたところまでの時間（記録に出す。値ではない）。 */
export interface PartialTiming {
  readMs: number | null;
  buildMs: number | null;
}

/** u2・10 進の部品・組み立ての想定外の失敗。段階の名前だけを持つ。 */
export class ReportStageError extends Error implements PartialTiming {
  readonly stage: ReportStage;
  readMs: number | null = null;
  buildMs: number | null = null;
  constructor(stage: ReportStage) {
    super('帳票の組み立てで想定外の失敗が起きました。');
    this.name = 'ReportStageError';
    this.stage = stage;
  }
}

/** 読み出しの口が失敗の Result を返したとき。口と読み出しの名前だけを持つ。 */
export class ReportReadError extends Error implements PartialTiming {
  readonly source: ReportSourceName;
  readonly step: ReportStep;
  readMs: number | null = null;
  buildMs: number | null = null;
  constructor(source: ReportSourceName, step: ReportStep) {
    super('帳票の読み出しで想定外の失敗が起きました。');
    this.name = 'ReportReadError';
    this.source = source;
    this.step = step;
  }
}

export interface CalcProblem {
  readonly field: string;
  readonly message: string;
}

/**
 * 保存された値が u2 の入力の約束から外れていたとき（BR60.4）。伝票ごとに集めて invalid_input にする。
 * 値は持たない（field の名前と u2 の固定の文だけ）。
 */
export class ReportCalcProblem extends Error {
  readonly stage: ReportStage;
  readonly problems: readonly CalcProblem[];
  constructor(stage: ReportStage, problems: readonly CalcProblem[]) {
    super('帳票を作れない値があります。');
    this.name = 'ReportCalcProblem';
    this.stage = stage;
    this.problems = problems;
  }
}
