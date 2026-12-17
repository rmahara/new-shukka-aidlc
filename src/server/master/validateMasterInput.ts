import {
  checkAlphanumeric,
  checkCode,
  checkDecimal,
  checkInteger,
  checkPhone,
  checkText,
  isAtMost,
  isPositive,
  toValidated,
} from './fieldChecks.ts';
import type { Issue, Validated } from './fieldChecks.ts';
import { MAX_BIN_NUMBER } from './types.ts';
import type { Bin, CompanySetting, Contract, Mix, ReportCriteria } from './types.ts';

// 入力の検査（BR10.3・BR11.1・BR12.1・BR14.1・BR15.1・BR15.3）。前後の空白を除き、誤りは欄ごとにすべて集める。
// メッセージは旧システムの文に合わせる（rules.md）。

export interface ContractFieldsInput {
  readonly contractorName?: string | undefined;
  readonly siteName?: string | undefined;
  readonly siteAddress?: string | undefined;
  readonly phone?: string | undefined;
  readonly remarks?: string | undefined;
}

export interface MixHeaderInput {
  readonly mixName?: string | undefined;
  readonly designStrength?: number | null | undefined;
  readonly slump?: number | null | undefined;
  readonly maxAggregateSize?: number | null | undefined;
  readonly cementType?: string | undefined;
  readonly volumeSurcharge?: string | undefined;
  readonly fineAggregateRatio?: string | null | undefined;
  readonly remarks?: string | undefined;
}

export interface BinFieldsInput {
  readonly category?: number | undefined;
  readonly materialName?: string | undefined;
  readonly binSymbol?: string | undefined;
  readonly decimalPlaces?: number | undefined;
  readonly isInUse?: boolean | undefined;
}

export interface CompanyInput {
  readonly companyName?: string | undefined;
  readonly factoryName?: string | undefined;
}

export type CriteriaInput = {
  readonly [K in keyof Omit<ReportCriteria, 'differenceDigits'>]?: string | undefined;
} & {
  readonly differenceDigits?: number | undefined;
};

export const CODE_MAX = 10;

/** 識別子（契約コード・配合番号）の検査。新規の登録のときだけ使う（修正は宛先の値を使う。BR10.4）。 */
export function validateCode(
  label: string,
  field: string,
  raw: string | undefined,
): Validated<string> {
  const issues: Issue[] = [];
  const value = checkCode(issues, field, label, raw, CODE_MAX);
  return toValidated(issues, value);
}

/** ビン番号の検査（新規の登録のとき）。 */
export function validateBinNumber(raw: number | undefined): Validated<number> {
  const issues: Issue[] = [];
  const value = checkInteger(issues, 'binNumber', 'ビン番号', raw, {
    min: 1,
    max: MAX_BIN_NUMBER,
    required: true,
  });
  return toValidated(issues, value ?? 0);
}

export function validateContractFields(
  input: ContractFieldsInput,
): Validated<Omit<Contract, 'contractCode'>> {
  const issues: Issue[] = [];
  const value = {
    contractorName: checkText(issues, 'contractorName', '施工者名', input.contractorName, 50, true),
    siteName: checkText(issues, 'siteName', '現場名', input.siteName, 50, true),
    siteAddress: checkText(issues, 'siteAddress', '現場住所', input.siteAddress, 100, false),
    phone: checkPhone(issues, 'phone', input.phone, 20),
    remarks: checkText(issues, 'remarks', '備考', input.remarks, 200, false),
  };
  return toValidated(issues, value);
}

function checkSurcharge(issues: Issue[], raw: string | undefined): string {
  const value = checkDecimal(issues, 'volumeSurcharge', '容積割増', raw, {
    integerDigits: 1,
    fractionDigits: 3,
    required: true,
  });
  if (value === null) return '';
  if (!isPositive(value)) {
    issues.push({
      field: 'volumeSurcharge',
      message: '容積割増は 0 より大きい値を入力してください。',
    });
  }
  return value;
}

