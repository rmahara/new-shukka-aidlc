import { decimalEquals } from '../../src/server/db/decimalCodec.ts';
import type { Problem } from '../common/errors.ts';
import { keyText, RowMapper } from './rowMapper.ts';
import type { LegacyRow, NewRow } from './rowMapper.ts';

// 旧の行 → 新の行（security-design §5.4）。純粋な関数。10 進は文字のまま扱い、number に変えない（NFR1.14）。
// 比率 0 → NULL（NFR1.15）。桁の補正は、足りない桁を足すだけ（NFR1.16）。NULL → 空文字は、DEFAULT '' の列だけ。

export interface Part {
  readonly table: string;
  readonly row: NewRow;
}

export type MapOutcome =
  | { readonly ok: true; readonly parts: readonly Part[]; readonly padded: readonly string[] }
  | {
      readonly ok: false;
      readonly problems: readonly Problem[];
      readonly padded: readonly string[];
    };

/** 取り込み先の表と書く列の順（C9 の順。users は入れない）。 */
export const TARGET_TABLES: readonly string[] = [
  'bins',
  'contracts',
  'mixes',
  'mix_bin_lines',
  'company_settings',
  'report_criteria',
  'plans',
  'instruction_values',
  'slips',
  'batches',
  'batch_lines',
];

export const TARGET_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  bins: ['bin_number', 'category', 'material_name', 'bin_symbol', 'decimal_places', 'is_in_use'],
  contracts: ['contract_code', 'contractor_name', 'site_name', 'site_address', 'phone', 'remarks'],
  mixes: [
    'mix_number',
    'mix_name',
    'design_strength',
    'slump',
    'max_aggregate_size',
    'cement_type',
    'volume_surcharge',
    'fine_aggregate_ratio',
    'remarks',
  ],
  mix_bin_lines: ['mix_number', 'bin_number', 'ratio', 'unit_quantity', 'table_unit_quantity'],
  company_settings: ['setting_key', 'company_name', 'factory_name'],
  report_criteria: [
    'setting_key',
    'cement_threshold',
    'admixture_threshold',
    'water_threshold',
    'fine_aggregate_threshold',
    'coarse_aggregate_threshold',
    'chemical_threshold',
    'difference_digits',
  ],
  plans: [
    'ship_date',
    'ship_no',
    'branch_no',
    'contract_code',
    'mix_number',
    'planned_quantity',
    'start_time',
    'remarks',
  ],
  instruction_values: ['ship_date', 'ship_no', 'branch_no', 'bin_number', 'instruction_value'],
  slips: [
    'ship_date',
    'ship_no',
    'branch_no',
    'slip_no',
    'contract_code',
    'mix_number',
    'daily_slip_count',
    'vehicle_number',
    'quantity',
    'departure_time',
  ],
  batches: [
    'ship_date',
    'ship_no',
    'branch_no',
    'slip_no',
    'batch_no',
    'daily_batch_count',
    'weigh_time',
    'batch_volume',
  ],
  batch_lines: [
    'ship_date',
    'ship_no',
    'branch_no',
    'slip_no',
    'batch_no',
    'bin_number',
    'setting_value',
    'measured_value',
    'surface_water_rate',
  ],
};

function outcome(m: RowMapper, parts: readonly Part[]): MapOutcome {
  return m.problems.length === 0
    ? { ok: true, parts, padded: m.padded }
    : { ok: false, problems: m.problems, padded: m.padded };
}

export function mapBin(raw: LegacyRow): MapOutcome {
  const m = new RowMapper('bins', keyText(raw, ['BIN_NO']));
  const row: NewRow = {
    bin_number: m.int('bin_number', raw['BIN_NO'], 1, 13),
    category: m.int('category', raw['ZAIRYO_KBN'], 1, 6),
    material_name: m.text('material_name', raw['ZAIRYO_MEI'], true),
    bin_symbol: m.text('bin_symbol', raw['BIN_KIGO'], true),
    decimal_places: m.int('decimal_places', raw['KEIRYO_KETA'], 0, 4),
    is_in_use: m.int('is_in_use', raw['SHIYO_FLG'], 0, 1),
  };
  return outcome(m, [{ table: 'bins', row }]);
}

