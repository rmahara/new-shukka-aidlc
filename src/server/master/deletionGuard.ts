import type { Db } from '../db/database.ts';
import type { Statement } from './sqlSupport.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';

// 削除の見張りの口（C7・ADR-007）。下流のユニット（u4・u6）が、起動のときに、見張りを登録する。
// 口は、登録されたすべての見張りを呼び、種類ごとの件数を足し合わせ、件数 0 の種類を除き、
// 優先度の高い順（動荷重 > 出荷実績 > 出荷予定 > 配合表）に並べて返す。見張りは、読むだけで、何も変更しない。
// 見張りは同期の関数で、同じデータベースの接続を使う。呼ぶ側が、取引の中で呼ぶ（BR10.5）。

export type GuardTargetKind = 'Contract' | 'Mix' | 'Bin';
export const GUARD_TARGET_KINDS: readonly GuardTargetKind[] = ['Contract', 'Mix', 'Bin'];

export const USED_BY = {
  dynamicLoad: '動荷重',
  shippingRecord: '出荷実績',
  shippingPlan: '出荷予定',
  mixTable: '配合表',
} as const;

/** 使っているものの種類ごとの優先度。大きいほど、利用者への知らせの先頭に出す。 */
export const USED_BY_PRIORITY: Readonly<Record<string, number>> = {
  [USED_BY.dynamicLoad]: 4,
  [USED_BY.shippingRecord]: 3,
  [USED_BY.shippingPlan]: 2,
  [USED_BY.mixTable]: 1,
};

export interface UsedByCount {
  readonly usedBy: string;
  readonly count: number;
}

export interface UsageReport {
  readonly total: number;
  readonly byUsedBy: readonly UsedByCount[];
}

/** 登録する側（u4・u6）が作る見張り。 */
export interface DeletionGuard {
  /** 登録するユニットの名前（起動の確認の対象。例: `u4`・`u6`）。 */
  readonly registrant: string;
  readonly usedByCategories: readonly { readonly usedBy: string; readonly priority: number }[];
  /** キーを使っている件数を、種類ごとに返す。読むだけ。 */
  countUsages(key: string): readonly UsedByCount[];
}

export interface DeletionGuardPort {
  register(targetKind: GuardTargetKind, guard: DeletionGuard): void;
  usage(targetKind: GuardTargetKind, key: string): Result<UsageReport>;
  checkDelete(targetKind: GuardTargetKind, key: string): Result<null>;
  /** 種類ごとの、登録されている登録者の名前（起動の確認に使う）。 */
  registrants(): Readonly<Record<GuardTargetKind, readonly string[]>>;
}

const TARGET_LABELS: Readonly<Record<GuardTargetKind, string>> = {
  Contract: '契約',
  Mix: '配合',
  Bin: '計量ビン',
};

function priorityOf(usedBy: string): number {
  return USED_BY_PRIORITY[usedBy] ?? 0;
}

/** 件数を足し合わせ、0 件の種類を除き、優先度の高い順に並べる。 */
export function mergeUsages(counts: readonly UsedByCount[]): UsageReport {
  const sums = new Map<string, number>();
  for (const { usedBy, count } of counts) {
    sums.set(usedBy, (sums.get(usedBy) ?? 0) + count);
  }
  const byUsedBy = [...sums.entries()]
    .filter(([, count]) => count > 0)
    .map(([usedBy, count]) => ({ usedBy, count }))
    .sort((a, b) => priorityOf(b.usedBy) - priorityOf(a.usedBy));
  return { total: byUsedBy.reduce((sum, item) => sum + item.count, 0), byUsedBy };
}

/** 使用中のときの失敗（in_use）。知らせる文は、先頭の（優先度が最も高い）種類から作る。 */
export function inUseFailure(
  targetKind: GuardTargetKind,
  report: UsageReport,
  hints: readonly string[] = [],
): Result<never> {
  const top = report.byUsedBy[0];
  const lead =
    top === undefined
      ? `この${TARGET_LABELS[targetKind]}は使われているため、削除できません。`
      : `この${TARGET_LABELS[targetKind]}は${top.usedBy}（${top.count} 件）で使われているため、削除できません。`;
  return fail('in_use', [lead, ...hints].join(''), {
    details: { total: report.total, byUsedBy: report.byUsedBy },
  });
}

class Port implements DeletionGuardPort {
  readonly #db: Db;
  readonly #guards: Record<GuardTargetKind, DeletionGuard[]> = { Contract: [], Mix: [], Bin: [] };
  readonly #countMixLines: Statement;

  constructor(db: Db) {
    this.#db = db;
    // u3 自身の「配合表」の数え。使用を外したビンの行も数える（BR14.4）。
    this.#countMixLines = this.#db.prepare(
      'SELECT COUNT(*) AS n FROM mix_bin_lines WHERE bin_number = ?',
    );
  }

  register(targetKind: GuardTargetKind, guard: DeletionGuard): void {
    this.#guards[targetKind].push(guard);
  }

  #own(targetKind: GuardTargetKind, key: string): UsedByCount[] {
    if (targetKind !== 'Bin') return [];
    // key はビン番号の文字。整数の列との比べでは、SQLite が数に直して比べる（変換は、こちらでしない）。
    const row = this.#countMixLines.get(key) as { n: number };
    return [{ usedBy: USED_BY.mixTable, count: row.n }];
  }

  usage(targetKind: GuardTargetKind, key: string): Result<UsageReport> {
    const counts = [
      ...this.#own(targetKind, key),
      ...this.#guards[targetKind].flatMap((guard) => guard.countUsages(key)),
    ];
    return ok(mergeUsages(counts));
  }

  checkDelete(targetKind: GuardTargetKind, key: string): Result<null> {
    const report = this.usage(targetKind, key).value ?? { total: 0, byUsedBy: [] };
    return report.total > 0 ? inUseFailure(targetKind, report) : ok(null);
  }

  registrants(): Readonly<Record<GuardTargetKind, readonly string[]>> {
    return {
      Contract: this.#guards.Contract.map((g) => g.registrant),
      Mix: this.#guards.Mix.map((g) => g.registrant),
      Bin: this.#guards.Bin.map((g) => g.registrant),
    };
  }
}

/** 見張りの口を作る（公開の入口。アプリを組み立てる 1 か所で作り、u4・u6 に渡す）。 */
export function createDeletionGuardPortFor(db: Db): DeletionGuardPort {
  return new Port(db);
}
