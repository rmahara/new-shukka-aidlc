import Database from 'better-sqlite3';

// 旧システムの SQLite の見本を、テストの中で作る。表名・列名・型だけを、旧システムの構造（DbInit.cs）に合わせる。
// 値は、すべて作った架空のもの（C0001・テスト施工・テスト現場・M1・テスト車1・手で決めた数）。
// 旧システムのサンプルのデータ・旧 DB のファイルは、開かない・写さない。10 進の列は、旧 DB と同じく TEXT で入れる。

export type Cell = string | number | null;
export type Row = Record<string, Cell>;

export interface LegacyData {
  M_BIN: Row[];
  M_KEIYAKU: Row[];
  M_HAIGO: Row[];
  M_HAIGO_TANNI: Row[];
  M_SETTEI: Row[];
  T_YOTEI: Row[];
  T_YOTEI_SHIJI: Row[];
  T_JISSEKI: Row[];
  T_DOKAJU: Row[];
}

export type LegacyTableName = keyof LegacyData;

const DDL: Readonly<Record<LegacyTableName, string>> = {
  M_KEIYAKU:
    'CREATE TABLE M_KEIYAKU (KEIYAKU_CD TEXT NOT NULL PRIMARY KEY, SEKOSHA_MEI TEXT, GENBA_MEI TEXT, GENBA_JUSHO TEXT, TEL TEXT, BIKO TEXT)',
  M_HAIGO:
    'CREATE TABLE M_HAIGO (HAIGO_NO TEXT NOT NULL PRIMARY KEY, YOBIKATA TEXT, YOBI_KYODO INTEGER, SLUMP INTEGER, SAIDAI_SUNPO INTEGER, CEMENT_SHURUI TEXT, YOSEKI_WARIMASHI TEXT, BIKO TEXT, SAIKOTSUZAI_RITSU TEXT)',
  M_BIN:
    'CREATE TABLE M_BIN (BIN_NO INTEGER NOT NULL PRIMARY KEY, ZAIRYO_KBN INTEGER NOT NULL, ZAIRYO_MEI TEXT, KEIRYO_KETA INTEGER NOT NULL DEFAULT 0, SHIYO_FLG INTEGER NOT NULL DEFAULT 1, BIN_KIGO TEXT)',
  M_HAIGO_TANNI:
    'CREATE TABLE M_HAIGO_TANNI (HAIGO_NO TEXT NOT NULL, BIN_NO INTEGER NOT NULL, HAIGO_RYO TEXT, TANNI_RYO TEXT, KONGO_HIRITSU TEXT, PRIMARY KEY (HAIGO_NO, BIN_NO))',
  T_YOTEI:
    'CREATE TABLE T_YOTEI (SHUKKA_BI TEXT NOT NULL, SHUKKA_NO INTEGER NOT NULL, EDABAN INTEGER NOT NULL, KEIYAKU_CD TEXT, HAIGO_NO TEXT, YOTEI_SURYO TEXT, KAISHI_JIKOKU TEXT, BIKO TEXT, PRIMARY KEY (SHUKKA_BI, SHUKKA_NO, EDABAN))',
  T_YOTEI_SHIJI:
    'CREATE TABLE T_YOTEI_SHIJI (SHUKKA_BI TEXT NOT NULL, SHUKKA_NO INTEGER NOT NULL, EDABAN INTEGER NOT NULL, BIN_NO INTEGER NOT NULL, SHIJI_RYO TEXT, PRIMARY KEY (SHUKKA_BI, SHUKKA_NO, EDABAN, BIN_NO))',
  T_JISSEKI:
    'CREATE TABLE T_JISSEKI (SHUKKA_BI TEXT NOT NULL, SHUKKA_NO INTEGER NOT NULL, EDABAN INTEGER NOT NULL, RUIKEI_DAISU INTEGER NOT NULL, KEIYAKU_CD TEXT, HAIGO_NO TEXT, SHA_BAN TEXT, SEIZO_RYO TEXT, HATSU_JIKOKU TEXT, TOJITSU_RUIKEI_DAISU INTEGER, PRIMARY KEY (SHUKKA_BI, SHUKKA_NO, EDABAN, RUIKEI_DAISU))',
  T_DOKAJU:
    'CREATE TABLE T_DOKAJU (SHUKKA_BI TEXT NOT NULL, SHUKKA_NO INTEGER NOT NULL, EDABAN INTEGER NOT NULL, RUIKEI_DAISU INTEGER NOT NULL, BATCH_NO INTEGER NOT NULL, BIN_NO INTEGER NOT NULL, RUIKEI_BATCH_NO INTEGER, KEIRYO_JIKOKU TEXT, NERI_RYO TEXT, SETTEI_CHI TEXT, KEIRYO_CHI TEXT, HYOMENSUI_RITSU TEXT, PRIMARY KEY (SHUKKA_BI, SHUKKA_NO, EDABAN, RUIKEI_DAISU, BATCH_NO, BIN_NO))',
  M_SETTEI:
    'CREATE TABLE M_SETTEI (SETTEI_KEY TEXT NOT NULL PRIMARY KEY, SETTEI_CHI TEXT, BIKO TEXT)',
};

