// 旧システム（DbInit.cs）の 9 の表と列の名前。構造だけで、値は持たない。読む順は C9 の順（親が先）。

export interface LegacyTable {
  readonly name: string;
  readonly columns: readonly string[];
}

export const LEGACY_TABLES: readonly LegacyTable[] = [
  {
    name: 'M_BIN',
    columns: ['BIN_NO', 'ZAIRYO_KBN', 'ZAIRYO_MEI', 'KEIRYO_KETA', 'SHIYO_FLG', 'BIN_KIGO'],
  },
  {
    name: 'M_KEIYAKU',
    columns: ['KEIYAKU_CD', 'SEKOSHA_MEI', 'GENBA_MEI', 'GENBA_JUSHO', 'TEL', 'BIKO'],
  },
  {
    name: 'M_HAIGO',
    columns: [
      'HAIGO_NO',
      'YOBIKATA',
      'YOBI_KYODO',
      'SLUMP',
      'SAIDAI_SUNPO',
      'CEMENT_SHURUI',
      'YOSEKI_WARIMASHI',
      'BIKO',
      'SAIKOTSUZAI_RITSU',
    ],
  },
  {
    name: 'M_HAIGO_TANNI',
    columns: ['HAIGO_NO', 'BIN_NO', 'HAIGO_RYO', 'TANNI_RYO', 'KONGO_HIRITSU'],
  },
  { name: 'M_SETTEI', columns: ['SETTEI_KEY', 'SETTEI_CHI'] },
  {
    name: 'T_YOTEI',
    columns: [
      'SHUKKA_BI',
      'SHUKKA_NO',
      'EDABAN',
      'KEIYAKU_CD',
      'HAIGO_NO',
      'YOTEI_SURYO',
      'KAISHI_JIKOKU',
      'BIKO',
    ],
  },
  {
    name: 'T_YOTEI_SHIJI',
    columns: ['SHUKKA_BI', 'SHUKKA_NO', 'EDABAN', 'BIN_NO', 'SHIJI_RYO'],
  },
  {
    name: 'T_JISSEKI',
    columns: [
      'SHUKKA_BI',
      'SHUKKA_NO',
      'EDABAN',
      'RUIKEI_DAISU',
      'KEIYAKU_CD',
      'HAIGO_NO',
      'SHA_BAN',
      'SEIZO_RYO',
      'HATSU_JIKOKU',
      'TOJITSU_RUIKEI_DAISU',
    ],
  },
  {
    name: 'T_DOKAJU',
    columns: [
      'SHUKKA_BI',
      'SHUKKA_NO',
      'EDABAN',
      'RUIKEI_DAISU',
      'BATCH_NO',
      'BIN_NO',
      'RUIKEI_BATCH_NO',
      'KEIRYO_JIKOKU',
      'NERI_RYO',
      'SETTEI_CHI',
      'KEIRYO_CHI',
      'HYOMENSUI_RITSU',
    ],
  },
];

export const LEGACY_TABLE_NAMES: readonly string[] = LEGACY_TABLES.map((t) => t.name);

/** 旧サンプルの件数（`--expect-sample-counts` で確かめる。架空のデータの件数だけで、値ではない）。 */
export const SAMPLE_COUNTS: Readonly<Record<string, number>> = {
  M_SETTEI: 9,
  M_BIN: 13,
  M_KEIYAKU: 6,
  M_HAIGO: 5,
  M_HAIGO_TANNI: 39,
  T_YOTEI: 15,
  T_YOTEI_SHIJI: 2,
  T_JISSEKI: 36,
  T_DOKAJU: 536,
};

/** M_SETTEI の 9 のキー（Settei.cs の名前）。区分 1〜6 は、report_criteria の 6 つの列の順。 */
export const SETTING_KEY_COMPANY = 'KAISHA_MEI';
export const SETTING_KEY_FACTORY = 'KOJO_MEI';
export const SETTING_KEY_DIGITS = 'GOSA_INJI_KETA';
export const SETTING_KEY_CRITERION_PREFIX = 'HANTEI_KIJUN_';
/** 区分 1 セメント・2 混和材・3 水・4 細骨材・5 粗骨材・6 混和剤（u3 の区分と同じ順）。 */
export const CRITERIA_COLUMNS: readonly string[] = [
  'cement_threshold',
  'admixture_threshold',
  'water_threshold',
  'fine_aggregate_threshold',
  'coarse_aggregate_threshold',
  'chemical_threshold',
];