function checkFineAggregateRatio(issues: Issue[], raw: string | null | undefined): string | null {
  const value = checkDecimal(issues, 'fineAggregateRatio', '細骨材率', raw, {
    integerDigits: 3,
    fractionDigits: 1,
    required: false,
  });
  if (value !== null && !isAtMost(value, '100')) {
    issues.push({
      field: 'fineAggregateRatio',
      message: '細骨材率は 0〜100 の範囲で入力してください。',
    });
  }
  return value;
}

export function validateMixHeader(input: MixHeaderInput): Validated<Omit<Mix, 'mixNumber'>> {
  const issues: Issue[] = [];
  const threeDigits = { min: 0, max: 999, required: false };
  const value = {
    mixName: checkText(issues, 'mixName', '呼び方', input.mixName, 30, true),
    designStrength: checkInteger(
      issues,
      'designStrength',
      '呼び強度',
      input.designStrength,
      threeDigits,
    ),
    slump: checkInteger(issues, 'slump', 'スランプ', input.slump, threeDigits),
    maxAggregateSize: checkInteger(
      issues,
      'maxAggregateSize',
      '粗骨材の最大寸法',
      input.maxAggregateSize,
      threeDigits,
    ),
    cementType: checkText(issues, 'cementType', 'セメントの種類', input.cementType, 30, false),
    volumeSurcharge: checkSurcharge(issues, input.volumeSurcharge),
    fineAggregateRatio: checkFineAggregateRatio(issues, input.fineAggregateRatio),
    remarks: checkText(issues, 'remarks', '備考', input.remarks, 200, false),
  };
  return toValidated(issues, value);
}

export function validateBinFields(input: BinFieldsInput): Validated<Omit<Bin, 'binNumber'>> {
  const issues: Issue[] = [];
  const category = checkInteger(issues, 'category', '材料区分', input.category, {
    min: 1,
    max: 6,
    required: true,
  });
  const decimalPlaces = checkInteger(
    issues,
    'decimalPlaces',
    '計量値の小数桁',
    input.decimalPlaces,
    {
      min: 0,
      max: 4,
      required: true,
    },
  );
  const value = {
    category: category ?? 0,
    materialName: checkText(issues, 'materialName', '材料名', input.materialName, 20, true),
    binSymbol: checkAlphanumeric(issues, 'binSymbol', 'ビン記号', input.binSymbol, 5),
    decimalPlaces: decimalPlaces ?? 0,
    isInUse: input.isInUse ?? true,
  };
  return toValidated(issues, value);
}

export function validateCompany(input: CompanyInput): Validated<CompanySetting> {
  const issues: Issue[] = [];
  const value = {
    companyName: checkText(issues, 'companyName', '会社名', input.companyName, 50, false),
    factoryName: checkText(issues, 'factoryName', '工場名', input.factoryName, 50, false),
  };
  return toValidated(issues, value);
}

const CRITERIA_FIELDS = [
  ['cementThreshold', 'セメントの基準'],
  ['admixtureThreshold', '混和材の基準'],
  ['waterThreshold', '水の基準'],
  ['fineAggregateThreshold', '細骨材の基準'],
  ['coarseAggregateThreshold', '粗骨材の基準'],
  ['chemicalThreshold', '混和剤の基準'],
] as const;

export function validateCriteria(input: CriteriaInput): Validated<ReportCriteria> {
  const issues: Issue[] = [];
  const thresholds = Object.fromEntries(
    CRITERIA_FIELDS.map(([field, label]) => [
      field,
      checkDecimal(issues, field, label, input[field], {
        integerDigits: 3,
        fractionDigits: 2,
        required: true,
      }) ?? '0',
    ]),
  ) as Record<(typeof CRITERIA_FIELDS)[number][0], string>;
  const digits = checkInteger(issues, 'differenceDigits', '差の桁', input.differenceDigits, {
    min: 0,
    max: 2,
    required: true,
  });
  return toValidated(issues, { ...thresholds, differenceDigits: digits ?? 0 });
}