export const TABLE_ORDER: readonly LegacyTableName[] = [
  'M_KEIYAKU',
  'M_HAIGO',
  'M_BIN',
  'M_HAIGO_TANNI',
  'T_YOTEI',
  'T_YOTEI_SHIJI',
  'T_JISSEKI',
  'T_DOKAJU',
  'M_SETTEI',
];

export interface WriteOptions {
  /** 10 進の列を、TEXT でなく REAL で作る（数として保存された 10 進の見本）。 */
  readonly numericColumn?: { readonly table: LegacyTableName; readonly column: string };
  /** 表を作らない。 */
  readonly omitTable?: LegacyTableName;
  /** 列を作らない。 */
  readonly omitColumn?: { readonly table: LegacyTableName; readonly column: string };
}

function ddlFor(table: LegacyTableName, options: WriteOptions): string {
  let sql = DDL[table];
  const numeric = options.numericColumn;
  if (numeric?.table === table) {
    sql = sql.replace(new RegExp('\\b' + numeric.column + ' TEXT'), numeric.column + ' REAL');
  }
  const omit = options.omitColumn;
  if (omit?.table === table) {
    sql = sql.replace(new RegExp(', ' + omit.column + ' [A-Z]+( NOT NULL)?( DEFAULT [0-9]+)?'), '');
  }
  return sql;
}

function insertRows(
  db: Database.Database,
  table: LegacyTableName,
  rows: readonly Row[],
  omit: string | undefined,
): void {
  const first = rows[0];
  if (first === undefined) return;
  const columns = Object.keys(first).filter((c) => c !== omit);
  const stmt = db.prepare(
    'INSERT INTO ' +
      table +
      ' (' +
      columns.join(', ') +
      ') VALUES (' +
      columns.map(() => '?').join(', ') +
      ')',
  );
  for (const row of rows) stmt.run(columns.map((c) => row[c] ?? null));
}

/** 旧 DB の見本を書く。開いたまま残さない（WAL にしない）。 */
export function writeLegacyDb(path: string, data: LegacyData, options: WriteOptions = {}): void {
  const db = new Database(path);
  try {
    db.pragma('journal_mode = DELETE');
    for (const table of TABLE_ORDER) {
      if (options.omitTable === table) continue;
      db.exec(ddlFor(table, options));
      const omit = options.omitColumn?.table === table ? options.omitColumn.column : undefined;
      // 1 つの取引にまとめる（行ごとに書き込みを確定すると、大きな見本で非常に遅い）。
      db.transaction(() => insertRows(db, table, data[table], omit))();
    }
  } finally {
    db.close();
  }
}

// ---------------------------------------------------------------------------
// 小さい例: 1 予定・1 伝票・2 バッチ・ビン 5 本（小数桁 0〜4 を混ぜる）。

export const SMALL_DATE = '2026-12-01';

function binRow(no: number, kbn: number, name: string, keta: number, symbol: string): Row {
  return {
    BIN_NO: no,
    ZAIRYO_KBN: kbn,
    ZAIRYO_MEI: name,
    KEIRYO_KETA: keta,
    SHIYO_FLG: 1,
    BIN_KIGO: symbol,
  };
}

