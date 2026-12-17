import type { Db } from '../db/database.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { invalidInput } from '../master/index.ts';
import type { Issue, MasterReference } from '../master/index.ts';
import { formatNumbers } from '../plan/index.ts';
import type { SlipReference } from '../slip/index.ts';
import { batchNotFoundMessage, slipMissingMessage } from './batchKey.ts';
import type { BatchStore } from './batchStore.ts';
import { batchWriteTransaction } from './batchTransaction.ts';
import { readLineContext } from './lineContext.ts';
import type { LineStore } from './lineStore.ts';
import { validateCreateFields, validateUpdateFields } from './validateBatchInput.ts';
import type { BatchCreateFields, BatchFields } from './validateBatchInput.ts';
import { validateBatchLines } from './validateBatchLines.ts';
import type {
  Batch,
  BatchCreateInput,
  BatchKey,
  BatchLine,
  BatchLineInput,
  BatchUpdateInput,
} from './types.ts';
import { MAX_BATCH_NO, MAX_DAILY_BATCH_COUNT } from './types.ts';

/** テスト用の差し込み。本番は渡さない（reliability-design §1）。 */
export interface BatchHooks {
  /** 登録・修正の取引の中、検査・重複の検査のあと・保存の前。 */
  readonly afterChecks?: () => void;
  /** バッチの挿入・`UPDATE` のあと・明細の保存の前。 */
  readonly afterBatchWrite?: () => void;
  /** 明細の 1 行の挿入の前。`index` は 0 から。 */
  readonly beforeLineWrite?: (index: number) => void;
}

function sameKey(a: BatchKey, b: BatchKey): boolean {
  return (
    a.shipDate === b.shipDate &&
    a.shipNo === b.shipNo &&
    a.branchNo === b.branchNo &&
    a.slipNo === b.slipNo &&
    a.batchNo === b.batchNo
  );
}

function slipText(key: BatchKey | BatchCreateFields['slip']): string {
  return `出荷No ${formatNumbers(key.shipNo, key.branchNo)} の伝票No ${key.slipNo}`;
}

/**
 * バッチの登録・修正・削除（BR50〜BR53）。権限は確認しない（操作の定義の auth が確認する。BR50.1）。
 * 書き込みの型: バッチ単位の検査（取引の外）→ 1 つの取引（確認 → 明細の検査 → 重複 → 保存）→ 結果。
 * 失敗の Result は return で返し、例外は取引を取り消して StoreError に包む。
 */
export class BatchService {
  readonly #db: Db;
  readonly #batches: BatchStore;
  readonly #lines: LineStore;
  readonly #slips: SlipReference;
  readonly #master: MasterReference;
  readonly #hooks: BatchHooks;

  constructor(
    db: Db,
    batches: BatchStore,
    lines: LineStore,
    slips: SlipReference,
    master: MasterReference,
    hooks: BatchHooks = {},
  ) {
    this.#db = db;
    this.#batches = batches;
    this.#lines = lines;
    this.#slips = slips;
    this.#master = master;
    this.#hooks = hooks;
  }

