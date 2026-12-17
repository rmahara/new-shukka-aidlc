// u7 の内側の型。読み出した値（ReportSource）は plain な値だけで、組み立ては DB を読まない。
import type { Result } from '../../shared/result.ts';
import type { BatchWithLines } from '../batch/index.ts';
import type {
  Bin,
  CompanySetting,
  Contract,
  MixWithLines,
  ReportCriteria,
} from '../master/index.ts';
import type { PlanWithValues } from '../plan/index.ts';
import type { Slip } from '../slip/index.ts';

/** 検査を通った、単位量計量印字記録の条件（BR61.1）。出荷No の空欄は空の文字。 */
export interface UnitWeighingCondition {
  readonly shipDateFrom: string;
  readonly shipDateTo: string;
  readonly shipNoFrom: string;
  readonly shipNoTo: string;
  readonly printCriteria: boolean;
}

/** 単位量計量印字記録の組み立ての入力（読み出した値）。 */
export interface ReportSource {
  readonly slips: readonly Slip[];
  readonly batches: readonly BatchWithLines[];
  readonly plans: readonly PlanWithValues[];
  readonly mixes: readonly MixWithLines[];
  readonly contracts: readonly Contract[];
  readonly bins: readonly Bin[];
  readonly company: CompanySetting;
  readonly criteria: ReportCriteria;
}

/** 納入書の組み立ての入力。 */
export interface DeliverySource {
  readonly slip: Slip;
  /** 同じ予定の全伝票（対象を含む）。 */
  readonly planSlips: readonly Slip[];
  readonly mixes: readonly MixWithLines[];
  readonly contracts: readonly Contract[];
  readonly bins: readonly Bin[];
  readonly company: CompanySetting;
}

/** 記録に出す、時間と件数だけ（値ではない。observability-design §1）。 */
export interface ReportMeasure {
  readonly readMs: number | null;
  readonly buildMs: number | null;
  readonly slipCount: number;
  readonly pageCount: number | null;
  readonly warningCount: number;
  readonly printCriteria: boolean | null;
  readonly failedSlips: readonly string[];
  readonly failedFields: readonly string[];
  readonly omittedSlips: number;
}

/** 組み立てが決める部分（時間は、サービスが付ける）。 */
export type ReportMeasureParts = Omit<ReportMeasure, 'readMs' | 'buildMs'>;

export interface ReportOutcome<T> {
  readonly result: Result<T>;
  readonly measure: ReportMeasure;
}
