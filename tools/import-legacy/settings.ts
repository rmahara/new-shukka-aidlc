import type { Problem } from '../common/errors.ts';
import {
  CRITERIA_COLUMNS,
  SETTING_KEY_COMPANY,
  SETTING_KEY_CRITERION_PREFIX,
  SETTING_KEY_DIGITS,
  SETTING_KEY_FACTORY,
} from './legacySchema.ts';
import type { Part } from './mapping.ts';
import { keyText, RowMapper } from './rowMapper.ts';
import type { LegacyRow, NewRow } from './rowMapper.ts';

// M_SETTEI の 9 のキーを集めて、company_settings・report_criteria の 2 行にする。
// キーが欠けたとき・未知のキーが残ったときは、`mismatch` で止める（NFR2.18）。

const DIGIT_CHARS = '012';
const DIGITS_FORM = /^[0-2]$/;

function criterionKeys(): string[] {
  return CRITERIA_COLUMNS.map((_c, i) => SETTING_KEY_CRITERION_PREFIX + String(i + 1));
}

const KNOWN_KEYS: readonly string[] = [
  SETTING_KEY_COMPANY,
  SETTING_KEY_FACTORY,
  SETTING_KEY_DIGITS,
  ...criterionKeys(),
];

export interface SettingsBuild {
  readonly parts: readonly Part[];
  readonly problems: readonly Problem[];
  readonly padded: readonly string[];
}

export class SettingsAccumulator {
  private readonly values = new Map<string, string>();
  private readonly problems: Problem[] = [];
  private readonly padded: string[] = [];

  /** 1 行を足す。この行で見つかった問題を返す。 */
  add(raw: LegacyRow): Problem[] {
    const key = raw['SETTEI_KEY'];
    const label = keyText(raw, ['SETTEI_KEY']);
    const m = new RowMapper('M_SETTEI', label);
    if (typeof key !== 'string' || !KNOWN_KEYS.includes(key)) {
      m.fail('SETTEI_KEY', 'mismatch');
    } else {
      this.addValue(m, key, raw['SETTEI_CHI']);
    }
    this.problems.push(...m.problems);
    this.padded.push(...m.padded);
    return m.problems;
  }

  private addValue(m: RowMapper, key: string, v: unknown): void {
    if (key === SETTING_KEY_COMPANY || key === SETTING_KEY_FACTORY) {
      this.values.set(key, m.text(key, v, false));
    } else if (key === SETTING_KEY_DIGITS) {
      const text = m.text(key, v, true);
      if (text !== '' && !DIGITS_FORM.test(text)) m.fail(key, 'range');
      this.values.set(key, text);
    } else {
      this.values.set(key, m.decimal(key, v, { required: true }) ?? '');
    }
  }

  /** 全部のキーがそろっているか確かめて、書く 2 行を作る。 */
  build(): SettingsBuild {
    const problems: Problem[] = [...this.problems];
    for (const key of KNOWN_KEYS) {
      if (!this.values.has(key)) {
        problems.push({ table: 'M_SETTEI', column: key, reason: 'mismatch' });
      }
    }
    const company: NewRow = {
      setting_key: 'company',
      company_name: this.values.get(SETTING_KEY_COMPANY) ?? '',
      factory_name: this.values.get(SETTING_KEY_FACTORY) ?? '',
    };
    const criteria: NewRow = { setting_key: 'report-criteria' };
    CRITERIA_COLUMNS.forEach((column, i) => {
      criteria[column] = this.values.get(SETTING_KEY_CRITERION_PREFIX + String(i + 1)) ?? '0';
    });
    criteria['difference_digits'] = DIGIT_CHARS.indexOf(this.values.get(SETTING_KEY_DIGITS) ?? '0');
    return {
      parts: [
        { table: 'company_settings', row: company },
        { table: 'report_criteria', row: criteria },
      ],
      problems,
      padded: this.padded,
    };
  }

  get count(): number {
    return this.values.size;
  }
}
