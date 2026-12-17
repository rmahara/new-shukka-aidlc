// u7（帳票）の「帳票の中身」の型。サーバー・画面・突き合わせ（u8）の契約（entities.md）。
// 数値は、すべて表示用の文字（固定桁。空欄は空の文字）。例外は、レイアウトの数値（rowScale・ヘッダーの位置）だけ。

/** 単位量計量印字記録のタイトル。2 ページ目以降（伝票の中）は「（つづき）」を付ける（BR63.5・BR64.1）。 */
export const UNIT_WEIGHING_TITLE = '単位量計量印字記録';
export const TITLE_CONTINUED = '（つづき）';
/** 納入書のタイトル（BR65.2）。 */
export const DELIVERY_NOTE_TITLE = 'レディーミクストコンクリート納入書';

/** 画面が、警告の下に出す先頭の説明文（旧システムの文のまま。BR62.3）。 */
export const WARNING_INTRO =
  '動荷重に値があるのに帳票に出していないビンがあります。そのビンの値は、計・〔A〕〔B〕・判定にも入れていません。';

/** 帳票の印字行の種類（24 種。見出しの記号 c〜w は BR63.1〜BR63.3 の表）。 */
export type ReportRowKind =
  | 'planValue'
  | 'instructionValue'
  | 'volumeGuaranteed'
  | 'rounded'
  | 'surfaceWaterRate'
  | 'surfaceWaterCorrectionValue'
  | 'surfaceWaterCorrected'
  | 'capacityChanged'
  | 'settingValue'
  | 'settingUnitQuantity'
  | 'targetUnitQuantity'
  | 'measuredValue'
  | 'measuredTotal'
  | 'averageUnitQuantity'
  | 'difference'
  | 'criterion'
  | 'verdict'
  | 'backCapacityChanged'
  | 'backSurfaceWaterCorrectionValue'
  | 'backSurfaceWaterCorrected'
  | 'backRounded'
  | 'backVolumeGuaranteed'
  | 'backRoundedGuaranteed'
  | 'backMixValue';

export interface ReportColumn {
  readonly binNumber: number;
  /** 1 セメント・2 混和材・3 水・4 細骨材・5 粗骨材・6 混和剤。 */
  readonly category: number;
  readonly slot: number;
  /** 列見出しの 1 段目（区分名＋丸数字）。 */
  readonly columnName: string;
  /** 列見出しの 2 段目（ビン記号）。 */
  readonly binSymbol: string;
  readonly decimalPlaces: number;
}

export interface ReportRow {
  readonly kind: ReportRowKind;
  readonly label: string;
  readonly subLabel: string;
  readonly unit: string;
  readonly batchNo: number | null;
  /** columns と同じ長さ。空欄は空の文字。 */
  readonly cells: readonly string[];
  /** 骨材の列を区分ごとに結合する行なら true。 */
  readonly merged: boolean;
  /** 合否の行で「不合格」の列の位置。 */
  readonly failedCells: readonly number[];
}

export interface HeaderItem {
  readonly name: string;
  readonly row: number;
  /** 紙面の幅に対する割合（レイアウトの数値）。 */
  readonly left: number;
  readonly right: number;
  readonly valueText: string;
}

export interface ReportPage {
  /** 印刷全体の通し番号（P. n）。 */
  readonly pageNo: number;
  readonly pageInSlip: number;
  readonly rowFrom: number;
  readonly rowTo: number;
  /** レイアウトの数値（比べには使わない）。 */
  readonly rowScale: number;
  readonly showFormula: boolean;
}

export interface SlipSheet {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
  readonly header: readonly HeaderItem[];
  readonly columns: readonly ReportColumn[];
  readonly batchTimes: readonly string[];
  readonly rows: readonly ReportRow[];
  readonly pages: readonly ReportPage[];
}

/** 帳票に出さなかったビンの警告の 1 行（行頭に伝票を示す文を付けた文）。 */
export type ReportWarning = string;

export interface UnitWeighingReport {
  readonly shipDateFrom: string;
  readonly shipDateTo: string;
  readonly shipNoFrom: string;
  readonly shipNoTo: string;
  readonly printCriteria: boolean;
  readonly differenceDigits: number;
  readonly companyName: string;
  readonly formulaLines: readonly string[];
  readonly slips: readonly SlipSheet[];
  readonly slipCount: number;
  readonly pageCount: number;
  readonly warnings: readonly ReportWarning[];
}

export interface MixTableCell {
  readonly columnName: string;
  readonly valueText: string;
}

export interface DeliveryNote {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
  readonly noText: string;
  readonly deliveryDateText: string;
  readonly addressee: string;
  readonly companyFactoryName: string;
  readonly siteName: string;
  readonly vehicleNumber: string;
  readonly departureTime: string;
  readonly volumeText: string;
  readonly cumulativeText: string;
  readonly concreteTypeSymbol: string;
  readonly designStrengthText: string;
  readonly slumpText: string;
  readonly maxSizeText: string;
  readonly cementTypeSymbol: string;
  /** 配合表 13 列（セメント・混和材①②・水・細骨材①②③・粗骨材①②③・混和剤①②③）。 */
  readonly mixTable: readonly MixTableCell[];
  readonly waterCementRatioText: string;
  readonly waterBinderRatioText: string;
  readonly fineAggregateRatioText: string;
  readonly sludgeSolidRatioText: string;
  /** 備考 2 行。 */
  readonly remarks: readonly string[];
}
