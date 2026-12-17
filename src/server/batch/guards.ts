import { USED_BY, USED_BY_PRIORITY } from '../master/index.ts';
import type { DeletionGuard, DeletionGuardPort, UsedByCount } from '../master/index.ts';
import { digitsToInt } from '../plan/index.ts';
import { parseSlipKey } from '../slip/index.ts';
import type { SlipUsageGuard, SlipUsagePort } from '../slip/index.ts';
import type { BatchStore } from './batchStore.ts';
import type { LineStore } from './lineStore.ts';

const MAX_BIN_NUMBER = 13;

function asCounts(count: number): readonly UsedByCount[] {
  return count > 0 ? [{ usedBy: USED_BY.dynamicLoad, count }] : [];
}

/**
 * u3 の口（`Bin`）に登録する見張り（BR53.2）。動荷重の明細があるビンを、u3 が削除させない。
 * 読むだけ・同期・同じ接続。読めないキー（数字でない・1〜13 の外）は、問い合わせをせず 0 件。
 * 件数は、バッチの数ではなく、明細の行数（1 回。ビン番号の索引）。
 */
export function createBinGuard(lines: LineStore): DeletionGuard {
  return {
    registrant: 'u6',
    usedByCategories: [
      { usedBy: USED_BY.dynamicLoad, priority: USED_BY_PRIORITY[USED_BY.dynamicLoad] ?? 0 },
    ],
    countUsages: (key) => {
      const binNumber = digitsToInt(key);
      if (binNumber === null || binNumber < 1 || binNumber > MAX_BIN_NUMBER) return [];
      return asCounts(lines.countByBin(binNumber));
    },
  };
}

/**
 * u5 の口に登録する見張り（BR53.3）。バッチがある伝票を、u5 が削除させない。
 * 件数は、バッチの数（1 回。主キーの先頭 4 列）。読めないキーは 0 件。
 */
export function createSlipUsageGuard(batches: BatchStore): SlipUsageGuard {
  return {
    registrant: 'u6',
    countUsages: (slipKey) => {
      const key = parseSlipKey(slipKey);
      return key === null ? [] : asCounts(batches.countBySlip(key));
    },
  };
}

export interface BatchGuards {
  readonly binGuard: DeletionGuard;
  readonly slipGuard: SlipUsageGuard;
}

/** 見張りを、u3 の口（`Bin` だけ）と u5 の口に登録する（起動のとき。`Contract`・`Mix` には登録しない）。 */
export function registerGuards(
  guardPort: DeletionGuardPort,
  slipPort: SlipUsagePort,
  guards: BatchGuards,
): void {
  guardPort.register('Bin', guards.binGuard);
  slipPort.register(guards.slipGuard);
}
