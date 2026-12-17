import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { BinStore } from './binStore.ts';
import type { ContractStore } from './contractStore.ts';
import type { MixStore } from './mixStore.ts';
import { NOT_FOUND_TARGET_MESSAGE } from './results.ts';
import { DEFAULT_CRITERIA, EMPTY_COMPANY } from './settingsService.ts';
import type { SettingsStore } from './settingsStore.ts';
import type { Bin, CompanySetting, Contract, MixWithLines, ReportCriteria } from './types.ts';

export interface MixesAndContracts {
  readonly mixes: readonly MixWithLines[];
  readonly contracts: readonly Contract[];
  /** 見つからなかった配合番号・契約コード（呼んだ値のまま）。 */
  readonly missing: {
    readonly mixNumbers: readonly string[];
    readonly contractCodes: readonly string[];
  };
}

/**
 * マスタ・設定の参照（C3・BR16.1）。読み出しだけで、変更はさせない。権限は確認しない
 * （ログインの確認は、呼び出す側の入口で行う）。結果は、すべて C0 の Result の形。
 */
export class MasterReference {
  readonly #contracts: ContractStore;
  readonly #mixes: MixStore;
  readonly #bins: BinStore;
  readonly #settings: SettingsStore;

  constructor(contracts: ContractStore, mixes: MixStore, bins: BinStore, settings: SettingsStore) {
    this.#contracts = contracts;
    this.#mixes = mixes;
    this.#bins = bins;
    this.#settings = settings;
  }

  getContract(contractCode: string): Result<Contract> {
    const found = this.#contracts.get(contractCode);
    return found === undefined ? fail('not_found', NOT_FOUND_TARGET_MESSAGE) : ok(found);
  }

  /** 配合と、保存されているすべてのビン別の値（使用を外したビンの行も含む）。 */
  getMix(mixNumber: string): Result<MixWithLines> {
    const mix = this.#mixes.getHeader(mixNumber);
    if (mix === undefined) return fail('not_found', NOT_FOUND_TARGET_MESSAGE);
    return ok({ mix, lines: this.#mixes.getLines(mix.mixNumber) });
  }

  listBins(onlyInUse = false): Result<Bin[]> {
    return ok(this.#bins.list(onlyInUse));
  }

  /** 指定したビンを、ビン番号順に返す。1 つでも見つからなければ not_found（details.missing に番号）。 */
  getBins(binNumbers: readonly number[]): Result<Bin[]> {
    const found = this.#bins.getMany(binNumbers);
    const foundNumbers = new Set(found.map((bin) => bin.binNumber));
    const missing = binNumbers.filter((n) => !foundNumbers.has(n));
    if (missing.length > 0) {
      return fail('not_found', NOT_FOUND_TARGET_MESSAGE, { details: { missing } });
    }
    return ok(found);
  }

  /** 保存済みがなければ、会社名・工場名とも空の文字（BR15.2）。 */
  getCompanySetting(): Result<CompanySetting> {
    return ok(this.#settings.getCompany() ?? EMPTY_COMPANY);
  }

  /** 保存済みがなければ、基準はすべて 0・差の桁 0（BR15.4）。 */
  getReportCriteria(): Result<ReportCriteria> {
    return ok(this.#settings.getCriteria() ?? DEFAULT_CRITERIA);
  }

  /** 配合と契約を、まとめて読む。問い合わせは 3 回（配合の見出し・ビン別の値・契約。NFR9.3）。 */
  getMixesAndContracts(
    mixNumbers: readonly string[],
    contractCodes: readonly string[],
  ): Result<MixesAndContracts> {
    const mixes = this.#mixes.listManyWithLines(mixNumbers);
    const contracts = this.#contracts.getMany(contractCodes);
    const haveMix = new Set(mixes.map((m) => m.mix.mixNumber.toLowerCase()));
    const haveContract = new Set(contracts.map((c) => c.contractCode.toLowerCase()));
    return ok({
      mixes,
      contracts,
      missing: {
        mixNumbers: mixNumbers.filter((n) => !haveMix.has(n.toLowerCase())),
        contractCodes: contractCodes.filter((c) => !haveContract.has(c.toLowerCase())),
      },
    });
  }
}
