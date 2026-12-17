import type { ReportRowKind } from '../../../src/shared/report.ts';

/** 行の並び（バッチ数 B・基準の行の有無）。BR63.1〜BR63.3 の順。 */
export function kindsFor(batches: number, printCriteria: boolean): ReportRowKind[] {
  const each = (kind: ReportRowKind): ReportRowKind[] =>
    Array.from({ length: batches }, () => kind);
  return [
    'planValue',
    'instructionValue',
    ...each('volumeGuaranteed'),
    ...each('rounded'),
    ...each('surfaceWaterRate'),
    ...each('surfaceWaterCorrectionValue'),
    ...each('surfaceWaterCorrected'),
    ...each('capacityChanged'),
    ...each('settingValue'),
    ...each('settingUnitQuantity'),
    'targetUnitQuantity',
    ...each('measuredValue'),
    'measuredTotal',
    'averageUnitQuantity',
    'difference',
    ...(printCriteria ? (['criterion'] as const) : []),
    'verdict',
    ...each('backCapacityChanged'),
    ...each('backSurfaceWaterCorrectionValue'),
    ...each('backSurfaceWaterCorrected'),
    ...each('backRounded'),
    ...each('backVolumeGuaranteed'),
    ...each('backRoundedGuaranteed'),
    'backMixValue',
  ];
}
