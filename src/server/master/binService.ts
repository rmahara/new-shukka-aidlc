import type { Db } from '../db/database.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result, ResultWarning } from '../../shared/result.ts';
import type { BinStore } from './binStore.ts';
import { USED_BY, inUseFailure } from './deletionGuard.ts';
import type { DeletionGuardPort, UsageReport } from './deletionGuard.ts';
import type { Issue } from './fieldChecks.ts';
import { duplicate, invalidInput, notFound } from './results.ts';
import { writeTransaction } from './storeError.ts';
import { CATEGORY_BIN_LIMITS, CATEGORY_NAMES } from './types.ts';
import type { Bin } from './types.ts';
import { validateBinFields, validateBinNumber } from './validateMasterInput.ts';
import type { BinFieldsInput } from './validateMasterInput.ts';

export interface BinCreateInput extends BinFieldsInput {
  readonly binNumber?: number | undefined;
}

export const BIN_DECIMAL_REDUCED = 'bin_decimal_reduced';
const DECIMAL_WARNING_SOURCES: readonly string[] = [USED_BY.mixTable, USED_BY.dynamicLoad];

/** 区分ごとの上限を超えるか（BR14.3）。超えるなら conflict。 */
function categoryLimitFailure(store: BinStore, category: number, selfBinNumber: number) {
  const limit = CATEGORY_BIN_LIMITS[category] ?? 0;
  if (store.countInCategory(category, selfBinNumber) + 1 <= limit) return undefined;
  const name = CATEGORY_NAMES[category] ?? '';
  return fail(
    'conflict',
    `${name}のビンは ${limit} つまでです（帳票の${name}の列が ${limit} 列のため）。使わなくなったビンを削除するか、ほかの材料区分にしてから登録してください。`,
    { field: 'category', details: { category, limit } },
  );
}

function symbolFailure(store: BinStore, symbol: string, selfBinNumber: number) {
  const other = store.findBySymbol(symbol);
  if (other === undefined || other.binNumber === selfBinNumber) return undefined;
  return duplicate(
    'binSymbol',
    `ビン記号 ${other.binSymbol} はほかのビンで使われています。`,
    other.binSymbol,
  );
}

/** 小数桁を減らして、配合表単位量か動荷重で使われているときの警告（BR14.5）。 */
export function decimalReducedWarning(
  before: Bin,
  after: Pick<Bin, 'decimalPlaces'>,
  usage: UsageReport,
): ResultWarning | undefined {
  if (after.decimalPlaces >= before.decimalPlaces) return undefined;
  const byUsedBy = usage.byUsedBy.filter((item) => DECIMAL_WARNING_SOURCES.includes(item.usedBy));
  if (byUsedBy.length === 0) return undefined;
  const places = `${before.decimalPlaces} 桁から ${after.decimalPlaces} 桁`;
  return {
    kind: BIN_DECIMAL_REDUCED,
    field: 'decimalPlaces',
    message: `小数桁を ${places} に減らします。このビンは、${byUsedBy.map((i) => `${i.usedBy}（${i.count} 件）`).join('・')}で使われています。すでに保存した値は、そのまま残ります。`,
    details: { byUsedBy },
  };
}

/** 計量ビンの登録・修正・削除（BR14.x）。 */
export class BinService {
  readonly #db: Db;
  readonly #store: BinStore;
  readonly #guard: DeletionGuardPort;

  constructor(db: Db, store: BinStore, guard: DeletionGuardPort) {
    this.#db = db;
    this.#store = store;
    this.#guard = guard;
  }

  create(input: BinCreateInput): Result<Bin> {
    return writeTransaction(this.#db, () => {
      const number = validateBinNumber(input.binNumber);
      const fields = validateBinFields(input);
      if (!number.ok || !fields.ok) {
        const issues: Issue[] = [
          ...(number.ok ? [] : number.issues),
          ...(fields.ok ? [] : fields.issues),
        ];
        return invalidInput(issues);
      }
      const registered = this.#store.get(number.value);
      if (registered !== undefined) {
        return duplicate(
          'binNumber',
          `ビン番号 ${registered.binNumber} はすでに登録されています。そのビンを直すときは、一覧から選んでください。`,
          registered.binNumber,
        );
      }
      const bin: Bin = { binNumber: number.value, ...fields.value };
      const blocked =
        symbolFailure(this.#store, bin.binSymbol, bin.binNumber) ??
        categoryLimitFailure(this.#store, bin.category, bin.binNumber);
      if (blocked !== undefined) return blocked;
      this.#store.insert(bin);
      return ok(bin);
    });
  }

  update(binNumber: number, input: BinFieldsInput): Result<Bin> {
    return writeTransaction(this.#db, () => {
      const existing = this.#store.get(binNumber);
      if (existing === undefined) return notFound();
      const fields = validateBinFields(input);
      if (!fields.ok) return invalidInput(fields.issues);
      const bin: Bin = { binNumber: existing.binNumber, ...fields.value };
      const blocked =
        symbolFailure(this.#store, bin.binSymbol, bin.binNumber) ??
        categoryLimitFailure(this.#store, bin.category, bin.binNumber);
      if (blocked !== undefined) return blocked;
      const usage = this.#guard.usage('Bin', String(bin.binNumber)).value;
      this.#store.update(bin);
      const warning = usage === null ? undefined : decimalReducedWarning(existing, bin, usage);
      return ok(bin, warning === undefined ? [] : [warning]);
    });
  }

  /** 削除。「配合表」の件数が、使用を外したビンの行だけのときは、配合を保存し直す案内を足す（BR14.4）。 */
  delete(binNumber: number): Result<null> {
    return writeTransaction(this.#db, () => {
      const existing = this.#store.get(binNumber);
      if (existing === undefined) return notFound();
      const report = this.#guard.usage('Bin', String(existing.binNumber)).value;
      if (report !== null && report.total > 0) {
        const hints = ['使わなくなったビンは『使用する』を外して登録してください。'];
        const onlyMixTable = report.byUsedBy.every((item) => item.usedBy === USED_BY.mixTable);
        if (onlyMixTable && !existing.isInUse)
          hints.push('その配合を開いて、保存し直してください。');
        return inUseFailure('Bin', report, hints);
      }
      this.#store.delete(existing.binNumber);
      return ok(null);
    });
  }

  usage(binNumber: number): Result<UsageReport> {
    const existing = this.#store.get(binNumber);
    return existing === undefined
      ? notFound()
      : this.#guard.usage('Bin', String(existing.binNumber));
  }

  list(): Result<Bin[]> {
    return ok(this.#store.list());
  }
}
