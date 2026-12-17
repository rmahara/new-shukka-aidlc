import type { Bin } from '../master/index.ts';
import { slipLabel } from './display.ts';
import { CATEGORY_NAMES, COLUMN_COUNTS } from './labels.ts';
import { isKnownCategory } from './slipInputs.ts';

// 帳票に出さなかったビンの警告（BR62.3）。動荷重に値があるのに、列に入らなかったビンだけを、3 種に分けて、
// 種類の順（(1) 列に入りきらない・(2) 未使用・(3) マスタにない）に、ビン番号の小さい順で並べる。
// 区分が 1〜6 でない使用中のビンは、旧システムと同じく警告を出さず、値も入れない。

export interface WarningInput {
  readonly slip: {
    readonly shipDate: string;
    readonly shipNo: number;
    readonly branchNo: number;
    readonly slipNo: number;
  };
  /** 動荷重のビン番号（小さい順）。 */
  readonly batchBins: readonly number[];
  /** 列に入ったビン番号。 */
  readonly placed: ReadonlySet<number>;
  readonly bins: ReadonlyMap<number, Bin>;
}

function overflowMessage(bin: Bin): string {
  const name = CATEGORY_NAMES[bin.category] ?? '';
  const columns = COLUMN_COUNTS[bin.category] ?? 0;
  return `ビン ${bin.binNumber}（${name}）は${name}の列（${columns} 列）に入りきらないため、帳票に出していません。`;
}

function unusedMessage(bin: Bin): string {
  const name = isKnownCategory(bin.category) ? `（${CATEGORY_NAMES[bin.category] ?? ''}）` : ' ';
  return `ビン ${bin.binNumber}${name}は計量ビンマスタで未使用のため、帳票に出していません。`;
}

function missingMessage(binNumber: number): string {
  return `ビン ${binNumber} は計量ビンマスタにないため、帳票に出していません。`;
}

export function slipWarnings(input: WarningInput): string[] {
  const overflow: string[] = [];
  const unused: string[] = [];
  const missing: string[] = [];
  for (const binNumber of input.batchBins) {
    if (input.placed.has(binNumber)) continue;
    const bin = input.bins.get(binNumber);
    if (bin === undefined) missing.push(missingMessage(binNumber));
    else if (!bin.isInUse) unused.push(unusedMessage(bin));
    else if (isKnownCategory(bin.category)) overflow.push(overflowMessage(bin));
  }
  const prefix = `${slipLabel(input.slip)}: `;
  return [...overflow, ...unused, ...missing].map((message) => `${prefix}${message}`);
}
