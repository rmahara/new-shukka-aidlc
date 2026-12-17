import { describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { loadConstraints } from '../../../tools/import-legacy/constraints.ts';
import { LEGACY_TABLES } from '../../../tools/import-legacy/legacySchema.ts';
import { TARGET_TABLES } from '../../../tools/import-legacy/mapping.ts';
import { MAX_PROBLEMS, Validator, foldNocase } from '../../../tools/import-legacy/validate.ts';
import type { ValidationResult } from '../../../tools/import-legacy/validate.ts';
import { clone, sampleShape, smallExample } from '../support/legacyDb.ts';
import type { LegacyData, LegacyTableName } from '../support/legacyDb.ts';

function validate(data: LegacyData): ValidationResult {
  const memory = openDatabase(':memory:');
  ensureSchema(memory);
  const validator = new Validator(loadConstraints(memory, TARGET_TABLES));
  memory.close();
  for (const t of LEGACY_TABLES) {
    for (const raw of data[t.name as LegacyTableName]) validator.feed(t.name, raw);
  }
  return validator.finish();
}

function reasonsOf(data: LegacyData): string[] {
  return validate(data).problems.map((p) => p.table + ':' + p.reason);
}

describe('validate: 問題のない見本', () => {
  it('小さい例は、問題なし。書く行数と補正の個数が出る', () => {
    const result = validate(smallExample());
    expect(result.problems).toEqual([]);
    expect(result.toWrite['batches']).toBe(2);
    expect(result.toWrite['batch_lines']).toBe(10);
    expect(result.read['T_DOKAJU']).toBe(10);
  });

  it('サンプルの形は、問題なし', () => {
    expect(validate(sampleShape()).problems).toEqual([]);
  });
});

describe('validate: 行の検査（理由の種類ごと）', () => {
  it('shape: 日付の形違い', () => {
    const d = smallExample();
    d.T_YOTEI[0]!['SHUKKA_BI'] = '2026-13-45x';
    expect(reasonsOf(d)).toContain('plans:shape');
  });

  it('range: ビン番号が範囲外', () => {
    const d = smallExample();
    d.M_BIN[0]!['BIN_NO'] = 14;
    expect(reasonsOf(d)).toContain('bins:range');
  });

  it('null: 必須の欠け', () => {
    const d = smallExample();
    d.M_BIN[0]!['BIN_KIGO'] = null;
    expect(reasonsOf(d)).toContain('bins:null');
  });

  it('type: 数として保存された 10 進', () => {
    const d = smallExample();
    d.T_YOTEI[0]!['YOTEI_SURYO'] = 4.5;
    expect(reasonsOf(d)).toContain('plans:type');
  });
});

describe('validate: 重複（NOCASE は ASCII の A〜Z だけを畳む）', () => {
  it('duplicate: C0001 と c0001 は重複', () => {
    const d = smallExample();
    d.M_KEIYAKU.push({ ...d.M_KEIYAKU[0]!, KEIYAKU_CD: 'c0001' });
    expect(reasonsOf(d)).toEqual(['contracts:duplicate']);
  });

  it('全角の Ｃ0001 と ｃ0001 は、重複でない（表も別物として受け入れる）', () => {
    const d = smallExample();
    d.M_KEIYAKU.push({ ...d.M_KEIYAKU[0]!, KEIYAKU_CD: 'Ｃ0001' });
    d.M_KEIYAKU.push({ ...d.M_KEIYAKU[0]!, KEIYAKU_CD: 'ｃ0001' });
    expect(validate(d).problems).toEqual([]);
    expect(foldNocase('ＡbC')).toBe('Ａbc');
  });

  it('unique: bins.bin_symbol の大文字小文字違い', () => {
    const d = smallExample();
    d.M_BIN[1]!['BIN_KIGO'] = 'c1';
    expect(reasonsOf(d)).toEqual(['bins:unique']);
  });

  it('unique: plans の (出荷日, 契約, 配合) の重複', () => {
    const d = smallExample();
    d.T_YOTEI.push({ ...d.T_YOTEI[0]!, EDABAN: 2 });
    expect(reasonsOf(d)).toEqual(['plans:unique']);
  });

  it('unique: 当日伝票累計台数の重複', () => {
    const d = smallExample();
    d.T_YOTEI.push({ ...d.T_YOTEI[0]!, SHUKKA_NO: 2, KEIYAKU_CD: 'C0001', HAIGO_NO: 'M1' });
    d.M_HAIGO.push({ ...d.M_HAIGO[0]!, HAIGO_NO: 'M2' });
    d.T_YOTEI[1]!['HAIGO_NO'] = 'M2';
    d.T_JISSEKI.push({ ...d.T_JISSEKI[0]!, SHUKKA_NO: 2, HAIGO_NO: 'M2' });
    expect(reasonsOf(d)).toEqual(['slips:unique']);
  });

  it('unique: 当日累計バッチ数の重複', () => {
    const d = smallExample();
    for (const row of d.T_DOKAJU) if (row['BATCH_NO'] === 2) row['RUIKEI_BATCH_NO'] = 1;
    expect(reasonsOf(d)).toEqual(['batches:unique']);
  });
});

describe('validate: 孤児・写しの食い違い', () => {
  it('orphan: 予定の契約が存在しない', () => {
    const d = smallExample();
    d.T_YOTEI[0]!['KEIYAKU_CD'] = 'C9999';
    d.T_JISSEKI[0]!['KEIYAKU_CD'] = 'C9999';
    expect(reasonsOf(d)).toEqual(['plans:orphan']);
  });

  it('orphan: 伝票の予定が存在しない', () => {
    const d = smallExample();
    d.T_JISSEKI[0]!['SHUKKA_NO'] = 2;
    d.T_DOKAJU.forEach((r) => (r['SHUKKA_NO'] = 2));
    expect(reasonsOf(d)).toContain('slips:orphan');
  });

  it('orphan: 指示値のビン・動荷重のビンが存在しない', () => {
    const d = smallExample();
    d.T_YOTEI_SHIJI[0]!['BIN_NO'] = 9;
    d.T_DOKAJU[0]!['BIN_NO'] = 9;
    const reasons = reasonsOf(d);
    expect(reasons).toContain('instruction_values:orphan');
    expect(reasons).toContain('batch_lines:orphan');
  });

  it('orphan: 配合表の配合・ビンが存在しない', () => {
    const d = smallExample();
    d.M_HAIGO_TANNI[0]!['HAIGO_NO'] = 'M9';
    d.M_HAIGO_TANNI[1]!['BIN_NO'] = 9;
    expect(reasonsOf(d).filter((r) => r === 'mix_bin_lines:orphan')).toHaveLength(2);
  });

  it('orphan: 伝票の契約・配合が、予定と食い違う', () => {
    const d = smallExample();
    d.M_HAIGO.push({ ...d.M_HAIGO[0]!, HAIGO_NO: 'M2' });
    d.T_JISSEKI[0]!['HAIGO_NO'] = 'M2';
    expect(reasonsOf(d)).toEqual(['slips:orphan']);
  });
});

describe('validate: バッチ単位のずれ・設定・打ち切り', () => {
  it('mismatch: 同じバッチの行で、計量時刻が違う', () => {
    const d = smallExample();
    d.T_DOKAJU[1]!['KEIRYO_JIKOKU'] = '08:51';
    expect(reasonsOf(d)).toEqual(['batches:mismatch']);
  });

  it('mismatch: 設定のキーが欠けている・未知のキーがある', () => {
    const d = smallExample();
    d.M_SETTEI.pop();
    d.M_SETTEI.push({ SETTEI_KEY: 'OTHER', SETTEI_CHI: 'x', BIKO: null });
    expect(reasonsOf(d).every((r) => r === 'M_SETTEI:mismatch')).toBe(true);
    expect(reasonsOf(d).length).toBeGreaterThanOrEqual(2);
  });

  it('問題は 50 件までで、残りは件数になる（1 件目で止めない）', () => {
    const d = clone(smallExample());
    for (let i = 0; i < 70; i += 1) {
      d.M_KEIYAKU.push({
        ...d.M_KEIYAKU[0]!,
        KEIYAKU_CD: 'D' + String(i),
        SEKOSHA_MEI: null,
        GENBA_MEI: null,
      });
    }
    d.M_BIN = d.M_BIN.map((b) => ({ ...b, BIN_KIGO: null }));
    for (let i = 0; i < 70; i += 1) d.M_BIN.push({ ...d.M_BIN[0]!, BIN_NO: 100 + i });
    const result = validate(d);
    expect(result.problems).toHaveLength(MAX_PROBLEMS);
    expect(result.omitted).toBeGreaterThan(0);
  });

  it('問題に、値（目印の文字列）が含まれない', () => {
    const d = smallExample();
    d.M_BIN[0]!['ZAIRYO_MEI'] = null;
    d.T_JISSEKI[0]!['SHA_BAN'] = 'ZZ-MARKER-LONG-VALUE';
    d.M_KEIYAKU[0]!['SEKOSHA_MEI'] = 'ZZ-MARKER';
    d.M_KEIYAKU.push({ ...d.M_KEIYAKU[0]!, KEIYAKU_CD: 'c0001' });
    const result = validate(d);
    expect(result.problems.length).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toContain('ZZ-MARKER');
  });
});
