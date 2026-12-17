import type { Db } from '../db/database.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { invalidInput, writeTransaction } from '../master/index.ts';
import type { MasterReference } from '../master/index.ts';
import { assignNumbers } from './numbering.ts';
import { formatNumbers, formatPlanKey, planNotFoundMessage } from './planKey.ts';
import type { PlanStore } from './planStore.ts';
import type { PlanUsagePort } from './usagePort.ts';
import { totalOf, USED_BY } from './usageCounts.ts';
import { validateCreateInput, validateUpdateInput } from './validatePlanInput.ts';
import type { PlanCreateFields } from './validatePlanInput.ts';
import type { Plan, PlanCreateInput, PlanKey, PlanUpdateInput } from './types.ts';

/** テスト用の差し込み。本番は渡さない（reliability-design §4）。 */
export interface PlanHooks {
  /** 登録の取引の中、確認のあと・採番の前。 */
  readonly afterChecks?: () => void;
  /** 登録の取引の中、採番のあと・挿入の前。 */
  readonly beforeInsert?: () => void;
}

function planNotFound(key: PlanKey): Result<never> {
  return fail('not_found', planNotFoundMessage(key));
}

function duplicateMessage(shipDate: string, existing: PlanKey | undefined): string {
  const numbers =
    existing === undefined ? '' : `（出荷No ${formatNumbers(existing.shipNo, existing.branchNo)}）`;
  return `出荷日 ${shipDate} に、同じ契約・配合の出荷予定${numbers}がすでにあります。その予定を直すときは、一覧から選んでください。`;
}

function duplicateFailure(shipDate: string, existing: PlanKey | undefined): Result<never> {
  return fail('duplicate', duplicateMessage(shipDate, existing), {
    field: '',
    details:
      existing === undefined
        ? {}
        : {
            existing: formatNumbers(existing.shipNo, existing.branchNo),
            shipNo: existing.shipNo,
            branchNo: existing.branchNo,
          },
  });
}

/**
 * 出荷予定の登録・修正・削除（BR30〜BR34）。権限は確認しない（操作の定義の auth が確認する。BR30.1）。
 * 書き込みの型: 入力の検査 → 1 つの取引（確認 → 採番 → 保存）→ 結果。失敗の Result は return で返し、
 * 例外は取引を取り消して StoreError に包む。
 */
export class PlanService {
  readonly #db: Db;
  readonly #store: PlanStore;
  readonly #master: MasterReference;
  readonly #port: PlanUsagePort;
  readonly #hooks: PlanHooks;

  constructor(
    db: Db,
    store: PlanStore,
    master: MasterReference,
    port: PlanUsagePort,
    hooks: PlanHooks = {},
  ) {
    this.#db = db;
    this.#store = store;
    this.#master = master;
    this.#port = port;
    this.#hooks = hooks;
  }

  /** 登録。重複の確認・採番・保存は、1 つの取引の中（BR31.3）。 */
  create(input: PlanCreateInput): Result<PlanKey> {
    const checked = validateCreateInput(input);
    if (!checked.ok) return invalidInput(checked.issues);
    const fields = checked.value;
    const result = writeTransaction(this.#db, () => this.#createInTransaction(fields));
    // 取引を使わない書き込みに制約が当たったとき（duplicate）は、取引の外で、既存の番号を引き直す。
    const first = result.errors[0];
    if (first?.kind === 'duplicate' && first.details['existing'] === undefined) {
      const existing = this.#store.findDuplicate(
        fields.shipDate,
        fields.contractCode,
        fields.mixNumber,
      );
      return duplicateFailure(fields.shipDate, existing);
    }
    return result;
  }

  #createInTransaction(fields: PlanCreateFields): Result<PlanKey> {
    const contract = this.#master.getContract(fields.contractCode);
    const mix = this.#master.getMix(fields.mixNumber);
    if (!contract.ok || !mix.ok || contract.value === null || mix.value === null) {
      return invalidInput([
        ...(contract.ok
          ? []
          : [
              {
                field: 'contractCode',
                message: `契約コード ${fields.contractCode} は登録されていません。`,
              },
            ]),
        ...(mix.ok
          ? []
          : [
              {
                field: 'mixNumber',
                message: `配合番号 ${fields.mixNumber} は登録されていません。`,
              },
            ]),
      ]);
    }
    const contractCode = contract.value.contractCode;
    const mixNumber = mix.value.mix.mixNumber;
    const existing = this.#store.findDuplicate(fields.shipDate, contractCode, mixNumber);
    if (existing !== undefined) return duplicateFailure(fields.shipDate, existing);
    this.#hooks.afterChecks?.();
    const numbers = assignNumbers(this.#store, fields.shipDate, contractCode);
    if (!numbers.ok || numbers.value === null) return numbers as Result<never>;
    this.#hooks.beforeInsert?.();
    const plan: Plan = {
      shipDate: fields.shipDate,
      shipNo: numbers.value.shipNo,
      branchNo: numbers.value.branchNo,
      contractCode,
      mixNumber,
      plannedQuantity: fields.plannedQuantity,
      startTime: fields.startTime,
      remarks: fields.remarks,
    };
    this.#store.insert(plan);
    return ok({ shipDate: plan.shipDate, shipNo: plan.shipNo, branchNo: plan.branchNo });
  }

  /** 修正。変えられるのは予定数量・開始時刻・備考だけ。伝票の有無は調べない（BR33.1・BR33.2）。 */
  update(key: PlanKey, input: PlanUpdateInput): Result<Plan> {
    return writeTransaction(this.#db, () => {
      const existing = this.#store.get(key);
      if (existing === undefined) return planNotFound(key);
      const checked = validateUpdateInput(input);
      if (!checked.ok) return invalidInput(checked.issues);
      this.#store.update(key, checked.value);
      return ok({ ...existing, ...checked.value });
    });
  }

  /** 削除。伝票の件数の確認と削除は、同じ取引の中（BR34.1）。指示値も一緒に消す。 */
  delete(key: PlanKey): Result<null> {
    return writeTransaction(this.#db, () => {
      if (this.#store.get(key) === undefined) return planNotFound(key);
      const usages = this.#port.usage(formatPlanKey(key));
      const total = totalOf(usages);
      if (total > 0) {
        const actual = usages.find((u) => u.usedBy === USED_BY.shippingRecord)?.count ?? total;
        return fail('in_use', `この予定には出荷実績（${actual} 件）があるため、削除できません。`, {
          details: { byUsedBy: usages },
        });
      }
      this.#store.deleteValues(key);
      this.#store.deletePlan(key);
      return ok(null);
    });
  }
}
