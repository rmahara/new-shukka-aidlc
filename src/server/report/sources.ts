import { fail } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { BatchReference } from '../batch/index.ts';
import type { MasterReference } from '../master/index.ts';
import type { PlanKey, PlanReference } from '../plan/index.ts';
import type { Slip, SlipKey, SlipReference } from '../slip/index.ts';
import { ReportReadError } from './errors.ts';
import type { ReportSourceName, ReportStep } from './errors.ts';
import {
  BATCHES_LIMIT_MESSAGE,
  MAX_BATCHES,
  MAX_PLAN_SLIPS,
  MAX_SLIPS,
  PLAN_SLIPS_LIMIT_MESSAGE,
  SLIPS_LIMIT_MESSAGE,
} from './limits.ts';
import type { DeliverySource, ReportSource, UnitWeighingCondition } from './types.ts';

// 読み出し（取引の中で呼ぶ。口を呼ぶだけで SQL は書かない。BR60.3）。
// 口が失敗の Result を返したら、ReportReadError（口と読み出しの名前だけ。値は持たない）。上限超えは、読み出しの結果を返す。

export interface ReportReaders {
  readonly master: MasterReference;
  readonly plan: PlanReference;
  readonly slip: SlipReference;
  readonly batch: BatchReference;
}

/** 読み出しの結果。上限を超えたときは、呼び出し側が返す失敗の Result を持つ。 */
export type ReadOutcome<T> =
  | { readonly kind: 'read'; readonly source: T }
  | { readonly kind: 'rejected'; readonly result: Result<never> };

/** 失敗の Result を、握りつぶさず例外にする（`?? []` で隠さない）。 */
function take<T>(result: Result<T>, source: ReportSourceName, step: ReportStep): T {
  if (!result.ok || result.value === null) throw new ReportReadError(source, step);
  return result.value;
}

function unique<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}

function planKeysOf(slips: readonly Slip[]): PlanKey[] {
  const keys = new Map<string, PlanKey>();
  for (const s of slips) {
    keys.set(`${s.shipDate}|${s.shipNo}|${s.branchNo}`, {
      shipDate: s.shipDate,
      shipNo: s.shipNo,
      branchNo: s.branchNo,
    });
  }
  return [...keys.values()];
}

const EMPTY_COMPANY = { companyName: '', factoryName: '' } as const;
const EMPTY_CRITERIA = {
  cementThreshold: '0',
  admixtureThreshold: '0',
  waterThreshold: '0',
  fineAggregateThreshold: '0',
  coarseAggregateThreshold: '0',
  chemicalThreshold: '0',
  differenceDigits: 0,
} as const;

function rejected(message: string): ReadOutcome<never> {
  return { kind: 'rejected', result: fail('invalid_input', message, { field: 'shipDateFrom' }) };
}

/** 単位量計量印字記録の読み出し。伝票 → バッチ → 予定 → 配合・契約 → ビン → 会社 → 基準（0 件なら伝票だけ）。 */
export function readUnitWeighing(
  readers: ReportReaders,
  condition: UnitWeighingCondition,
): ReadOutcome<ReportSource> {
  const slips = take(
    readers.slip.findSlips({
      fromDate: condition.shipDateFrom,
      toDate: condition.shipDateTo,
      fromShipNo: condition.shipNoFrom,
      toShipNo: condition.shipNoTo,
    }),
    'C5',
    'slips',
  );
  if (slips.length === 0) {
    return {
      kind: 'read',
      source: {
        slips,
        batches: [],
        plans: [],
        mixes: [],
        contracts: [],
        bins: [],
        company: EMPTY_COMPANY,
        criteria: EMPTY_CRITERIA,
      },
    };
  }
  if (slips.length > MAX_SLIPS) return rejected(SLIPS_LIMIT_MESSAGE);
  const keys: SlipKey[] = slips.map((s) => ({
    shipDate: s.shipDate,
    shipNo: s.shipNo,
    branchNo: s.branchNo,
    slipNo: s.slipNo,
  }));
  const batches = take(readers.batch.listBatchesOfSlips(keys), 'C6', 'batches');
  if (batches.length > MAX_BATCHES) return rejected(BATCHES_LIMIT_MESSAGE);
  const plans = take(readers.plan.getPlans(planKeysOf(slips)), 'C4', 'plans');
  const found = take(
    readers.master.getMixesAndContracts(
      unique(slips.map((s) => s.mixNumber)),
      unique(slips.map((s) => s.contractCode)),
    ),
    'C3',
    'mixes',
  );
  const bins = take(readers.master.listBins(false), 'C3', 'bins');
  const company = take(readers.master.getCompanySetting(), 'C3', 'company');
  const criteria = take(readers.master.getReportCriteria(), 'C3', 'criteria');
  return {
    kind: 'read',
    source: {
      slips,
      batches,
      plans,
      mixes: found.mixes,
      contracts: found.contracts,
      bins,
      company,
      criteria,
    },
  };
}

/** 納入書の読み出し。伝票がなければ not_found の Result（u5 の文）を、そのまま返す。 */
export function readDeliveryNote(
  readers: ReportReaders,
  key: SlipKey,
): ReadOutcome<DeliverySource> {
  const slipResult = readers.slip.getSlip(key);
  if (!slipResult.ok) {
    const kind = slipResult.errors[0]?.kind;
    if (kind === 'not_found') return { kind: 'rejected', result: slipResult as Result<never> };
    throw new ReportReadError('C5', 'slip');
  }
  const slip = take(slipResult, 'C5', 'slip');
  const planSlips = take(
    readers.slip.listSlipsOfPlan({
      shipDate: slip.shipDate,
      shipNo: slip.shipNo,
      branchNo: slip.branchNo,
    }),
    'C5',
    'planSlips',
  );
  if (planSlips.length > MAX_PLAN_SLIPS) {
    return { kind: 'rejected', result: fail('invalid_input', PLAN_SLIPS_LIMIT_MESSAGE) };
  }
  const found = take(
    readers.master.getMixesAndContracts([slip.mixNumber], [slip.contractCode]),
    'C3',
    'mixes',
  );
  const bins = take(readers.master.listBins(false), 'C3', 'bins');
  const company = take(readers.master.getCompanySetting(), 'C3', 'company');
  return {
    kind: 'read',
    source: { slip, planSlips, mixes: found.mixes, contracts: found.contracts, bins, company },
  };
}