export function mapContract(raw: LegacyRow): MapOutcome {
  const m = new RowMapper('contracts', keyText(raw, ['KEIYAKU_CD']));
  const row: NewRow = {
    contract_code: m.text('contract_code', raw['KEIYAKU_CD'], true),
    contractor_name: m.text('contractor_name', raw['SEKOSHA_MEI'], false),
    site_name: m.text('site_name', raw['GENBA_MEI'], false),
    site_address: m.text('site_address', raw['GENBA_JUSHO'], false),
    phone: m.text('phone', raw['TEL'], false),
    remarks: m.text('remarks', raw['BIKO'], false),
  };
  return outcome(m, [{ table: 'contracts', row }]);
}

export function mapMix(raw: LegacyRow): MapOutcome {
  const m = new RowMapper('mixes', keyText(raw, ['HAIGO_NO']));
  const row: NewRow = {
    mix_number: m.text('mix_number', raw['HAIGO_NO'], true),
    mix_name: m.text('mix_name', raw['YOBIKATA'], true),
    design_strength: m.int('design_strength', raw['YOBI_KYODO'], 0, 2147483647, false),
    slump: m.int('slump', raw['SLUMP'], 0, 2147483647, false),
    max_aggregate_size: m.int('max_aggregate_size', raw['SAIDAI_SUNPO'], 0, 2147483647, false),
    cement_type: m.text('cement_type', raw['CEMENT_SHURUI'], false),
    volume_surcharge: m.decimal('volume_surcharge', raw['YOSEKI_WARIMASHI'], { required: true }),
    fine_aggregate_ratio: m.decimal('fine_aggregate_ratio', raw['SAIKOTSUZAI_RITSU'], {
      required: false,
    }),
    remarks: m.text('remarks', raw['BIKO'], false),
  };
  return outcome(m, [{ table: 'mixes', row }]);
}

function isZeroRatio(v: unknown): boolean {
  return typeof v === 'string' && decimalEquals(v, '0');
}

export function mapMixBinLine(raw: LegacyRow): MapOutcome {
  const m = new RowMapper('mix_bin_lines', keyText(raw, ['HAIGO_NO', 'BIN_NO']));
  const free = { required: false } as const;
  const row: NewRow = {
    mix_number: m.text('mix_number', raw['HAIGO_NO'], true),
    bin_number: m.int('bin_number', raw['BIN_NO'], 1, 13),
    // 比率 0 は空欄（NULL）。それ以外は文字のまま。
    ratio: isZeroRatio(raw['KONGO_HIRITSU'])
      ? null
      : m.decimal('ratio', raw['KONGO_HIRITSU'], free),
    unit_quantity: m.decimal('unit_quantity', raw['HAIGO_RYO'], free),
    table_unit_quantity: m.decimal('table_unit_quantity', raw['TANNI_RYO'], free),
  };
  return outcome(m, [{ table: 'mix_bin_lines', row }]);
}

const PLAN_KEY = ['SHUKKA_BI', 'SHUKKA_NO', 'EDABAN'] as const;

function planKeyColumns(m: RowMapper, raw: LegacyRow): NewRow {
  return {
    ship_date: m.date('ship_date', raw['SHUKKA_BI']),
    ship_no: m.int('ship_no', raw['SHUKKA_NO'], 1, 999),
    branch_no: m.int('branch_no', raw['EDABAN'], 1, 99),
  };
}

export function mapPlan(raw: LegacyRow): MapOutcome {
  const m = new RowMapper('plans', keyText(raw, PLAN_KEY));
  const remarks = m.text('remarks', raw['BIKO'], false);
  if (remarks.length > 200) m.fail('remarks', 'range');
  const row: NewRow = {
    ...planKeyColumns(m, raw),
    contract_code: m.text('contract_code', raw['KEIYAKU_CD'], true),
    mix_number: m.text('mix_number', raw['HAIGO_NO'], true),
    planned_quantity: m.decimal('planned_quantity', raw['YOTEI_SURYO'], {
      required: true,
      places: 2,
      maxInteger: 3,
      positive: true,
    }),
    start_time: m.time('start_time', raw['KAISHI_JIKOKU']),
    remarks,
  };
  return outcome(m, [{ table: 'plans', row }]);
}

