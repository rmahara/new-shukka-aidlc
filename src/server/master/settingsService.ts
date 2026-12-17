import type { Db } from '../db/database.ts';
import { ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { invalidInput } from './results.ts';
import type { SettingsStore } from './settingsStore.ts';
import { writeTransaction } from './storeError.ts';
import type { CompanySetting, ReportCriteria } from './types.ts';
import { validateCompany, validateCriteria } from './validateMasterInput.ts';
import type { CompanyInput, CriteriaInput } from './validateMasterInput.ts';

/** 保存済みの値がないときの、会社名・工場名（BR15.2）。 */
export const EMPTY_COMPANY: CompanySetting = { companyName: '', factoryName: '' };

/** 保存済みの値がないときの、合否判定基準・差の桁（BR15.4）。すべて 0。 */
export const DEFAULT_CRITERIA: ReportCriteria = {
  cementThreshold: '0',
  admixtureThreshold: '0',
  waterThreshold: '0',
  fineAggregateThreshold: '0',
  coarseAggregateThreshold: '0',
  chemicalThreshold: '0',
  differenceDigits: 0,
};

/** 会社名・工場名と、合否判定基準・差の桁（BR15.x）。 */
export class SettingsService {
  readonly #db: Db;
  readonly #store: SettingsStore;

  constructor(db: Db, store: SettingsStore) {
    this.#db = db;
    this.#store = store;
  }

  getCompany(): Result<CompanySetting> {
    return ok(this.#store.getCompany() ?? EMPTY_COMPANY);
  }

  saveCompany(input: CompanyInput): Result<CompanySetting> {
    return writeTransaction(this.#db, () => {
      const checked = validateCompany(input);
      if (!checked.ok) return invalidInput(checked.issues);
      this.#store.saveCompany(checked.value);
      return ok(checked.value);
    });
  }

  getCriteria(): Result<ReportCriteria> {
    return ok(this.#store.getCriteria() ?? DEFAULT_CRITERIA);
  }

  saveCriteria(input: CriteriaInput): Result<ReportCriteria> {
    return writeTransaction(this.#db, () => {
      const checked = validateCriteria(input);
      if (!checked.ok) return invalidInput(checked.issues);
      this.#store.saveCriteria(checked.value);
      return ok(checked.value);
    });
  }
}
