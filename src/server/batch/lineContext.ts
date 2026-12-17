import type { Bin, MasterReference } from '../master/index.ts';
import { valueOrThrow } from './readValue.ts';
import type { BatchLine, BinInfo } from './types.ts';
import type { LineContext } from './validateBatchLines.ts';

export function toBinInfo(bin: Bin): BinInfo {
  return {
    binNumber: bin.binNumber,
    binSymbol: bin.binSymbol,
    materialName: bin.materialName,
    category: bin.category,
    decimalPlaces: bin.decimalPlaces,
  };
}

/**
 * 検査に要る材料。計量ビンのマスタのすべてのビンを 1 回で読む（使用中と登録済みの区別は、ビンの `isInUse` と
 * 既存の明細で付ける）。読めなければ、想定外の失敗として投げる（空のマスタにして、検査の誤りにしない）。
 */
export function readLineContext(
  master: MasterReference,
  existing: readonly BatchLine[],
): LineContext {
  const bins = valueOrThrow(master.listBins(false), '計量ビンのマスタ');
  return {
    bins: new Map(bins.map((bin) => [bin.binNumber, { ...toBinInfo(bin), isInUse: bin.isInUse }])),
    registered: new Map(existing.map((line) => [line.binNumber, line])),
  };
}