export function mapInstruction(raw: LegacyRow): MapOutcome {
  const m = new RowMapper('instruction_values', keyText(raw, [...PLAN_KEY, 'BIN_NO']));
  const row: NewRow = {
    ...planKeyColumns(m, raw),
    bin_number: m.int('bin_number', raw['BIN_NO'], 1, 13),
    instruction_value: m.decimal('instruction_value', raw['SHIJI_RYO'], { required: true }),
  };
  return outcome(m, [{ table: 'instruction_values', row }]);
}

const SLIP_KEY = [...PLAN_KEY, 'RUIKEI_DAISU'] as const;

function slipKeyColumns(m: RowMapper, raw: LegacyRow): NewRow {
  return {
    ...planKeyColumns(m, raw),
    slip_no: m.int('slip_no', raw['RUIKEI_DAISU'], 1, 999),
  };
}

export function mapSlip(raw: LegacyRow): MapOutcome {
  const m = new RowMapper('slips', keyText(raw, SLIP_KEY));
  const vehicle = m.text('vehicle_number', raw['SHA_BAN'], true);
  if (vehicle.length > 10) m.fail('vehicle_number', 'range');
  const row: NewRow = {
    ...slipKeyColumns(m, raw),
    contract_code: m.text('contract_code', raw['KEIYAKU_CD'], true),
    mix_number: m.text('mix_number', raw['HAIGO_NO'], true),
    daily_slip_count: m.int('daily_slip_count', raw['TOJITSU_RUIKEI_DAISU'], 1, 9999),
    vehicle_number: vehicle,
    quantity: m.decimal('quantity', raw['SEIZO_RYO'], {
      required: true,
      places: 2,
      maxInteger: 2,
      positive: true,
    }),
    departure_time: m.time('departure_time', raw['HATSU_JIKOKU']),
  };
  return outcome(m, [{ table: 'slips', row }]);
}

/** 動荷重の 1 行 → バッチ（バッチ単位の 3 つの値）と、ビンごとの行。バッチは、同じバッチの行ごとに同じ値で出る。 */
export function mapBatchLine(raw: LegacyRow): MapOutcome {
  const label = keyText(raw, [...SLIP_KEY, 'BATCH_NO', 'BIN_NO']);
  const mb = new RowMapper('batches', label);
  const ml = new RowMapper('batch_lines', label);
  const key: NewRow = {
    ...slipKeyColumns(mb, raw),
    batch_no: mb.int('batch_no', raw['BATCH_NO'], 1, 99),
  };
  const batch: NewRow = {
    ...key,
    daily_batch_count: mb.int('daily_batch_count', raw['RUIKEI_BATCH_NO'], 1, 999),
    weigh_time: mb.time('weigh_time', raw['KEIRYO_JIKOKU']),
    batch_volume: mb.decimal('batch_volume', raw['NERI_RYO'], {
      required: true,
      places: 2,
      maxInteger: 2,
      positive: true,
    }),
  };
  const value = { required: true, maxInteger: 5, maxFraction: 4 } as const;
  const line: NewRow = {
    ...key,
    bin_number: ml.int('bin_number', raw['BIN_NO'], 1, 13),
    setting_value: ml.decimal('setting_value', raw['SETTEI_CHI'], value),
    measured_value: ml.decimal('measured_value', raw['KEIRYO_CHI'], value),
    surface_water_rate: ml.decimal('surface_water_rate', raw['HYOMENSUI_RITSU'], {
      required: false,
      maxInteger: 2,
      maxFraction: 1,
    }),
  };
  const problems = [...mb.problems, ...ml.problems];
  const padded = [...mb.padded, ...ml.padded];
  const parts = [
    { table: 'batches', row: batch },
    { table: 'batch_lines', row: line },
  ];
  return problems.length === 0 ? { ok: true, parts, padded } : { ok: false, problems, padded };
}

/** 旧の表の名前 → 行の変換。M_SETTEI は、全部のキーを集める必要があるので、settings.ts が受け持つ。 */
export const MAPPERS: Readonly<Record<string, (raw: LegacyRow) => MapOutcome>> = {
  M_BIN: mapBin,
  M_KEIYAKU: mapContract,
  M_HAIGO: mapMix,
  M_HAIGO_TANNI: mapMixBinLine,
  T_YOTEI: mapPlan,
  T_YOTEI_SHIJI: mapInstruction,
  T_JISSEKI: mapSlip,
  T_DOKAJU: mapBatchLine,
};