function settings(): Row[] {
  const pairs: [string, string][] = [
    ['KAISHA_MEI', 'テスト会社'],
    ['KOJO_MEI', 'テスト工場'],
    ['HANTEI_KIJUN_1', '1'],
    ['HANTEI_KIJUN_2', '2'],
    ['HANTEI_KIJUN_3', '1'],
    ['HANTEI_KIJUN_4', '3'],
    ['HANTEI_KIJUN_5', '3'],
    ['HANTEI_KIJUN_6', '1'],
    ['GOSA_INJI_KETA', '1'],
  ];
  return pairs.map(([SETTEI_KEY, SETTEI_CHI]) => ({ SETTEI_KEY, SETTEI_CHI, BIKO: null }));
}

function dokajuLine(
  batch: number,
  bin: number,
  daily: number,
  time: string,
  neri: string,
  setting: string,
  measured: string,
  water: string | null,
): Row {
  return {
    SHUKKA_BI: SMALL_DATE,
    SHUKKA_NO: 1,
    EDABAN: 1,
    RUIKEI_DAISU: 1,
    BATCH_NO: batch,
    BIN_NO: bin,
    RUIKEI_BATCH_NO: daily,
    KEIRYO_JIKOKU: time,
    NERI_RYO: neri,
    SETTEI_CHI: setting,
    KEIRYO_CHI: measured,
    HYOMENSUI_RITSU: water,
  };
}

export function smallExample(): LegacyData {
  return {
    M_BIN: [
      binRow(1, 1, 'テストセメント', 0, 'C1'),
      binRow(2, 3, 'テスト水', 1, 'W1'),
      binRow(3, 4, 'テスト細骨材', 2, 'S1'),
      binRow(4, 5, 'テスト粗骨材', 3, 'G1'),
      binRow(5, 6, 'テスト混和剤', 4, 'A1'),
    ],
    M_KEIYAKU: [
      {
        KEIYAKU_CD: 'C0001',
        SEKOSHA_MEI: 'テスト施工',
        GENBA_MEI: 'テスト現場',
        GENBA_JUSHO: 'テスト住所',
        TEL: '000-0000',
        BIKO: null,
      },
    ],
    M_HAIGO: [
      {
        HAIGO_NO: 'M1',
        YOBIKATA: 'テスト配合',
        YOBI_KYODO: 24,
        SLUMP: 18,
        SAIDAI_SUNPO: 20,
        CEMENT_SHURUI: 'N',
        YOSEKI_WARIMASHI: '1.05',
        BIKO: '',
        SAIKOTSUZAI_RITSU: '45.0',
      },
    ],
    M_HAIGO_TANNI: [
      { HAIGO_NO: 'M1', BIN_NO: 1, HAIGO_RYO: '300', TANNI_RYO: '300', KONGO_HIRITSU: '0' },
      { HAIGO_NO: 'M1', BIN_NO: 2, HAIGO_RYO: '165.5', TANNI_RYO: '165.5', KONGO_HIRITSU: null },
      { HAIGO_NO: 'M1', BIN_NO: 3, HAIGO_RYO: '800.00', TANNI_RYO: '800.00', KONGO_HIRITSU: '0.5' },
      {
        HAIGO_NO: 'M1',
        BIN_NO: 4,
        HAIGO_RYO: '1000.250',
        TANNI_RYO: '1000.250',
        KONGO_HIRITSU: '3.30',
      },
      { HAIGO_NO: 'M1', BIN_NO: 5, HAIGO_RYO: '3.2000', TANNI_RYO: '3.2000', KONGO_HIRITSU: '' },
    ],
    M_SETTEI: settings(),
    T_YOTEI: [
      {
        SHUKKA_BI: SMALL_DATE,
        SHUKKA_NO: 1,
        EDABAN: 1,
        KEIYAKU_CD: 'C0001',
        HAIGO_NO: 'M1',
        YOTEI_SURYO: '4.5',
        KAISHI_JIKOKU: '08:30',
        BIKO: null,
      },
    ],
    T_YOTEI_SHIJI: [
      { SHUKKA_BI: SMALL_DATE, SHUKKA_NO: 1, EDABAN: 1, BIN_NO: 1, SHIJI_RYO: '300' },
      { SHUKKA_BI: SMALL_DATE, SHUKKA_NO: 1, EDABAN: 1, BIN_NO: 2, SHIJI_RYO: '165.5' },
    ],
    T_JISSEKI: [
      {
        SHUKKA_BI: SMALL_DATE,
        SHUKKA_NO: 1,
        EDABAN: 1,
        RUIKEI_DAISU: 1,
        KEIYAKU_CD: 'C0001',
        HAIGO_NO: 'M1',
        SHA_BAN: 'テスト車1',
        SEIZO_RYO: '4.5',
        HATSU_JIKOKU: '09:00',
        TOJITSU_RUIKEI_DAISU: 1,
      },
    ],
    T_DOKAJU: [
      dokajuLine(1, 1, 1, '08:50', '2.25', '675', '676', null),
      dokajuLine(1, 2, 1, '08:50', '2.25', '372.4', '372.0', null),
      dokajuLine(1, 3, 1, '08:50', '2.25', '1800.00', '1802.00', '3.5'),
      dokajuLine(1, 4, 1, '08:50', '2.25', '2250.563', '2251.000', null),
      dokajuLine(1, 5, 1, '08:50', '2.25', '7.2000', '7.1000', null),
      dokajuLine(2, 1, 2, '08:55', '2.25', '675', '674', null),
      dokajuLine(2, 2, 2, '08:55', '2.25', '372.4', '372.5', null),
      dokajuLine(2, 3, 2, '08:55', '2.25', '1800.00', '1799.00', '3.5'),
      dokajuLine(2, 4, 2, '08:55', '2.25', '2250.563', '2250.000', null),
      dokajuLine(2, 5, 2, '08:55', '2.25', '7.2000', '7.3000', null),
    ],
  };
}

