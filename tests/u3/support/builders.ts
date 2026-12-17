import type { Db } from '../../../src/server/db/database.ts';
import type { MasterModule } from '../../../src/server/master/index.ts';

// テストの値は、架空のものだけ（NFR5.3）。実在の取引先名・単価は書かない。

export function contractInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    contractCode: 'C0001',
    contractorName: 'テスト施工',
    siteName: 'テスト現場',
    siteAddress: 'テスト市テスト町 1-1',
    phone: '000-0000-0000',
    remarks: 'テスト備考',
    ...overrides,
  };
}

export function binInput(
  binNumber: number,
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    binNumber,
    category: 4,
    materialName: `テスト材料${binNumber}`,
    binSymbol: `S${binNumber}`,
    decimalPlaces: 0,
    isInUse: true,
    ...overrides,
  };
}

/** 反映の例に使うビン一式: 1 セメント・2 水・3〜5 細骨材（小数桁 0）・6〜7 粗骨材（小数桁 0）。 */
export const STANDARD_BINS: readonly Record<string, unknown>[] = [
  binInput(1, { category: 1, binSymbol: 'C1' }),
  binInput(2, { category: 3, binSymbol: 'W1', decimalPlaces: 1 }),
  binInput(3, { category: 4, binSymbol: 'S1' }),
  binInput(4, { category: 4, binSymbol: 'S2' }),
  binInput(5, { category: 4, binSymbol: 'S3' }),
  binInput(6, { category: 5, binSymbol: 'G1' }),
  binInput(7, { category: 5, binSymbol: 'G2' }),
];

export function seedBins(master: MasterModule, bins = STANDARD_BINS): void {
  for (const bin of bins) {
    const result = master.bins.create(bin as never);
    if (!result.ok) throw new Error(`seed bin failed: ${JSON.stringify(result.errors)}`);
  }
}

export function mixInput(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    mixNumber: 'M001',
    mixName: 'テスト配合 A',
    designStrength: 21,
    slump: 15,
    maxAggregateSize: 20,
    cementType: 'N',
    volumeSurcharge: '1.015',
    fineAggregateRatio: '45.5',
    remarks: '',
    lines: [],
    ...overrides,
  };
}

/**
 * 反映済みの配合の本文: 細骨材 3 ビンの比率 40/35/25・先頭のビンの単位量 843。
 * 手計算: 843×40% = 337.2 → 337、843×35% = 295.05 → 295、最後は 843 − 337 − 295 = 211。
 */
export function reflectedFineLines(): Record<string, unknown>[] {
  return [
    { binNumber: 3, ratio: '40', unitQuantity: '843', tableUnitQuantity: '337' },
    { binNumber: 4, ratio: '35', unitQuantity: null, tableUnitQuantity: '295' },
    { binNumber: 5, ratio: '25', unitQuantity: null, tableUnitQuantity: '211' },
  ];
}

export function seedMix(master: MasterModule, overrides: Record<string, unknown> = {}): void {
  const result = master.mixes.create(
    mixInput({ lines: reflectedFineLines(), ...overrides }) as never,
  );
  if (!result.ok) throw new Error(`seed mix failed: ${JSON.stringify(result.errors)}`);
}

export function countRows(db: Db, table: string): number {
  return (db.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n: number }).n;
}
