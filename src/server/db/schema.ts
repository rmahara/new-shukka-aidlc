import type { Db } from './database.ts';

// SQL は文字列で書き、値は埋め込まない。10 進の値は TEXT（NFR1.7）。
// 識別子の一意は、大文字小文字を同一視する照合（COLLATE NOCASE）で、保存先でも守る（T21・NFR2.2）。
const USERS_TABLE = [
  'CREATE TABLE IF NOT EXISTS users (',
  '  user_name TEXT PRIMARY KEY,',
  "  role TEXT NOT NULL CHECK (role IN ('administrator', 'general')),",
  '  password_hash TEXT NOT NULL',
  ')',
].join('\n');

// --- u3（マスタ・設定）の表 ---

const CONTRACTS_TABLE = [
  'CREATE TABLE IF NOT EXISTS contracts (',
  '  contract_code TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,',
  "  contractor_name TEXT NOT NULL DEFAULT '',",
  "  site_name TEXT NOT NULL DEFAULT '',",
  "  site_address TEXT NOT NULL DEFAULT '',",
  "  phone TEXT NOT NULL DEFAULT '',",
  "  remarks TEXT NOT NULL DEFAULT ''",
  ')',
].join('\n');

const MIXES_TABLE = [
  'CREATE TABLE IF NOT EXISTS mixes (',
  '  mix_number TEXT NOT NULL COLLATE NOCASE PRIMARY KEY,',
  '  mix_name TEXT NOT NULL,',
  '  design_strength INTEGER,',
  '  slump INTEGER,',
  '  max_aggregate_size INTEGER,',
  "  cement_type TEXT NOT NULL DEFAULT '',",
  '  volume_surcharge TEXT NOT NULL,',
  '  fine_aggregate_ratio TEXT,',
  "  remarks TEXT NOT NULL DEFAULT ''",
  ')',
].join('\n');

const MIX_BIN_LINES_TABLE = [
  'CREATE TABLE IF NOT EXISTS mix_bin_lines (',
  '  mix_number TEXT NOT NULL COLLATE NOCASE REFERENCES mixes (mix_number) ON DELETE CASCADE,',
  '  bin_number INTEGER NOT NULL,',
  '  ratio TEXT,',
  '  unit_quantity TEXT,',
  '  table_unit_quantity TEXT,',
  '  PRIMARY KEY (mix_number, bin_number)',
  ')',
].join('\n');

const MIX_BIN_LINES_INDEX =
  'CREATE INDEX IF NOT EXISTS idx_mix_bin_lines_bin_number ON mix_bin_lines (bin_number)';

const BINS_TABLE = [
  'CREATE TABLE IF NOT EXISTS bins (',
  '  bin_number INTEGER PRIMARY KEY CHECK (bin_number BETWEEN 1 AND 13),',
  '  category INTEGER NOT NULL CHECK (category BETWEEN 1 AND 6),',
  '  material_name TEXT NOT NULL,',
  '  bin_symbol TEXT NOT NULL COLLATE NOCASE UNIQUE,',
  '  decimal_places INTEGER NOT NULL DEFAULT 0 CHECK (decimal_places BETWEEN 0 AND 4),',
  '  is_in_use INTEGER NOT NULL DEFAULT 1 CHECK (is_in_use IN (0, 1))',
  ')',
].join('\n');

const COMPANY_SETTINGS_TABLE = [
  'CREATE TABLE IF NOT EXISTS company_settings (',
  "  setting_key TEXT PRIMARY KEY CHECK (setting_key = 'company'),",
  "  company_name TEXT NOT NULL DEFAULT '',",
  "  factory_name TEXT NOT NULL DEFAULT ''",
  ')',
].join('\n');

const REPORT_CRITERIA_TABLE = [
  'CREATE TABLE IF NOT EXISTS report_criteria (',
  "  setting_key TEXT PRIMARY KEY CHECK (setting_key = 'report-criteria'),",
  "  cement_threshold TEXT NOT NULL DEFAULT '0',",
  "  admixture_threshold TEXT NOT NULL DEFAULT '0',",
  "  water_threshold TEXT NOT NULL DEFAULT '0',",
  "  fine_aggregate_threshold TEXT NOT NULL DEFAULT '0',",
  "  coarse_aggregate_threshold TEXT NOT NULL DEFAULT '0',",
  "  chemical_threshold TEXT NOT NULL DEFAULT '0',",
  '  difference_digits INTEGER NOT NULL DEFAULT 0 CHECK (difference_digits BETWEEN 0 AND 2)',
  ')',
].join('\n');

// --- u4（出荷予定）の表（reliability-design §3・scalability-design §1） ---
// 予定数量は、小数 2 桁にそろえた文字（`12.50`）。形（数字と小数点だけ・整数 1〜3 桁・小数 2 桁）と範囲
// （0 より大きい）は、アプリを通さない書き込みにも効く CHECK で守る。