// ---------------------------------------------------------------------------
// 件数の形が旧サンプルと同じ見本（設定 9・ビン 13・契約 6・配合 5・配合表 39・予定 15・指示値 2・伝票 36・動荷重 536）。

function pad2(n: number): string {
  return n < 10 ? '0' + String(n) : String(n);
}

function sampleBins(): Row[] {
  const categories = [1, 3, 4, 4, 4, 5, 5, 5, 6, 6, 2, 6, 3];
  return categories.map((kbn, i) =>
    binRow(i + 1, kbn, 'テスト材料' + String(i + 1), i % 5, 'B' + String(i + 1)),
  );
}

function sampleContracts(): Row[] {
  return [1, 2, 3, 4, 5, 6].map((n) => ({
    KEIYAKU_CD: 'C000' + String(n),
    SEKOSHA_MEI: 'テスト施工' + String(n),
    GENBA_MEI: 'テスト現場' + String(n),
    GENBA_JUSHO: null,
    TEL: null,
    BIKO: null,
  }));
}

function sampleMixes(): { mixes: Row[]; lines: Row[] } {
  const mixes: Row[] = [1, 2, 3, 4, 5].map((n) => ({
    HAIGO_NO: 'M' + String(n),
    YOBIKATA: 'テスト配合' + String(n),
    YOBI_KYODO: 24,
    SLUMP: 18,
    SAIDAI_SUNPO: 20,
    CEMENT_SHURUI: 'N',
    YOSEKI_WARIMASHI: '1.05',
    BIKO: '',
    SAIKOTSUZAI_RITSU: null,
  }));
  const lines: Row[] = [];
  for (const m of ['M1', 'M2', 'M3']) {
    for (let bin = 1; bin <= 13; bin += 1) {
      lines.push({
        HAIGO_NO: m,
        BIN_NO: bin,
        HAIGO_RYO: '100',
        TANNI_RYO: '100',
        KONGO_HIRITSU: null,
      });
    }
  }
  return { mixes, lines };
}

interface SlipPlan {
  readonly date: string;
  readonly no: number;
  readonly contract: string;
}

function samplePlans(): SlipPlan[] {
  const plans: SlipPlan[] = [];
  for (const date of ['2026-12-01', '2026-12-02', '2026-12-03']) {
    for (let k = 1; k <= 5; k += 1) plans.push({ date, no: k, contract: 'C000' + String(k) });
  }
  return plans;
}

