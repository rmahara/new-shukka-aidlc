import { describe, expect, it } from 'vitest';
import {
  mapBatchLine,
  mapBin,
  mapContract,
  mapMixBinLine,
  mapPlan,
  mapSlip,
} from '../../../tools/import-legacy/mapping.ts';
import type { MapOutcome } from '../../../tools/import-legacy/mapping.ts';
import { SettingsAccumulator } from '../../../tools/import-legacy/settings.ts';
import { smallExample } from '../support/legacyDb.ts';

const data = smallExample();
const planRow = data.T_YOTEI[0]!;
const slipRow = data.T_JISSEKI[0]!;
const lineRow = data.M_HAIGO_TANNI[0]!;

function reasons(outcome: MapOutcome): string[] {
  return outcome.ok ? [] : outcome.problems.map((p) => (p.column ?? '') + ':' + p.reason);
}

function ratioOf(value: string | null): string | null {
  const outcome = mapMixBinLine({ ...lineRow, KONGO_HIRITSU: value });
  if (!outcome.ok) throw new Error('mapping failed');
  return (outcome.parts[0]?.row['ratio'] ?? null) as string | null;
}

describe('mapping: 比率 0 → NULL（NFR1.15）', () => {
  it.each(['0', '0.0', '0.00', '', null])('比率 %j は NULL になる', (value) => {
    expect(ratioOf(value)).toBeNull();
  });

  it.each(['0.5', '3.30', '45.0'])('比率 %s は、文字のまま入る', (value) => {
    expect(ratioOf(value)).toBe(value);
  });
});

describe('mapping: 10 進の桁の補正（NFR1.16）', () => {
  it('12.5 → 12.50 に補正し、補正の個数を列の名前で数える', () => {
    const outcome = mapPlan({ ...planRow, YOTEI_SURYO: '12.5' });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.parts[0]?.row['planned_quantity']).toBe('12.50');
      expect(outcome.padded).toContain('plans.planned_quantity');
      expect(outcome.padded.filter((l) => !l.endsWith(':null-to-empty'))).toEqual([
        'plans.planned_quantity',
      ]);
    }
  });

  it('桁が足りないだけが補正で、丸めが要る値（桁が多い）は、失敗にする', () => {
    expect(reasons(mapPlan({ ...planRow, YOTEI_SURYO: '12.505' }))).toEqual([
      'planned_quantity:shape',
    ]);
  });

  it('すでに 2 桁の値は、補正せず、そのまま入る', () => {
    const outcome = mapSlip({ ...slipRow, SEIZO_RYO: '4.00' });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.padded).toEqual([]);
  });

  it('数として返った 10 進は、type で止まる（数に直さない）', () => {
    expect(reasons(mapMixBinLine({ ...lineRow, HAIGO_RYO: 3.3 }))).toEqual(['unit_quantity:type']);
  });

  it('不正な小数（文字・符号・全角）は shape で止まる', () => {
    for (const bad of ['abc', '-1.5', '１２.５', '1,000.5', '1e3']) {
      expect(reasons(mapMixBinLine({ ...lineRow, TANNI_RYO: bad }))).toEqual([
        'table_unit_quantity:shape',
      ]);
    }
  });

  it('バッチ単位の値の補正（練量）は、バッチの部品に付く', () => {
    const line = data.T_DOKAJU[0]!;
    const outcome = mapBatchLine({ ...line, NERI_RYO: '2.5' });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.parts.map((p) => p.table)).toEqual(['batches', 'batch_lines']);
      expect(outcome.padded).toEqual(['batches.batch_volume']);
    }
  });
});

describe('mapping: NULL・範囲・形', () => {
  it('NULL → 空文字は、DEFAULT の列だけ。個数を数える', () => {
    const outcome = mapContract({
      KEIYAKU_CD: 'C0001',
      SEKOSHA_MEI: null,
      GENBA_MEI: 'テスト現場',
      GENBA_JUSHO: null,
      TEL: null,
      BIKO: null,
    });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.parts[0]?.row['contractor_name']).toBe('');
      expect(outcome.padded).toHaveLength(4);
    }
  });

  it('必須の欠けは null、型の違いは type、範囲外は range', () => {
    const bin = data.M_BIN[0]!;
    expect(reasons(mapBin({ ...bin, ZAIRYO_MEI: null }))).toEqual(['material_name:null']);
    expect(reasons(mapBin({ ...bin, BIN_NO: 'x' }))).toEqual(['bin_number:type']);
    expect(reasons(mapBin({ ...bin, BIN_NO: 14 }))).toEqual(['bin_number:range']);
    expect(reasons(mapBin({ ...bin, KEIRYO_KETA: 5 }))).toEqual(['decimal_places:range']);
  });

  it('日付・時刻の形違いは shape（29:00 も止まる）', () => {
    expect(reasons(mapPlan({ ...planRow, SHUKKA_BI: '2026/12/01' }))).toEqual(['ship_date:shape']);
    expect(reasons(mapPlan({ ...planRow, KAISHI_JIKOKU: '29:00' }))).toEqual(['start_time:shape']);
  });

  it('問題は、値を持たない（目印の文字列が出ない）', () => {
    const outcome = mapSlip({
      ...slipRow,
      SHA_BAN: 'ZZ-MARKER-1234567890',
      SEIZO_RYO: 'ZZ-MARKER',
    });
    expect(JSON.stringify(outcome)).not.toContain('ZZ-MARKER');
    expect(reasons(outcome).sort()).toEqual(['quantity:shape', 'vehicle_number:range']);
  });
});

describe('mapping: 設定（M_SETTEI の 9 のキー）', () => {
  function build(rows: readonly Record<string, string | null>[]) {
    const acc = new SettingsAccumulator();
    for (const r of rows) acc.add(r);
    return acc.build();
  }

  it('9 のキーがそろうと、会社・基準・差の桁の 2 行になる（区分 1〜6 の順）', () => {
    const built = build(data.M_SETTEI as Record<string, string | null>[]);
    expect(built.problems).toEqual([]);
    const criteria = built.parts.find((p) => p.table === 'report_criteria')?.row;
    expect(criteria).toMatchObject({
      cement_threshold: '1',
      admixture_threshold: '2',
      water_threshold: '1',
      fine_aggregate_threshold: '3',
      coarse_aggregate_threshold: '3',
      chemical_threshold: '1',
      difference_digits: 1,
    });
  });

  it('キーが欠けたとき・未知のキーがあるときは、mismatch で止まる', () => {
    const rows = (data.M_SETTEI as Record<string, string | null>[]).slice(1);
    expect(build(rows).problems.map((p) => p.reason)).toEqual(['mismatch']);
    const extra = [...rows, { SETTEI_KEY: 'UNKNOWN_KEY', SETTEI_CHI: 'x' }];
    expect(build(extra).problems.every((p) => p.reason === 'mismatch')).toBe(true);
  });
});
