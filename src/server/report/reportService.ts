import type { Result } from '../../shared/result.ts';
import type { DeliveryNote, UnitWeighingReport } from '../../shared/report.ts';
import type { Db } from '../db/database.ts';
import type { SlipKey } from '../slip/index.ts';
import { buildDeliveryNote } from './deliveryNote.ts';
import { ReportReadError, ReportStageError } from './errors.ts';
import type { PageLayout } from './layout.ts';
import { readInSnapshot } from './readTransaction.ts';
import { readDeliveryNote, readUnitWeighing } from './sources.ts';
import type { ReportReaders } from './sources.ts';
import type { Calculator } from './u2Gateway.ts';
import { U2Gateway } from './u2Gateway.ts';
import { buildUnitWeighing } from './unitWeighing.ts';
import type { ReportMeasure, ReportOutcome, UnitWeighingCondition } from './types.ts';

/** テストが差し替えられる部分（u2 の呼び出し・時計・ページ分けの方式）。 */
export interface ReportHooks {
  readonly calc?: Partial<Calculator>;
  readonly now?: () => number;
  readonly layout?: PageLayout;
}

const NO_MEASURE: ReportMeasure = {
  readMs: null,
  buildMs: null,
  slipCount: 0,
  pageCount: null,
  warningCount: 0,
  printCriteria: null,
  failedSlips: [],
  failedFields: [],
  omittedSlips: 0,
};

export class ReportService {
  readonly #db: Db;
  readonly #readers: ReportReaders;
  readonly #calc: U2Gateway;
  readonly #now: () => number;
  readonly #layout: PageLayout | undefined;

  constructor(db: Db, readers: ReportReaders, hooks: ReportHooks = {}) {
    this.#db = db;
    this.#readers = readers;
    this.#calc = new U2Gateway(hooks.calc);
    this.#now = hooks.now ?? ((): number => performance.now());
    this.#layout = hooks.layout;
  }

  /** 読み出し → 組み立て。例外には、取れた時間を付ける（記録に出す）。 */
  #timed<S, R>(
    read: () => S,
    build: (source: S) => R,
  ): { readonly source: S; readonly built: R; readonly readMs: number; readonly buildMs: number } {
    const t0 = this.#now();
    let source: S;
    try {
      source = readInSnapshot(this.#db, read);
    } catch (error: unknown) {
      throw stamp(error, Math.round(this.#now() - t0), null);
    }
    const readMs = Math.round(this.#now() - t0);
    const t1 = this.#now();
    try {
      const built = build(source);
      return { source, built, readMs, buildMs: Math.round(this.#now() - t1) };
    } catch (error: unknown) {
      throw stamp(error, readMs, Math.round(this.#now() - t1));
    }
  }

  createUnitWeighing(condition: UnitWeighingCondition): ReportOutcome<UnitWeighingReport> {
    const timed = this.#timed(
      () => readUnitWeighing(this.#readers, condition),
      (outcome) =>
        outcome.kind === 'rejected'
          ? null
          : buildUnitWeighing(outcome.source, condition, {
              calc: this.#calc,
              ...(this.#layout === undefined ? {} : { layout: this.#layout }),
            }),
    );
    const { source, built, readMs, buildMs } = timed;
    if (source.kind === 'rejected' || built === null) {
      const result = source.kind === 'rejected' ? source.result : NO_RESULT;
      return {
        result: result as Result<UnitWeighingReport>,
        measure: { ...NO_MEASURE, readMs, buildMs, printCriteria: condition.printCriteria },
      };
    }
    return { result: built.result, measure: { ...built.parts, readMs, buildMs } };
  }

  createDeliveryNote(key: SlipKey): ReportOutcome<DeliveryNote> {
    const timed = this.#timed(
      () => readDeliveryNote(this.#readers, key),
      (outcome) =>
        outcome.kind === 'rejected' ? null : buildDeliveryNote(outcome.source, this.#calc),
    );
    const { source, built, readMs, buildMs } = timed;
    if (source.kind === 'rejected' || built === null) {
      const result = source.kind === 'rejected' ? source.result : NO_RESULT;
      return {
        result: result as Result<DeliveryNote>,
        measure: { ...NO_MEASURE, readMs, buildMs },
      };
    }
    return { result: built.result, measure: { ...built.parts, readMs, buildMs } };
  }
}

const NO_RESULT: Result<never> = {
  ok: false,
  value: null,
  errors: [{ kind: 'unexpected', field: '', message: '帳票を作れませんでした。', details: {} }],
  warnings: [],
};

function stamp(error: unknown, readMs: number, buildMs: number | null): unknown {
  if (error instanceof ReportStageError || error instanceof ReportReadError) {
    error.readMs = readMs;
    error.buildMs = buildMs;
  }
  return error;
}