const PLANS_TABLE = [
  'CREATE TABLE IF NOT EXISTS plans (',
  '  ship_date TEXT NOT NULL',
  "    CHECK (ship_date GLOB '[2][0][0-9][0-9]-[0-1][0-9]-[0-3][0-9]'),",
  '  ship_no INTEGER NOT NULL CHECK (ship_no BETWEEN 1 AND 999),',
  '  branch_no INTEGER NOT NULL CHECK (branch_no BETWEEN 1 AND 99),',
  '  contract_code TEXT NOT NULL COLLATE NOCASE REFERENCES contracts (contract_code) ON DELETE RESTRICT,',
  '  mix_number TEXT NOT NULL COLLATE NOCASE REFERENCES mixes (mix_number) ON DELETE RESTRICT,',
  '  planned_quantity TEXT NOT NULL',
  "    CHECK (planned_quantity GLOB '*[0-9].[0-9][0-9]' AND planned_quantity NOT GLOB '*[^0-9.]*'",
  '      AND length(planned_quantity) <= 6',
  '      AND CAST(planned_quantity AS REAL) > 0),',
  '  start_time TEXT NOT NULL',
  "    CHECK (start_time GLOB '[0-2][0-9]:[0-5][0-9]' AND start_time <= '23:59'),",
  "  remarks TEXT NOT NULL DEFAULT '' CHECK (length(remarks) <= 200),",
  '  PRIMARY KEY (ship_date, ship_no, branch_no),',
  '  UNIQUE (ship_date, contract_code, mix_number)',
  ')',
].join('\n');

const PLANS_CONTRACT_INDEX =
  'CREATE INDEX IF NOT EXISTS idx_plans_contract_code ON plans (contract_code)';
const PLANS_MIX_INDEX = 'CREATE INDEX IF NOT EXISTS idx_plans_mix_number ON plans (mix_number)';

const INSTRUCTION_VALUES_TABLE = [
  'CREATE TABLE IF NOT EXISTS instruction_values (',
  '  ship_date TEXT NOT NULL,',
  '  ship_no INTEGER NOT NULL,',
  '  branch_no INTEGER NOT NULL,',
  '  bin_number INTEGER NOT NULL REFERENCES bins (bin_number) ON DELETE RESTRICT,',
  '  instruction_value TEXT NOT NULL,',
  '  PRIMARY KEY (ship_date, ship_no, branch_no, bin_number),',
  '  FOREIGN KEY (ship_date, ship_no, branch_no)',
  '    REFERENCES plans (ship_date, ship_no, branch_no) ON DELETE CASCADE',
  ')',
].join('\n');

const INSTRUCTION_VALUES_INDEX =
  'CREATE INDEX IF NOT EXISTS idx_instruction_values_bin_number ON instruction_values (bin_number)';

// --- u5（出荷実績＝伝票）の表（reliability-design §3・scalability-design §1） ---
// 製造量は、小数 2 桁にそろえた文字（`4.00`）。形（整数 1〜2 桁・小数 2 桁）と 0 でないことは、CAST を使わず、
// 文字のまま比べる CHECK で守る。発時刻は、形だけでは 29:00 が通るので、上限を併記する。
// 契約コード・配合番号は予定の値の写しで、外部キーは持たない（予定を通して守られている）。追加の索引は持たない。

const SLIPS_TABLE = [
  'CREATE TABLE IF NOT EXISTS slips (',
  '  ship_date TEXT NOT NULL,',
  '  ship_no INTEGER NOT NULL CHECK (ship_no BETWEEN 1 AND 999),',
  '  branch_no INTEGER NOT NULL CHECK (branch_no BETWEEN 1 AND 99),',
  '  slip_no INTEGER NOT NULL CHECK (slip_no BETWEEN 1 AND 999),',
  '  contract_code TEXT NOT NULL COLLATE NOCASE,',
  '  mix_number TEXT NOT NULL COLLATE NOCASE,',
  '  daily_slip_count INTEGER NOT NULL CHECK (daily_slip_count BETWEEN 1 AND 9999),',
  '  vehicle_number TEXT NOT NULL CHECK (length(vehicle_number) BETWEEN 1 AND 10),',
  '  quantity TEXT NOT NULL',
  "    CHECK ((quantity GLOB '[0-9].[0-9][0-9]' OR quantity GLOB '[0-9][0-9].[0-9][0-9]')",
  "      AND quantity NOT IN ('0.00', '00.00')),",
  '  departure_time TEXT NOT NULL',
  "    CHECK (departure_time GLOB '[0-2][0-9]:[0-5][0-9]' AND departure_time <= '23:59'),",
  '  PRIMARY KEY (ship_date, ship_no, branch_no, slip_no),',
  '  UNIQUE (ship_date, daily_slip_count),',
  '  FOREIGN KEY (ship_date, ship_no, branch_no)',
  '    REFERENCES plans (ship_date, ship_no, branch_no) ON DELETE RESTRICT',
  ')',
].join('\n');

// --- u6（動荷重＝バッチ）の表（reliability-design §3・scalability-design §1） ---
// 数値は 10 進の文字（TEXT）。形は、CAST を使わず、文字のまま比べる CHECK で守る。
// 桁数は GLOB・length・instr で書ける範囲（数字と小数点だけ・小数点は 1 つ以下・先頭と末尾は数字・整数部と小数部の長さ）。
// 前後の 0 の扱いなど、書けない部分はアプリの検査に任せる。追加の索引は、ビン番号の 1 つだけ。

