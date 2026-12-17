import { ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { formatSlipKey, parseSlipKey } from '../slip/index.ts';
import type { BatchStore } from './batchStore.ts';
import type { LineStore } from './lineStore.ts';
import type { BatchLine, BatchWithLines, SlipKey } from './types.ts';

function compareKeys(a: SlipKey, b: SlipKey): number {
  if (a.shipDate !== b.shipDate) return a.shipDate < b.shipDate ? -1 : 1;
  return a.shipNo - b.shipNo || a.branchNo - b.branchNo || a.slipNo - b.slipNo;
}

/**
 * 形が正しい伝票のキーだけを、重複を除き、(出荷日, 出荷No, 枝番, 伝票No) の順にして返す。
 * 形が正しくないキー（範囲外・整数でない・実在しない日付）は、例外にせず、捨てる（BR55.1）。
 * 形の検査は、キーの文字を作って読み直す（u5 の `parseSlipKey`。number への変換を使わない）。
 */
function normalizeKeys(keys: readonly SlipKey[]): SlipKey[] {
  const unique = new Map<string, SlipKey>();
  for (const key of keys) {
    const parsed = parseSlipKey(formatSlipKey(key));
    if (parsed !== null) unique.set(formatSlipKey(parsed), parsed);
  }
  return [...unique.values()].sort(compareKeys);
}

/**
 * バッチの参照（C6・BR55.1）。読み出しだけで、何も変更しない。権限は確認しない（入口が確認する）。
 * u7 から呼ばれる。伝票のキーを 500 件ずつに分け、バッチ 1 回・明細 1 回で読む。
 */
export class BatchReference {
  readonly #batches: BatchStore;
  readonly #lines: LineStore;

  constructor(batches: BatchStore, lines: LineStore) {
    this.#batches = batches;
    this.#lines = lines;
  }

  /** 伝票のキーの順・バッチ数の順。明細はビン番号の順。値は保存した 10 進の文字のまま。 */
  listBatchesOfSlips(slipKeys: readonly SlipKey[]): Result<BatchWithLines[]> {
    const keys = normalizeKeys(slipKeys);
    if (keys.length === 0) return ok([]);
    const batches = this.#batches.listBySlips(keys);
    const linesOf = new Map<string, BatchLine[]>();
    for (const { key, line } of this.#lines.listBySlips(keys)) {
      const id = `${formatSlipKey(key)}/${key.batchNo}`;
      linesOf.set(id, [...(linesOf.get(id) ?? []), line]);
    }
    return ok(
      batches.map((batch) => ({
        batch,
        lines: linesOf.get(`${formatSlipKey(batch)}/${batch.batchNo}`) ?? [],
      })),
    );
  }
}
