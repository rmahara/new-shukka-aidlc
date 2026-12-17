import type { Db } from '../db/database.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { BinStore } from './binStore.ts';
import { USED_BY } from './deletionGuard.ts';
import type { DeletionGuardPort, UsageReport } from './deletionGuard.ts';
import type { Issue } from './fieldChecks.ts';
import type { MixStore } from './mixStore.ts';
import { isUnchangedFromSaved, matchesReflection, reflectWithMaster } from './reflectInput.ts';
import { problemsToErrors } from './reflectService.ts';
import {
  REFLECT_REQUIRED_MESSAGE,
  duplicate,
  invalidFromErrors,
  invalidInput,
  notFound,
} from './results.ts';
import { writeTransaction } from './storeError.ts';
import type { Bin, Mix, MixBinLine, MixLineInput, MixWithLines } from './types.ts';
import { validateCode, validateMixHeader } from './validateMasterInput.ts';
import type { MixHeaderInput } from './validateMasterInput.ts';
import { linesField, TABLE_FIELD, validateMixLines } from './validateMixLines.ts';
import type { MixLineRaw } from './validateMixLines.ts';

export interface MixSaveInput extends MixHeaderInput {
  readonly mixNumber?: string | undefined;
  readonly lines?: readonly MixLineRaw[] | undefined;
}

type MixHeaderFields = Omit<Mix, 'mixNumber'>;

interface SaveContext {
  readonly mixNumber: string;
  readonly header: MixHeaderFields;
  readonly lines: readonly MixLineInput[];
  readonly inUseBins: readonly Bin[];
  /** 修正のときの、保存済みのビン別の値。登録は undefined。 */
  readonly saved: readonly MixBinLine[] | undefined;
}

const isBlankLine = (line: MixLineInput): boolean =>
  line.ratio === null && line.unitQuantity === null && line.tableUnitQuantity === null;

/** 使用中のビンの行だけを残し、すべて空欄の行は作らない（BR12.2）。 */
function keepableLines(lines: readonly MixLineInput[], inUseBins: readonly Bin[]): MixLineInput[] {
  const inUse = new Set(inUseBins.map((bin) => bin.binNumber));
  return lines.filter((line) => inUse.has(line.binNumber) && !isBlankLine(line));
}

function recordCount(report: UsageReport): number {
  return report.byUsedBy.find((item) => item.usedBy === USED_BY.shippingRecord)?.count ?? 0;
}

/** 配合の登録・修正・削除（BR12.x）。 */
export class MixService {
  readonly #db: Db;
  readonly #mixes: MixStore;
  readonly #bins: BinStore;
  readonly #guard: DeletionGuardPort;

  constructor(db: Db, mixes: MixStore, bins: BinStore, guard: DeletionGuardPort) {
    this.#db = db;
    this.#mixes = mixes;
    this.#bins = bins;
    this.#guard = guard;
  }