function decimalCheck(column: string, maxInteger: number, maxFraction: number): string {
  const dot = `instr(${column}, '.')`;
  return [
    `${column} NOT GLOB '*[^0-9.]*'`,
    `${column} GLOB '[0-9]*'`,
    `${column} GLOB '*[0-9]'`,
    `length(${column}) - length(replace(${column}, '.', '')) <= 1`,
    `(CASE WHEN ${dot} = 0 THEN length(${column}) ELSE ${dot} - 1 END) BETWEEN 1 AND ${maxInteger}`,
    `(CASE WHEN ${dot} = 0 THEN 0 ELSE length(${column}) - ${dot} END) <= ${maxFraction}`,
  ].join(' AND ');
}

const BATCH_KEY_COLUMNS = [
  '  ship_date TEXT NOT NULL,',
  '  ship_no INTEGER NOT NULL CHECK (ship_no BETWEEN 1 AND 999),',
  '  branch_no INTEGER NOT NULL CHECK (branch_no BETWEEN 1 AND 99),',
  '  slip_no INTEGER NOT NULL CHECK (slip_no BETWEEN 1 AND 999),',
  '  batch_no INTEGER NOT NULL CHECK (batch_no BETWEEN 1 AND 99),',
];

const BATCHES_TABLE = [
  'CREATE TABLE IF NOT EXISTS batches (',
  ...BATCH_KEY_COLUMNS,
  '  daily_batch_count INTEGER NOT NULL CHECK (daily_batch_count BETWEEN 1 AND 999),',
  '  weigh_time TEXT NOT NULL',
  "    CHECK (weigh_time GLOB '[0-2][0-9]:[0-5][0-9]' AND weigh_time <= '23:59'),",
  '  batch_volume TEXT NOT NULL',
  "    CHECK ((batch_volume GLOB '[0-9].[0-9][0-9]' OR batch_volume GLOB '[0-9][0-9].[0-9][0-9]')",
  "      AND batch_volume NOT IN ('0.00', '00.00')),",
  '  PRIMARY KEY (ship_date, ship_no, branch_no, slip_no, batch_no),',
  '  UNIQUE (ship_date, daily_batch_count),',
  '  FOREIGN KEY (ship_date, ship_no, branch_no, slip_no)',
  '    REFERENCES slips (ship_date, ship_no, branch_no, slip_no) ON DELETE RESTRICT',
  ')',
].join('\n');

const BATCH_LINES_TABLE = [
  'CREATE TABLE IF NOT EXISTS batch_lines (',
  ...BATCH_KEY_COLUMNS,
  '  bin_number INTEGER NOT NULL CHECK (bin_number BETWEEN 1 AND 13)',
  '    REFERENCES bins (bin_number) ON DELETE RESTRICT,',
  `  setting_value TEXT NOT NULL CHECK (${decimalCheck('setting_value', 5, 4)}),`,
  `  measured_value TEXT NOT NULL CHECK (${decimalCheck('measured_value', 5, 4)}),`,
  `  surface_water_rate TEXT CHECK (surface_water_rate IS NULL OR (${decimalCheck('surface_water_rate', 2, 1)})),`,
  '  PRIMARY KEY (ship_date, ship_no, branch_no, slip_no, batch_no, bin_number),',
  '  FOREIGN KEY (ship_date, ship_no, branch_no, slip_no, batch_no)',
  '    REFERENCES batches (ship_date, ship_no, branch_no, slip_no, batch_no) ON DELETE CASCADE',
  ')',
].join('\n');

const BATCH_LINES_INDEX =
  'CREATE INDEX IF NOT EXISTS idx_batch_lines_bin_number ON batch_lines (bin_number)';

const STATEMENTS: readonly string[] = [
  USERS_TABLE,
  CONTRACTS_TABLE,
  MIXES_TABLE,
  MIX_BIN_LINES_TABLE,
  MIX_BIN_LINES_INDEX,
  BINS_TABLE,
  COMPANY_SETTINGS_TABLE,
  REPORT_CRITERIA_TABLE,
  PLANS_TABLE,
  PLANS_CONTRACT_INDEX,
  PLANS_MIX_INDEX,
  INSTRUCTION_VALUES_TABLE,
  INSTRUCTION_VALUES_INDEX,
  SLIPS_TABLE,
  BATCHES_TABLE,
  BATCH_LINES_TABLE,
  BATCH_LINES_INDEX,
];

/** 起動のたびに呼ぶ。何度呼んでも壊れない（CREATE ... IF NOT EXISTS だけ）。 */
export function ensureSchema(db: Db): void {
  // 連鎖の削除（配合 → ビン別の値）は外部キーに頼る。無効なら有効にする（NFR7.15）。
  if (db.pragma('foreign_keys', { simple: true }) !== 1) db.pragma('foreign_keys = ON');
  for (const statement of STATEMENTS) {
    db.exec(statement);
  }
}
