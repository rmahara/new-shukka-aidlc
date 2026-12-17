import { mergeCounts } from '../plan/index.ts';
import type { UsedByCount } from '../master/index.ts';

// 伝票の使用状況の口（C7・BR43.3）。u6 が、起動のときに、バッチを数える見張りを登録する。
// 口は、登録されたすべての見張りを呼び、件数を足し合わせ、0 件を除いて返す。見張りは読むだけ。

/** u6 が作って、u5 の口に登録する見張り（u4 の PlanUsageGuard・u3 の DeletionGuard とは別の型・別の口）。 */
export interface SlipUsageGuard {
  /** 登録するユニットの名前（例: `u6`）。 */
  readonly registrant: string;
  /** 1 件の伝票（キーの文字）を使うバッチの件数を「動荷重」として返す。 */
  countUsages(slipKey: string): readonly UsedByCount[];
}

export interface SlipUsagePort {
  register(guard: SlipUsageGuard): void;
  usage(slipKey: string): readonly UsedByCount[];
  registrants(): readonly string[];
}

class Port implements SlipUsagePort {
  readonly #guards: SlipUsageGuard[] = [];

  register(guard: SlipUsageGuard): void {
    this.#guards.push(guard);
  }

  usage(slipKey: string): readonly UsedByCount[] {
    return mergeCounts(this.#guards.flatMap((g) => g.countUsages(slipKey)));
  }

  registrants(): readonly string[] {
    return this.#guards.map((g) => g.registrant);
  }
}

export function createSlipUsagePort(): SlipUsagePort {
  return new Port();
}
