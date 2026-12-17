import type { Db } from '../db/database.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { invalidInput, USED_BY } from '../master/index.ts';
import type { PlanReference } from '../plan/index.ts';
import { assignSlipNumbers } from './numbering.ts';
import { PLAN_MISSING_MESSAGE, slipWriteTransaction } from './slipTransaction.ts';
import { formatSlipKey, slipNotFoundMessage } from './slipKey.ts';
import type { SlipStore } from './slipStore.ts';
import type { SlipUsagePort } from './usagePort.ts';
import { validateCreateInput, validateUpdateInput } from './validateSlipInput.ts';
import type { SlipCreateFields } from './validateSlipInput.ts';
import type { Slip, SlipCreated, SlipCreateInput, SlipKey, SlipUpdateInput } from './types.ts';

/** テスト用の差し込み。本番は渡さない（reliability-design §1）。 */
export interface SlipHooks {
  /** 登録の取引の中、予定の確認のあと・採番の前。 */
  readonly afterChecks?: () => void;
  /** 登録の取引の中、採番のあと・挿入の前。 */
  readonly beforeInsert?: () => void;
}

function slipNotFound(key: SlipKey): Result<never> {
  return fail('not_found', slipNotFoundMessage(key));
}

/**
 * 伝票の登録・修正・削除（BR40〜BR43）。権限は確認しない（操作の定義の auth が確認する。BR40.1）。
 * 書き込みの型: 入力の検査（取引の外）→ 1 つの取引（確認 → 採番 → 保存）→ 結果。失敗の Result は return で返し、
 * 例外は取引を取り消して StoreError に包む。
 */
export class SlipService {
  readonly #db: Db;
  readonly #store: SlipStore;
  readonly #plans: PlanReference;
  readonly #port: SlipUsagePort;
  readonly #hooks: SlipHooks;

  constructor(
    db: Db,
    store: SlipStore,
    plans: PlanReference,
    port: SlipUsagePort,
    hooks: SlipHooks = {},
  ) {
    this.#db = db;
    this.#store = store;
    this.#plans = plans;
    this.#port = port;
    this.#hooks = hooks;
  }

  /** 登録。予定の確認・2 つの採番・保存は、1 つの取引の中（BR41.4）。 */
  create(input: SlipCreateInput): Result<SlipCreated> {
    const checked = validateCreateInput(input);
    if (!checked.ok) return invalidInput(checked.issues);
    const fields = checked.value;
    return slipWriteTransaction(this.#db, () => this.#createInTransaction(fields));
  }

  #createInTransaction(fields: SlipCreateFields): Result<SlipCreated> {
    const found = this.#plans.getPlan(fields.plan);
    if (!found.ok || found.value === null) return fail('conflict', PLAN_MISSING_MESSAGE);
    const { contractCode, mixNumber } = found.value.plan;
    this.#hooks.afterChecks?.();
    const numbers = assignSlipNumbers(this.#store, fields.plan);
    if (!numbers.ok || numbers.value === null) return numbers as Result<never>;
    this.#hooks.beforeInsert?.();
    const slip: Slip = {
      ...fields.plan,
      slipNo: numbers.value.slipNo,
      contractCode,
      mixNumber,
      dailySlipCount: numbers.value.dailySlipCount,
      vehicleNumber: fields.vehicleNumber,
      quantity: fields.quantity,
      departureTime: fields.departureTime,
    };
    this.#store.insert(slip);
    return ok({
      ...fields.plan,
      slipNo: slip.slipNo,
      dailySlipCount: slip.dailySlipCount,
    });
  }

  /** 修正。変えられるのは車番・製造量・発時刻だけ。バッチの有無は調べない（BR42.1）。 */
  update(key: SlipKey, input: SlipUpdateInput): Result<Slip> {
    const checked = validateUpdateInput(input);
    if (!checked.ok) return invalidInput(checked.issues);
    return slipWriteTransaction(this.#db, () => {
      const existing = this.#store.get(key);
      if (existing === undefined) return slipNotFound(key);
      this.#store.update(key, checked.value);
      return ok({ ...existing, ...checked.value });
    });
  }

  /** 削除。バッチの件数の確認と削除は、同じ取引の中（BR43.1）。残りの番号は振り直さない。 */
  delete(key: SlipKey): Result<null> {
    return slipWriteTransaction(this.#db, () => {
      if (this.#store.get(key) === undefined) return slipNotFound(key);
      const usages = this.#port.usage(formatSlipKey(key));
      if (usages.length > 0) {
        const batches = usages.find((u) => u.usedBy === USED_BY.dynamicLoad)?.count;
        const count = batches ?? usages.reduce((sum, u) => sum + u.count, 0);
        return fail(
          'in_use',
          `この出荷実績には動荷重（${count} バッチ）が登録されているため、削除できません。先に「動荷重（表面水含む）」の画面でバッチを削除してください。`,
          { details: { byUsedBy: usages } },
        );
      }
      this.#store.delete(key);
      return ok(null);
    });
  }
}
