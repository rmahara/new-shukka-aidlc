import { mergeCounts } from './usageCounts.ts';
import type { UsedByCount } from './usageCounts.ts';

// 予定の使用状況の口（C7・BR34.3）。u5 が、起動のときに、伝票を数える見張りを登録する。
// 口は、登録されたすべての見張りを呼び、件数を足し合わせ、0 件を除いて返す。見張りは読むだけ。

/** u5 が作って、u4 の口に登録する見張り（u3 の DeletionGuard とは別の型・別の口）。 */
export interface PlanUsageGuard {
  /** 登録するユニットの名前（例: `u5`）。 */
  readonly registrant: string;
  /** 1 件の予定（キーの文字）を使う伝票の件数を「出荷実績」として返す。 */
  countUsages(planKey: string): readonly UsedByCount[];
  /** 予定のキーの一覧に対する件数の合計。500 件ずつに分けて数える。 */
  countMany(planKeys: readonly string[]): readonly UsedByCount[];
}

export interface PlanUsagePort {
  register(guard: PlanUsageGuard): void;
  usage(planKey: string): readonly UsedByCount[];
  usageMany(planKeys: readonly string[]): readonly UsedByCount[];
  registrants(): readonly string[];
}

class Port implements PlanUsagePort {
  readonly #guards: PlanUsageGuard[] = [];

  register(guard: PlanUsageGuard): void {
    this.#guards.push(guard);
  }

  usage(planKey: string): readonly UsedByCount[] {
    return mergeCounts(this.#guards.flatMap((g) => g.countUsages(planKey)));
  }

  usageMany(planKeys: readonly string[]): readonly UsedByCount[] {
    if (planKeys.length === 0) return [];
    return mergeCounts(this.#guards.flatMap((g) => g.countMany(planKeys)));
  }

  registrants(): readonly string[] {
    return this.#guards.map((g) => g.registrant);
  }
}

export function createPlanUsagePort(): PlanUsagePort {
  return new Port();
}