  list(): Result<MixWithLines[]> {
    return ok(this.#mixes.listWithLines());
  }

  /** 登録。重複は duplicate（BR10.2）。反映していなければ conflict（BR12.4）。 */
  create(input: MixSaveInput): Result<MixWithLines> {
    return writeTransaction(this.#db, () => {
      const inUseBins = this.#bins.list(true);
      const code = validateCode('配合番号', 'mixNumber', input.mixNumber);
      const header = validateMixHeader(input);
      const lines = validateMixLines(input.lines ?? [], {
        inUseBins,
        savedLines: [],
        withTable: true,
      });
      if (!code.ok || !header.ok || !lines.ok) {
        const issues: Issue[] = [
          ...(code.ok ? [] : code.issues),
          ...(header.ok ? [] : header.issues),
          ...(lines.ok ? [] : lines.issues),
        ];
        return invalidInput(issues);
      }
      const existing = this.#mixes.getHeader(code.value);
      if (existing !== undefined) {
        return duplicate(
          'mixNumber',
          `配合番号 ${existing.mixNumber} はすでに登録されています。その配合を直すときは、一覧から選んでください。`,
          existing.mixNumber,
        );
      }
      return this.#persist({
        mixNumber: code.value,
        header: header.value,
        lines: lines.value,
        inUseBins,
        saved: undefined,
      });
    });
  }

  /** 修正。配合番号は、宛先の値だけを使う（BR10.4）。 */
  update(mixNumber: string, input: MixSaveInput): Result<MixWithLines> {
    return writeTransaction(this.#db, () => {
      const existing = this.#mixes.getHeader(mixNumber);
      if (existing === undefined) return notFound();
      const saved = this.#mixes.getLines(existing.mixNumber);
      const inUseBins = this.#bins.list(true);
      const header = validateMixHeader(input);
      const lines = validateMixLines(input.lines ?? [], {
        inUseBins,
        savedLines: saved,
        withTable: true,
      });
      if (!header.ok || !lines.ok) {
        return invalidInput([
          ...(header.ok ? [] : header.issues),
          ...(lines.ok ? [] : lines.issues),
        ]);
      }
      return this.#persist({
        mixNumber: existing.mixNumber,
        header: header.value,
        lines: lines.value,
        inUseBins,
        saved,
      });
    });
  }

  /** 削除。使用中の確認と削除は、同じ取引の中。ビン別の値は、連鎖して一緒に消える（BR12.3）。 */
  delete(mixNumber: string): Result<null> {
    return writeTransaction(this.#db, () => {
      const existing = this.#mixes.getHeader(mixNumber);
      if (existing === undefined) return notFound();
      const check = this.#guard.checkDelete('Mix', existing.mixNumber);
      if (!check.ok) return check;
      this.#mixes.deleteHeader(existing.mixNumber);
      return ok(null);
    });
  }

  usage(mixNumber: string): Result<UsageReport> {
    const existing = this.#mixes.getHeader(mixNumber);
    return existing === undefined ? notFound() : this.#guard.usage('Mix', existing.mixNumber);
  }

  /** 反映の一致の検査（BR12.4）→ 出荷実績がある配合の確認（BR12.5）→ 保存（BR12.2）。取引の中で呼ぶ。 */
  #persist(context: SaveContext): Result<MixWithLines> {
    const decided = this.#decideLines(context);
    if ('failure' in decided) return decided.failure;
    const finalLines = keepableLines(decided.lines, context.inUseBins);
    const blocked = this.#blankedRecordedLine(context, finalLines);
    if (blocked !== undefined) return blocked;
    const mix: Mix = { mixNumber: context.mixNumber, ...context.header };
    if (context.saved === undefined) this.#mixes.insertHeader(mix);
    else this.#mixes.updateHeader(mix);
    this.#mixes.replaceLines(mix.mixNumber, finalLines);
    return ok({ mix, lines: finalLines.map((line) => ({ mixNumber: mix.mixNumber, ...line })) });
  }

  /** 保存するビン別の値を決める。保存済みと同じ入力なら、保存済みの値を残す（BR12.4 のただし書き）。 */
  #decideLines(
    context: SaveContext,
  ): { readonly lines: readonly MixLineInput[] } | { readonly failure: Result<never> } {
    const { inUseBins, lines, saved } = context;
    if (saved !== undefined && isUnchangedFromSaved(inUseBins, lines, saved)) {
      return {
        lines: saved.map(({ binNumber, ratio, unitQuantity, tableUnitQuantity }) => ({
          binNumber,
          ratio,
          unitQuantity,
          tableUnitQuantity,
        })),
      };
    }
    // ビンのマスタを、この取引の中で読み直した値（inUseBins）で、反映をやり直して比べる（NFR1.8）。
    const reflected = reflectWithMaster(inUseBins, lines);
    if (!reflected.ok) return { failure: invalidFromErrors(problemsToErrors(reflected.problems)) };
    if (!matchesReflection(inUseBins, lines, reflected.values)) {
      return { failure: fail('conflict', REFLECT_REQUIRED_MESSAGE, { field: TABLE_FIELD }) };
    }
    const sent = new Map(lines.map((line) => [line.binNumber, line]));
    return {
      lines: inUseBins.map((bin) => ({
        binNumber: bin.binNumber,
        ratio: sent.get(bin.binNumber)?.ratio ?? null,
        unitQuantity: sent.get(bin.binNumber)?.unitQuantity ?? null,
        tableUnitQuantity: reflected.values.get(bin.binNumber) ?? null,
      })),
    };
  }

  /** 出荷実績がある配合で、登録済みの配合表単位量を空欄にして保存しようとしていないか（BR12.5）。 */
  #blankedRecordedLine(
    context: SaveContext,
    finalLines: readonly MixLineInput[],
  ): Result<never> | undefined {
    if (context.saved === undefined) return undefined;
    const report = this.#guard.usage('Mix', context.mixNumber).value;
    const records = report === null ? 0 : recordCount(report);
    if (report === null || records === 0) return undefined;
    const finalByBin = new Map(finalLines.map((line) => [line.binNumber, line]));
    const inUse = new Set(context.inUseBins.map((bin) => bin.binNumber));
    const blanked = context.saved.find(
      (line) =>
        inUse.has(line.binNumber) &&
        line.tableUnitQuantity !== null &&
        (finalByBin.get(line.binNumber)?.tableUnitQuantity ?? null) === null,
    );
    if (blanked === undefined) return undefined;
    return fail(
      'in_use',
      `登録済みの配合表単位量を空欄にすると、その単位量は削除されます。この配合は出荷実績（${records} 件）で使われているため、配合表単位量を削除できません。`,
      {
        field: linesField(blanked.binNumber, TABLE_FIELD),
        details: { total: report.total, byUsedBy: report.byUsedBy },
      },
    );
  }
}
