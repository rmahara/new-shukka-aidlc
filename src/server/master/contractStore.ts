import type { Db } from '../db/database.ts';
import { InQuery, runStatement } from './sqlSupport.ts';
import type { Statement } from './sqlSupport.ts';
import type { Contract } from './types.ts';

interface ContractRow {
  contract_code: string;
  contractor_name: string;
  site_name: string;
  site_address: string;
  phone: string;
  remarks: string;
}

const COLUMNS =
  'contract_code, contractor_name, site_name, site_address, phone, remarks FROM contracts';

function toContract(row: ContractRow): Contract {
  return {
    contractCode: row.contract_code,
    contractorName: row.contractor_name,
    siteName: row.site_name,
    siteAddress: row.site_address,
    phone: row.phone,
    remarks: row.remarks,
  };
}

/** 契約の表（contracts）。固定の SQL とプレースホルダーだけ。文は作って使い回す。 */
export class ContractStore {
  readonly #list: Statement;
  readonly #get: Statement;
  readonly #insert: Statement;
  readonly #update: Statement;
  readonly #delete: Statement;
  readonly #byCodes: InQuery<ContractRow>;

  constructor(db: Db) {
    this.#list = db.prepare(
      'SELECT ' + COLUMNS + ' ORDER BY contract_code COLLATE NOCASE, contract_code',
    );
    this.#get = db.prepare('SELECT ' + COLUMNS + ' WHERE contract_code = ?');
    this.#insert = db.prepare(
      'INSERT INTO contracts (contract_code, contractor_name, site_name, site_address, phone, remarks) VALUES (?, ?, ?, ?, ?, ?)',
    );
    this.#update = db.prepare(
      'UPDATE contracts SET contractor_name = ?, site_name = ?, site_address = ?, phone = ?, remarks = ? WHERE contract_code = ?',
    );
    this.#delete = db.prepare('DELETE FROM contracts WHERE contract_code = ?');
    this.#byCodes = new InQuery<ContractRow>(
      db,
      'SELECT ' + COLUMNS + ' WHERE contract_code IN (',
      ') ORDER BY contract_code COLLATE NOCASE, contract_code',
    );
  }

  /** 契約コード順（BR10.6）。 */
  list(): Contract[] {
    return (this.#list.all() as ContractRow[]).map(toContract);
  }

  /** 大文字小文字を同一視して引き、保存済みの綴りで返す（BR10.4）。 */
  get(contractCode: string): Contract | undefined {
    const row = this.#get.get(contractCode) as ContractRow | undefined;
    return row === undefined ? undefined : toContract(row);
  }

  getMany(contractCodes: readonly string[]): Contract[] {
    return this.#byCodes.all(contractCodes).map(toContract);
  }

  insert(contract: Contract): void {
    runStatement(
      this.#insert,
      contract.contractCode,
      contract.contractorName,
      contract.siteName,
      contract.siteAddress,
      contract.phone,
      contract.remarks,
    );
  }

  /** 更新した行の数（0 なら、対象がない）。 */
  update(contract: Contract): number {
    return runStatement(
      this.#update,
      contract.contractorName,
      contract.siteName,
      contract.siteAddress,
      contract.phone,
      contract.remarks,
      contract.contractCode,
    );
  }

  delete(contractCode: string): number {
    return runStatement(this.#delete, contractCode);
  }
}
