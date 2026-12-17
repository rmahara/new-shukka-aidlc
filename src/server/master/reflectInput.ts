import { reflectMixUnitQuantities } from '../../calc/index.ts';
import type { Problem, ReflectBin } from '../../calc/index.ts';
import { decimalEquals } from '../db/decimalCodec.ts';
import type { Bin, MixBinLine, MixLineInput } from './types.ts';

export type ReflectOutcome =
  | { readonly ok: true; readonly values: ReadonlyMap<number, string | null> }
  | { readonly ok: false; readonly problems: readonly Problem[] };

/**
 * u2 の反映（BR21）を、ビンのマスタ（使用中のビンだけ）と、送られた比率・単位量で呼ぶ（BR13.1）。
 * 区分・小数桁は、画面から受け取らず、ビンのマスタから読んだ値を使う。入力の文字は、検査と
 * 先頭の 0 の直しが済んだものを渡す（u2 は、先頭の不要な 0 を失敗にする）。
 * 結果は、ビン番号ごとの配合表単位量（丸めない全桁の 10 進の文字。空欄は null）。
 */
export function reflectWithMaster(
  inUseBins: readonly Bin[],
  lines: readonly MixLineInput[],
): ReflectOutcome {
  const byBin = new Map(lines.map((line) => [line.binNumber, line]));
  const bins: ReflectBin[] = inUseBins.map((bin) => ({
    binNumber: bin.binNumber,
    category: bin.category,
    decimalPlaces: bin.decimalPlaces,
    ratio: byBin.get(bin.binNumber)?.ratio ?? null,
    unitQuantity: byBin.get(bin.binNumber)?.unitQuantity ?? null,
  }));
  if (bins.length === 0) return { ok: true, values: new Map() };
  const outcome = reflectMixUnitQuantities({ bins });
  if (!outcome.ok) return { ok: false, problems: outcome.problems };
  return {
    ok: true,
    values: new Map(
      outcome.value.tableUnitQuantities.map((item) => [item.binNumber, item.tableUnitQuantity]),
    ),
  };
}

/**
 * 修正で、使用中のすべてのビンについて、送られた比率・単位量が保存済みの値と同じか（BR12.4 のただし書き）。
 * 10 進の数値として比べる。空欄どうしも同じ。
 */
export function isUnchangedFromSaved(
  inUseBins: readonly Bin[],
  lines: readonly MixLineInput[],
  saved: readonly MixBinLine[],
): boolean {
  const sentByBin = new Map(lines.map((line) => [line.binNumber, line]));
  const savedByBin = new Map(saved.map((line) => [line.binNumber, line]));
  return inUseBins.every((bin) => {
    const sent = sentByBin.get(bin.binNumber);
    const before = savedByBin.get(bin.binNumber);
    return (
      decimalEquals(sent?.ratio ?? null, before?.ratio ?? null) &&
      decimalEquals(sent?.unitQuantity ?? null, before?.unitQuantity ?? null)
    );
  });
}

/** 反映の結果と、送られた配合表単位量が、すべての使用中のビンで一致しているか（BR12.4）。 */
export function matchesReflection(
  inUseBins: readonly Bin[],
  lines: readonly MixLineInput[],
  reflected: ReadonlyMap<number, string | null>,
): boolean {
  const sentByBin = new Map(lines.map((line) => [line.binNumber, line]));
  return inUseBins.every((bin) =>
    decimalEquals(
      sentByBin.get(bin.binNumber)?.tableUnitQuantity ?? null,
      reflected.get(bin.binNumber) ?? null,
    ),
  );
}
