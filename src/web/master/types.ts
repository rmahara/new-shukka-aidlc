// u3 の画面が、API（C8）とやり取りする値の型。10 進の値は文字（空欄は null）。
// 整数の項目（ビン番号・区分・桁・呼び強度など）だけが number で、計算には使わない。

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

export interface MixLine {
  readonly mixNumber: string;
  readonly binNumber: number;
  readonly ratio: string | null;
  readonly unitQuantity: string | null;
  readonly tableUnitQuantity: string | null;
}

export interface MixWithLines {
  readonly mix: Mix;
  readonly lines: readonly MixLine[];
}

/** 保存・反映に送る、ビン別の値 1 行。 */
export interface MixLineBody {
  readonly binNumber: number;
  readonly ratio: string | null;
  readonly unitQuantity: string | null;
  readonly tableUnitQuantity?: string | null;
}

export interface MixBody {
  readonly mixNumber: string;
  readonly mixName: string;
  readonly designStrength: number | null;
  readonly slump: number | null;
  readonly maxAggregateSize: number | null;
  readonly cementType: string;
  readonly volumeSurcharge: string;
  readonly fineAggregateRatio: string | null;
  readonly remarks: string;
  readonly lines: readonly MixLineBody[];
}

export interface ReflectValue {
  readonly tableUnitQuantities: readonly {
    readonly binNumber: number;
    readonly tableUnitQuantity: string | null;
  }[];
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

export interface Usage {
  readonly total: number;
  readonly byUsedBy: readonly { readonly usedBy: string; readonly count: number }[];
}

export const CATEGORY_NAMES: Readonly<Record<number, string>> = {
  1: 'セメント',
  2: '混和材',
  3: '水',
  4: '細骨材',
  5: '粗骨材',
  6: '混和剤',
};

export const MAX_BIN_NUMBER = 13;
