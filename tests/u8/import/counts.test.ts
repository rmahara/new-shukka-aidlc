import { describe, expect, it } from 'vitest';
import { compareCounts, sampleCountMismatches } from '../../../tools/import-legacy/counts.ts';
import { SAMPLE_COUNTS } from '../../../tools/import-legacy/legacySchema.ts';

describe('counts: 旧と新の件数の対応', () => {
  const read = {
    M_BIN: 2,
    M_KEIYAKU: 1,
    M_HAIGO: 1,
    M_HAIGO_TANNI: 3,
    M_SETTEI: 9,
    T_YOTEI: 1,
    T_YOTEI_SHIJI: 0,
    T_JISSEKI: 1,
    T_DOKAJU: 4,
  };
  const toWrite = { batches: 2 };
  const actual = {
    bins: 2,
    contracts: 1,
    mixes: 1,
    mix_bin_lines: 3,
    company_settings: 1,
    report_criteria: 1,
    plans: 1,
    instruction_values: 0,
    slips: 1,
    batches: 2,
    batch_lines: 4,
  };

  it('すべて合えば、不一致なし（設定は 2 + 7 = 9 項目）', () => {
    const result = compareCounts(read, toWrite, actual);
    expect(result.mismatched).toEqual([]);
    expect(result.summary.find((s) => s.legacy === 'M_SETTEI')?.written).toBe(9);
  });

  it('行を落とす不具合（動荷重の行が 1 つ少ない）は、不一致として見つかる', () => {
    const result = compareCounts(read, toWrite, { ...actual, batch_lines: 3 });
    expect(result.mismatched).toEqual(['T_DOKAJU']);
  });

  it('サンプルの件数と比べる: 一致なら空、違えば表の名前が出る', () => {
    expect(sampleCountMismatches({ ...SAMPLE_COUNTS })).toEqual([]);
    expect(sampleCountMismatches({ ...SAMPLE_COUNTS, T_DOKAJU: 535 })).toEqual(['T_DOKAJU']);
  });
});