  /** 登録。伝票の確認・重複の検査・保存は、1 つの取引の中（BR51.4）。 */
  create(input: BatchCreateInput): Result<BatchKey> {
    const fields = validateCreateFields(input);
    if (!fields.ok) return this.#invalidWithLines(fields.issues, input.lines, []);
    return batchWriteTransaction(this.#db, () => this.#createIn(fields.value, input.lines));
  }

  /** バッチ単位の誤りがあるとき、明細の誤りも同じ集めに入れて返す（BR50.2。保存はしない）。 */
  #invalidWithLines(
    issues: readonly Issue[],
    rows: readonly BatchLineInput[] | undefined,
    existing: readonly BatchLine[],
  ): Result<never> {
    const lines = validateBatchLines(rows, readLineContext(this.#master, existing));
    return invalidInput([...issues, ...lines.issues]);
  }

  #createIn(
    fields: BatchCreateFields,
    rows: readonly BatchLineInput[] | undefined,
  ): Result<BatchKey> {
    const key: BatchKey = { ...fields.slip, batchNo: fields.batchNo };
    const slip = this.#slips.getSlip(fields.slip);
    if (!slip.ok) return fail('conflict', slipMissingMessage(fields.slip));
    const checked = validateBatchLines(rows, readLineContext(this.#master, []));
    if (checked.issues.length > 0) return invalidInput(checked.issues);
    if (this.#batches.get(key) !== undefined) return this.#batchNoDuplicate(key);
    const daily = this.#dailyDuplicate(key, fields.dailyBatchCount);
    if (daily !== null) return daily;
    this.#hooks.afterChecks?.();
    this.#batches.insert({ ...key, ...pick(fields) });
    this.#hooks.afterBatchWrite?.();
    this.#writeLines(key, checked.lines);
    return ok(key);
  }

  /** 修正。変えられるのは当日累計バッチ数・計量時刻・練量と、明細（BR52.5）。 */
  update(key: BatchKey, input: BatchUpdateInput): Result<Batch> {
    const fields = validateUpdateFields(input);
    if (!fields.ok) {
      return this.#invalidWithLines(fields.issues, input.lines, this.#lines.listByBatch(key));
    }
    return batchWriteTransaction(this.#db, () => this.#updateIn(key, fields.value, input.lines));
  }

  #updateIn(
    key: BatchKey,
    fields: BatchFields,
    rows: readonly BatchLineInput[] | undefined,
  ): Result<Batch> {
    const existing = this.#batches.get(key);
    if (existing === undefined) return fail('not_found', batchNotFoundMessage(key));
    const context = readLineContext(this.#master, this.#lines.listByBatch(key));
    const checked = validateBatchLines(rows, context);
    if (checked.issues.length > 0) return invalidInput(checked.issues);
    if (fields.dailyBatchCount !== existing.dailyBatchCount) {
      const daily = this.#dailyDuplicate(key, fields.dailyBatchCount);
      if (daily !== null) return daily;
    }
    this.#hooks.afterChecks?.();
    this.#batches.update(key, fields);
    this.#hooks.afterBatchWrite?.();
    this.#lines.deleteByBatch(key);
    this.#writeLines(key, checked.lines);
    return ok({ ...existing, ...fields });
  }

  /** 削除。制限はない（BR53.1）。明細は一緒に消える。残りの番号は振り直さない。 */
  delete(key: BatchKey): Result<null> {
    return batchWriteTransaction(this.#db, () => {
      if (this.#batches.get(key) === undefined) {
        return fail('not_found', batchNotFoundMessage(key));
      }
      this.#batches.delete(key);
      return ok(null);
    });
  }

  #writeLines(key: BatchKey, lines: readonly BatchLine[]): void {
    lines.forEach((line, index) => {
      this.#hooks.beforeLineWrite?.(index);
      this.#lines.insert(key, line);
    });
  }

  /** 重複の文の「次の番号」は、重複で失敗する経路でだけ求める（performance-design §5）。 */
  #batchNoDuplicate(key: BatchKey): Result<never> {
    const next = (this.#batches.maxBatchNo(key) ?? 0) + 1;
    const hint =
      next > MAX_BATCH_NO
        ? '使っていない番号を入力してください。'
        : `ほかの番号（次の番号は ${next}）を入力してください。`;
    return fail(
      'duplicate',
      `バッチ数 ${key.batchNo} は、${slipText(key)} ですでに使っています。バッチ数は伝票の中の番号です。${hint}`,
      { field: 'batchNo' },
    );
  }

  /** その出荷日で、別のバッチが当日累計バッチ数を使っていれば duplicate（自分は数えない。BR51.2）。 */
  #dailyDuplicate(key: BatchKey, dailyBatchCount: number): Result<never> | null {
    const used = this.#batches.findByDailyCount(key.shipDate, dailyBatchCount);
    if (used === undefined || sameKey(used, key)) return null;
    const next = (this.#batches.maxDailyCount(key.shipDate) ?? 0) + 1;
    const hint =
      next > MAX_DAILY_BATCH_COUNT
        ? '使っていない番号を入力してください。'
        : `ほかの番号（次の番号は ${next}）を入力してください。`;
    return fail(
      'duplicate',
      `当日累計バッチ数 ${dailyBatchCount} は、この出荷日に ${slipText(used)} で使っています。当日累計バッチ数は 1 日の通し番号です。${hint}`,
      { field: 'dailyBatchCount' },
    );
  }
}

function pick(fields: BatchFields): BatchFields {
  return {
    dailyBatchCount: fields.dailyBatchCount,
    weighTime: fields.weighTime,
    batchVolume: fields.batchVolume,
  };
}
