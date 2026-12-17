import type { ReportRowKind } from '../../shared/report.ts';

// 24 種の行の決まり（機能設計の行の一覧。見出し・単位・桁・バッチごとか）。表示の桁と、丸める道具の表（reliability-design §4）。
//  - asIs: u2 が固定桁で返した文字を、そのまま使う（丸め直さない）
//  - format: u2 の formatDecimal（桁 0〜4）
//  - round: u7 の表示用の丸め（桁 0〜5。u2 が丸めない値で返すもの）

export type CellTool = 'asIs' | 'format' | 'round';
/** `keta` はそのビンの小数桁、`keta1` はその +1。数字は固定の桁。 */
export type CellDigits = 'keta' | 'keta1' | number;

export interface RowSpec {
  readonly kind: ReportRowKind;
  /** 見出し（記号つき）。容積割増つきの見出しは、`surcharge` が真のとき rows.ts が組み立てる。 */
  readonly label: string;
  readonly unit: string;
  readonly batch: boolean;
  /** 見出しの右に「(練量m3)」を添える行（j・q）。 */
  readonly neri: boolean;
  readonly merged: boolean;
  readonly digits: CellDigits;
  readonly tool: CellTool;
  readonly surcharge: boolean;
}

const KG_M3 = 'kg/m3';
const KG = 'kg';

function spec(
  kind: ReportRowKind,
  label: string,
  unit: string,
  digits: CellDigits,
  tool: CellTool,
  options: Partial<Pick<RowSpec, 'batch' | 'neri' | 'merged' | 'surcharge'>> = {},
): RowSpec {
  return {
    kind,
    label,
    unit,
    digits,
    tool,
    batch: options.batch ?? false,
    neri: options.neri ?? false,
    merged: options.merged ?? false,
    surcharge: options.surcharge ?? false,
  };
}

const B = { batch: true } as const;

/** 上から順（順算 → 判定 → 逆算）。基準の行（criterion）は、printCriteria が OFF なら作らない。 */
export const ROW_SPECS: readonly RowSpec[] = [
  spec('planValue', 'c 配合計画値〔単位量〕', KG_M3, 'keta', 'format'),
  spec('instructionValue', 'd 出荷指示配合値', KG_M3, 'keta', 'format'),
  spec('volumeGuaranteed', 'e 容積保証', KG_M3, 4, 'format', { ...B, surcharge: true }),
  spec('rounded', 'f 丸め', KG_M3, 'keta', 'asIs', B),
  spec('surfaceWaterRate', 'g 表面水補正（%）', '%', 1, 'format', B),
  spec('surfaceWaterCorrectionValue', 'h 表面水補正値', KG_M3, 4, 'format', B),
  spec('surfaceWaterCorrected', 'i 表面水補正', KG_M3, 4, 'format', B),
  spec('capacityChanged', 'j 容量変更', KG, 4, 'format', { ...B, neri: true }),
  spec('settingValue', 'k 設定値', KG, 'keta', 'asIs', B),
  spec('settingUnitQuantity', 'm 設定値単位量', KG_M3, 'keta1', 'round', B),
  spec('targetUnitQuantity', '設定値の単位量〔A〕', KG_M3, 'keta1', 'asIs', { merged: true }),
  spec('measuredValue', 'n 計量値', KG, 'keta', 'format', B),
  spec('measuredTotal', 'p 運搬車1台分計量値計', KG, 'keta', 'format'),
  spec('averageUnitQuantity', '運搬車1台平均単位量〔B〕', KG_M3, 'keta1', 'asIs', { merged: true }),
  spec('difference', '差（B－A）÷A×100', '', 'keta', 'asIs', { merged: true }),
  spec('criterion', '合否判定基準', '', 'keta', 'asIs', { merged: true }),
  spec('verdict', '合否判定', '', 'keta', 'asIs', { merged: true }),
  spec('backCapacityChanged', 'q 容量変更', KG_M3, 4, 'format', { ...B, neri: true }),
  spec('backSurfaceWaterCorrectionValue', 'r 表面水補正値', KG_M3, 4, 'format', B),
  spec('backSurfaceWaterCorrected', 's 表面水補正', KG_M3, 4, 'format', B),
  spec('backRounded', 't 丸め', KG_M3, 'keta', 'asIs', B),
  spec('backVolumeGuaranteed', 'u 容積保証', KG_M3, 4, 'format', { ...B, surcharge: true }),
  spec('backRoundedGuaranteed', 'v 丸め', KG_M3, 'keta', 'asIs', B),
  spec('backMixValue', 'w 逆算した配合値〔単位量〕', KG_M3, 'keta', 'asIs'),
];
