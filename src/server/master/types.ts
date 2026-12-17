// u3（マスタ・設定）の値の型。entities.md のとおり。
// 10 進の値は、文字列（10 進の文字）と null（空欄）。整数の項目（ビン番号・区分・桁）は number で、計算には使わない。

export interface Contract {
  readonly contractCode: string;
  readonly contractorName: string;
  readonly siteName: string;
  readonly siteAddress: string;
  readonly phone: string;
  readonly remarks: string;
}

export interface Mix {
  readonly mixNumber: string;
  readonly mixName: string;
  readonly designStrength: number | null;
  readonly slump: number | null;
  readonly maxAggregateSize: number | null;
  readonly cementType: string;
  readonly volumeSurcharge: string;
  readonly fineAggregateRatio: string | null;
  readonly remarks: string;
}

export interface MixBinLine {
  readonly mixNumber: string;
  readonly binNumber: number;
  readonly ratio: string | null;
  readonly unitQuantity: string | null;
  readonly tableUnitQuantity: string | null;
}

/** 配合の見出しと、保存されているすべてのビン別の値（使用を外したビンの行も含む）。 */
export interface MixWithLines {
  readonly mix: Mix;
  readonly lines: readonly MixBinLine[];
}

export interface Bin {
  readonly binNumber: number;
  readonly category: number;
  readonly materialName: string;
  readonly binSymbol: string;
  readonly decimalPlaces: number;
  readonly isInUse: boolean;
}

export interface CompanySetting {
  readonly companyName: string;
  readonly factoryName: string;
}

export interface ReportCriteria {
  readonly cementThreshold: string;
  readonly admixtureThreshold: string;
  readonly waterThreshold: string;
  readonly fineAggregateThreshold: string;
  readonly coarseAggregateThreshold: string;
  readonly chemicalThreshold: string;
  readonly differenceDigits: number;
}

/** 配合のビン 1 つ分の、保存する値（配合番号はサービスが付ける）。 */
export interface MixLineInput {
  readonly binNumber: number;
  readonly ratio: string | null;
  readonly unitQuantity: string | null;
  readonly tableUnitQuantity: string | null;
}

export const CATEGORY_NAMES: Readonly<Record<number, string>> = {
  1: 'セメント',
  2: '混和材',
  3: '水',
  4: '細骨材',
  5: '粗骨材',
  6: '混和剤',
};

/** 区分ごとのビンの数の上限（BR14.3。帳票の列の数）。 */
export const CATEGORY_BIN_LIMITS: Readonly<Record<number, number>> = {
  1: 1,
  2: 2,
  3: 1,
  4: 3,
  5: 3,
  6: 3,
};

export const MAX_BIN_NUMBER = 13;