export function sampleShape(): LegacyData {
  const { mixes, lines } = sampleMixes();
  const plans = samplePlans();
  const dailySlip = new Map<string, number>();
  const dailyBatch = new Map<string, number>();
  const slips: Row[] = [];
  const dokaju: Row[] = [];
  for (let i = 0; i < 36; i += 1) {
    const plan = plans[i % plans.length];
    if (plan === undefined) continue;
    const slipNo = Math.floor(i / plans.length) + 1;
    const daily = (dailySlip.get(plan.date) ?? 0) + 1;
    dailySlip.set(plan.date, daily);
    const key = { SHUKKA_BI: plan.date, SHUKKA_NO: plan.no, EDABAN: 1, RUIKEI_DAISU: slipNo };
    slips.push({
      ...key,
      KEIYAKU_CD: plan.contract,
      HAIGO_NO: 'M1',
      SHA_BAN: 'テスト車' + String(i + 1),
      SEIZO_RYO: '4.00',
      HATSU_JIKOKU: '09:' + pad2(i % 60),
      TOJITSU_RUIKEI_DAISU: daily,
    });
    // 32 伝票は 8 + 7 行、4 伝票は 7 + 7 行（計 536 行）。
    const sizes = i < 32 ? [8, 7] : [7, 7];
    sizes.forEach((size, b) => {
      const count = (dailyBatch.get(plan.date) ?? 0) + 1;
      dailyBatch.set(plan.date, count);
      for (let bin = 1; bin <= size; bin += 1) {
        dokaju.push({
          ...key,
          BATCH_NO: b + 1,
          BIN_NO: bin,
          RUIKEI_BATCH_NO: count,
          KEIRYO_JIKOKU: '08:' + pad2(b * 5),
          NERI_RYO: '2.00',
          SETTEI_CHI: '100.0',
          KEIRYO_CHI: '100.5',
          HYOMENSUI_RITSU: null,
        });
      }
    });
  }
  return {
    M_BIN: sampleBins(),
    M_KEIYAKU: sampleContracts(),
    M_HAIGO: mixes,
    M_HAIGO_TANNI: lines,
    M_SETTEI: settings(),
    T_YOTEI: plans.map((p) => ({
      SHUKKA_BI: p.date,
      SHUKKA_NO: p.no,
      EDABAN: 1,
      KEIYAKU_CD: p.contract,
      HAIGO_NO: 'M1',
      YOTEI_SURYO: '8.00',
      KAISHI_JIKOKU: '08:00',
      BIKO: null,
    })),
    T_YOTEI_SHIJI: [
      { SHUKKA_BI: '2026-12-01', SHUKKA_NO: 1, EDABAN: 1, BIN_NO: 1, SHIJI_RYO: '100' },
      { SHUKKA_BI: '2026-12-01', SHUKKA_NO: 1, EDABAN: 1, BIN_NO: 2, SHIJI_RYO: '100' },
    ],
    T_JISSEKI: slips,
    T_DOKAJU: dokaju,
  };
}

/** 1 日・出荷No 1 つに、伝票が多い見本（バッチなし）。計画は、契約ごと。ranges のテスト用。 */
export function manySlips(
  plansSpec: readonly { readonly no: number; readonly branch: number; readonly slips: number }[],
): LegacyData {
  const base = smallExample();
  const contracts: Row[] = [];
  const plans: Row[] = [];
  const slips: Row[] = [];
  let daily = 0;
  plansSpec.forEach((spec, idx) => {
    const code = 'C' + String(1000 + idx);
    contracts.push({
      KEIYAKU_CD: code,
      SEKOSHA_MEI: 'テスト施工',
      GENBA_MEI: 'テスト現場',
      GENBA_JUSHO: null,
      TEL: null,
      BIKO: null,
    });
    plans.push({
      SHUKKA_BI: SMALL_DATE,
      SHUKKA_NO: spec.no,
      EDABAN: spec.branch,
      KEIYAKU_CD: code,
      HAIGO_NO: 'M1',
      YOTEI_SURYO: '4.00',
      KAISHI_JIKOKU: '08:00',
      BIKO: null,
    });
    for (let s = 1; s <= spec.slips; s += 1) {
      daily += 1;
      slips.push({
        SHUKKA_BI: SMALL_DATE,
        SHUKKA_NO: spec.no,
        EDABAN: spec.branch,
        RUIKEI_DAISU: s,
        KEIYAKU_CD: code,
        HAIGO_NO: 'M1',
        SHA_BAN: 'テスト車1',
        SEIZO_RYO: '4.00',
        HATSU_JIKOKU: '09:00',
        TOJITSU_RUIKEI_DAISU: daily,
      });
    }
  });
  return {
    ...base,
    M_KEIYAKU: contracts,
    T_YOTEI: plans,
    T_YOTEI_SHIJI: [],
    T_JISSEKI: slips,
    T_DOKAJU: [],
  };
}

export function clone(data: LegacyData): LegacyData {
  return structuredClone(data);
}
