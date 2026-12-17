import type { Db } from '../db/database.ts';
import { runStatement } from './sqlSupport.ts';
import type { Statement } from './sqlSupport.ts';
import type { CompanySetting, ReportCriteria } from './types.ts';

interface CompanyRow {
  company_name: string;
  factory_name: string;
}

interface CriteriaRow {
  cement_threshold: string;
  admixture_threshold: string;
  water_threshold: string;
  fine_aggregate_threshold: string;
  coarse_aggregate_threshold: string;
  chemical_threshold: string;
  difference_digits: number;
}

const COMPANY_KEY = 'company';
const CRITERIA_KEY = 'report-criteria';

/** 会社名・工場名と、合否判定基準・差の桁の表（どちらも 1 行だけ。T22）。 */
export class SettingsStore {
  readonly #getCompany: Statement;
  readonly #saveCompany: Statement;
  readonly #getCriteria: Statement;
  readonly #saveCriteria: Statement;

  constructor(db: Db) {
    this.#getCompany = db.prepare(
      'SELECT company_name, factory_name FROM company_settings WHERE setting_key = ?',
    );
    this.#saveCompany = db.prepare(
      'INSERT INTO company_settings (setting_key, company_name, factory_name) VALUES (?, ?, ?) ' +
        'ON CONFLICT (setting_key) DO UPDATE SET company_name = excluded.company_name, factory_name = excluded.factory_name',
    );
    this.#getCriteria = db.prepare(
      'SELECT cement_threshold, admixture_threshold, water_threshold, fine_aggregate_threshold, coarse_aggregate_threshold, chemical_threshold, difference_digits FROM report_criteria WHERE setting_key = ?',
    );
    this.#saveCriteria = db.prepare(
      'INSERT INTO report_criteria (setting_key, cement_threshold, admixture_threshold, water_threshold, fine_aggregate_threshold, coarse_aggregate_threshold, chemical_threshold, difference_digits) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
        'ON CONFLICT (setting_key) DO UPDATE SET cement_threshold = excluded.cement_threshold, admixture_threshold = excluded.admixture_threshold, water_threshold = excluded.water_threshold, fine_aggregate_threshold = excluded.fine_aggregate_threshold, coarse_aggregate_threshold = excluded.coarse_aggregate_threshold, chemical_threshold = excluded.chemical_threshold, difference_digits = excluded.difference_digits',
    );
  }

  /** 保存済みがなければ undefined（読む側が、空の値にする。BR15.2）。 */
  getCompany(): CompanySetting | undefined {
    const row = this.#getCompany.get(COMPANY_KEY) as CompanyRow | undefined;
    return row === undefined
      ? undefined
      : { companyName: row.company_name, factoryName: row.factory_name };
  }

  saveCompany(setting: CompanySetting): void {
    runStatement(this.#saveCompany, COMPANY_KEY, setting.companyName, setting.factoryName);
  }

  /** 保存済みがなければ undefined（読む側が、すべて 0 にする。BR15.4）。 */
  getCriteria(): ReportCriteria | undefined {
    const row = this.#getCriteria.get(CRITERIA_KEY) as CriteriaRow | undefined;
    if (row === undefined) return undefined;
    return {
      cementThreshold: row.cement_threshold,
      admixtureThreshold: row.admixture_threshold,
      waterThreshold: row.water_threshold,
      fineAggregateThreshold: row.fine_aggregate_threshold,
      coarseAggregateThreshold: row.coarse_aggregate_threshold,
      chemicalThreshold: row.chemical_threshold,
      differenceDigits: row.difference_digits,
    };
  }

  saveCriteria(criteria: ReportCriteria): void {
    runStatement(
      this.#saveCriteria,
      CRITERIA_KEY,
      criteria.cementThreshold,
      criteria.admixtureThreshold,
      criteria.waterThreshold,
      criteria.fineAggregateThreshold,
      criteria.coarseAggregateThreshold,
      criteria.chemicalThreshold,
      criteria.differenceDigits,
    );
  }
}
