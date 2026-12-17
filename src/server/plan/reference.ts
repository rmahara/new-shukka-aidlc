import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { MasterReference } from '../master/index.ts';
import { formatPlanKey, planNotFoundMessage } from './planKey.ts';
import type { PlanStore } from './planStore.ts';
import type { Today } from './today.ts';
import type { Plan, PlanKey, PlanList, PlanListRow, PlanWithValues } from './types.ts';

/**
 * 予定の参照（C4・BR36.1）。読み出しだけで、何も変更しない。権限は確認しない（入口が確認する）。
 * u5・u7 から呼ばれる。まとめて読むので、予定の件数が増えても、読む回数は増えない。
 */
export class PlanReference {
  readonly #store: PlanStore;
  readonly #master: MasterReference;
  readonly #today: Today;

  constructor(store: PlanStore, master: MasterReference, today: Today) {
    this.#store = store;
    this.#master = master;
    this.#today = today;
  }

  /** キーで 1 件と、その指示値の行。なければ not_found。 */
  getPlan(key: PlanKey): Result<PlanWithValues> {
    const plan = this.#store.get(key);
    if (plan === undefined) return fail('not_found', planNotFoundMessage(key));
    return ok({ plan, values: this.#store.getValues(key) });
  }

  /** 1 日の予定（出荷No・枝番の順）。 */
  listPlansByDate(shipDate: string): Result<Plan[]> {
    return ok(this.#store.listByDate(shipDate));
  }

  /** 予定がある出荷日（新しい順）。 */
  listPlanDates(): Result<string[]> {
    return ok(this.#store.listDates());
  }

  /** キーの一覧に対する予定と指示値。見つからないキーは含めない（並びは出荷日・出荷No・枝番）。 */
  getPlans(keys: readonly PlanKey[]): Result<PlanWithValues[]> {
    const { plans, values } = this.#store.getMany(keys);
    return ok(plans.map((plan) => ({ plan, values: values.get(formatPlanKey(plan)) ?? [] })));
  }

  /**
   * 画面の一覧（S-2。BR35.1）。出荷日を指定しなければ、今日の予定があれば今日、なければ一番新しい日。
   * 契約の施工者名・現場名・配合の呼び方を、u3 の C3 でまとめて足す（問い合わせは予定 1 + 3 回以内）。
   */
  listForScreen(requested?: string): Result<PlanList> {
    const shipDate = requested ?? this.#initialDate();
    if (shipDate === null) return ok({ shipDate: null, plans: [] });
    const plans = this.#store.listByDate(shipDate);
    return ok({ shipDate, plans: this.#withNames(plans) });
  }

  #initialDate(): string | null {
    const dates = this.#store.listDates();
    const today = this.#today();
    return dates.includes(today) ? today : (dates[0] ?? null);
  }

  #withNames(plans: readonly Plan[]): PlanListRow[] {
    if (plans.length === 0) return [];
    const mixNumbers = [...new Set(plans.map((p) => p.mixNumber))];
    const contractCodes = [...new Set(plans.map((p) => p.contractCode))];
    const found = this.#master.getMixesAndContracts(mixNumbers, contractCodes).value;
    const mixes = new Map((found?.mixes ?? []).map((m) => [m.mix.mixNumber.toLowerCase(), m.mix]));
    const contracts = new Map(
      (found?.contracts ?? []).map((c) => [c.contractCode.toLowerCase(), c]),
    );
    return plans.map((plan) => ({
      ...plan,
      contractorName: contracts.get(plan.contractCode.toLowerCase())?.contractorName ?? '',
      siteName: contracts.get(plan.contractCode.toLowerCase())?.siteName ?? '',
      mixName: mixes.get(plan.mixNumber.toLowerCase())?.mixName ?? '',
    }));
  }
}
