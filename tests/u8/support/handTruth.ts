import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Truth } from '../../../tools/reconcile/truthSchema.ts';

// 手で計算した正解データ（架空）。値は、tests/u8/support/legacyDb.ts の入力から、手で出した。新システムの出力を写していない。
//   - 納入書: 車番・数量は入力そのまま。出発時刻 09:00。数量 4.5 は小数 2 桁で `4.50`。
//     水セメント比 = 165.5 / 300 × 100 = 55.17 → `55.2`。配合表は、配合量の入力そのまま（桁は、ビンの小数桁 0〜4）。
//   - 単位量計量: 計画値は配合量そのまま。計量値は動荷重の計量値そのまま（ビンの小数桁に固定）。
//     計量値の計（バッチ 1 + 2）: 676+674=1350、372.0+372.5=744.5、1802.00+1799.00=3601.00、
//     2251.000+2250.000=4501.000、7.1000+7.3000=14.4000。

export const SMALL_KEY = { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1 } as const;

export function smallTruth(): Truth {
  return {
    version: 1,
    source: 'legacy-manual',
    declared: { deliveryNotes: 1, unitWeighingSlips: 1, unitWeighingRows: 4 },
    deliveryNotes: [
      {
        key: { ...SMALL_KEY },
        items: {
          addressee: 'テスト施工 殿',
          vehicleNumber: 'テスト車1',
          departureTime: '09:00',
          volumeText: '4.50',
          waterCementRatioText: '55.2',
          'mixTable.セメント': '300',
          'mixTable.水': '165.5',
          'mixTable.粗骨材①': '1000.250',
        },
      },
    ],
    unitWeighing: [
      {
        key: { ...SMALL_KEY },
        decimalPlaces: [0, 1, 2, 3, 4],
        rows: [
          {
            kind: 'planValue',
            batchNo: null,
            cells: ['300', '165.5', '800.00', '1000.250', '3.2000'],
          },
          {
            kind: 'measuredValue',
            batchNo: 1,
            cells: ['676', '372.0', '1802.00', '2251.000', '7.1000'],
          },
          {
            kind: 'measuredValue',
            batchNo: 2,
            cells: ['674', '372.5', '1799.00', '2250.000', '7.3000'],
          },
          {
            kind: 'measuredTotal',
            batchNo: null,
            cells: ['1350', '744.5', '3601.00', '4501.000', '14.4000'],
          },
        ],
        sumChecks: [{ rowKind: 'measuredValue', totalKind: 'measuredTotal' }],
      },
    ],
  };
}

/**
 * 納入書だけの、全項目（complete: true）の正解データ。値のある項目を、すべて控えた。
 * 入力から手で出せるもの: 車番・数量・出発時刻・配合量・得意先名・現場名・会社名・強度・スランプ・粗骨材の最大寸法・細骨材率・水セメント比（165.5/300×100=55.17→55.2）。
 * 備考の 1 行目は、配合の種別の既定の文（「標準配合」）で、旧システムの文を、控えとして写した。
 */
export function completeSmallTruth(): Truth {
  const base = smallTruth();
  return {
    ...base,
    declared: { deliveryNotes: 1, unitWeighingSlips: 0, unitWeighingRows: 0 },
    deliveryNotes: [
      {
        key: { ...SMALL_KEY },
        complete: true,
        items: {
          noText: '1',
          deliveryDateText: '2026年12月1日',
          addressee: 'テスト施工 殿',
          companyFactoryName: 'テスト会社　テスト工場',
          siteName: 'テスト現場',
          vehicleNumber: 'テスト車1',
          departureTime: '09:00',
          volumeText: '4.50',
          cumulativeText: '4.50',
          concreteTypeSymbol: 'テスト配合',
          designStrengthText: '24',
          slumpText: '18',
          maxSizeText: '20',
          waterCementRatioText: '55.2',
          fineAggregateRatioText: '45.0',
          'mixTable.セメント': '300',
          'mixTable.水': '165.5',
          'mixTable.細骨材①': '800.00',
          'mixTable.粗骨材①': '1000.250',
          'mixTable.混和剤①': '3.2000',
          'remarks.1': '配合の種別: 標準配合',
        },
      },
    ],
    unitWeighing: [],
  };
}

export function writeTruth(dir: string, truth: unknown, name = 'truth.json'): string {
  const path = join(dir, name);
  writeFileSync(path, JSON.stringify(truth), 'utf8');
  return path;
}

/** 36 伝票の見本（legacyDb.ts の sampleShape）の i 番目（0 始まり）の伝票のキーと車番。入力の規則から手で出す。 */
export function sampleSlip(i: number): {
  key: Truth['deliveryNotes'][number]['key'];
  vehicle: string;
} {
  const dates = ['2026-12-01', '2026-12-02', '2026-12-03'];
  const planIndex = i % 15;
  return {
    key: {
      shipDate: dates[Math.floor(planIndex / 5)] ?? '',
      shipNo: (planIndex % 5) + 1,
      branchNo: 1,
      slipNo: Math.floor(i / 15) + 1,
    },
    vehicle: 'テスト車' + String(i + 1),
  };
}

/** 見本の先頭 count 伝票の、車番だけの納入書の正解データ。 */
export function sampleVehicleTruth(count: number): Truth {
  const slips = Array.from({ length: count }, (_, i) => sampleSlip(i));
  return {
    version: 1,
    source: 'legacy-manual',
    declared: { deliveryNotes: count, unitWeighingSlips: 0, unitWeighingRows: 0 },
    deliveryNotes: slips.map((s) => ({ key: s.key, items: { vehicleNumber: s.vehicle } })),
    unitWeighing: [],
  };
}
