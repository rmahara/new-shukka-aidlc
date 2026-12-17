import type { Db } from '../db/database.ts';
import { ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { ContractStore } from './contractStore.ts';
import type { DeletionGuardPort } from './deletionGuard.ts';
import type { Issue } from './fieldChecks.ts';
import { duplicate, invalidInput, notFound } from './results.ts';
import { writeTransaction } from './storeError.ts';
import type { Contract } from './types.ts';
import { validateCode, validateContractFields } from './validateMasterInput.ts';
import type { ContractFieldsInput } from './validateMasterInput.ts';

export interface ContractCreateInput extends ContractFieldsInput {
  readonly contractCode?: string | undefined;
}

/** 契約の登録・修正・削除（BR11.x）。権限は確認しない（操作の定義の auth が確認する）。 */
export class ContractService {
  readonly #db: Db;
  readonly #store: ContractStore;
  readonly #guard: DeletionGuardPort;

  constructor(db: Db, store: ContractStore, guard: DeletionGuardPort) {
    this.#db = db;
    this.#store = store;
    this.#guard = guard;
  }

  /** 登録。重複は、新規の操作では更新にせず、duplicate（BR10.2）。 */
  create(input: ContractCreateInput): Result<Contract> {
    return writeTransaction(this.#db, () => {
      const code = validateCode('契約コード', 'contractCode', input.contractCode);
      const fields = validateContractFields(input);
      const issues: Issue[] = [
        ...(code.ok ? [] : code.issues),
        ...(fields.ok ? [] : fields.issues),
      ];
      if (!code.ok || !fields.ok) return invalidInput(issues);
      const existing = this.#store.get(code.value);
      if (existing !== undefined) {
        return duplicate(
          'contractCode',
          `契約コード ${existing.contractCode} はすでに登録されています。その契約を直すときは、一覧から選んでください。`,
          existing.contractCode,
        );
      }
      const contract: Contract = { contractCode: code.value, ...fields.value };
      this.#store.insert(contract);
      return ok(contract);
    });
  }

  /** 修正。契約コードは、宛先の値だけを使う（BR10.4）。 */
  update(contractCode: string, input: ContractFieldsInput): Result<Contract> {
    return writeTransaction(this.#db, () => {
      const existing = this.#store.get(contractCode);
      if (existing === undefined) return notFound();
      const fields = validateContractFields(input);
      if (!fields.ok) return invalidInput(fields.issues);
      const contract: Contract = { contractCode: existing.contractCode, ...fields.value };
      this.#store.update(contract);
      return ok(contract);
    });
  }

  /** 削除。使用中の確認と削除は、同じ取引の中（BR10.5）。 */
  delete(contractCode: string): Result<null> {
    return writeTransaction(this.#db, () => {
      const existing = this.#store.get(contractCode);
      if (existing === undefined) return notFound();
      const check = this.#guard.checkDelete('Contract', existing.contractCode);
      if (!check.ok) return check;
      this.#store.delete(existing.contractCode);
      return ok(null);
    });
  }

  list(): Result<Contract[]> {
    return ok(this.#store.list());
  }
}
