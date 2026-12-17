import { ME_ADMIN, ME_USER, failBody, okBody } from '../../u1/web/fetchMock.ts';
import { fakeServer, renderAt, resetFetch } from '../../u3/web/support.tsx';
import type { Routes } from '../../u3/web/support.tsx';
import type { DeliveryNote, UnitWeighingReport } from '../../../src/shared/report.ts';

export { ME_ADMIN, ME_USER, failBody, okBody, fakeServer, renderAt, resetFetch };
export type { Routes };

// テストの値は、架空のものだけ（NFR5.5）。

export const CRITERIA = {
  cementThreshold: '1.5',
  admixtureThreshold: '0',
  waterThreshold: '0',
  fineAggregateThreshold: '2',
  coarseAggregateThreshold: '0',
  chemicalThreshold: '0',
  differenceDigits: 1,
};

export const UNIT_URL =
  '/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2026-12-05&printCriteria=true';

/** 小さな帳票: 2 伝票・合計 3 ページ（1 伝票目が 2 ページ）。不合格の列が 1 つ。 */
export function sampleReport(overrides: Partial<UnitWeighingReport> = {}): UnitWeighingReport {
  const columns = [
    {
      binNumber: 3,
      category: 4,
      slot: 1,
      columnName: '細骨材①',
      binSymbol: 'S1',
      decimalPlaces: 0,
    },
  ];
  const row = (kind: string, label: string, cells: string[], extra = {}) => ({
    kind,
    label,
    subLabel: '',
    unit: 'kg/m3',
    batchNo: null,
    cells,
    merged: false,
    failedCells: [] as number[],
    ...extra,
  });
  const rows = [
    row('planValue', 'c 配合計画値〔単位量〕', ['337']),
    row('instructionValue', 'd 出荷指示配合値', ['337']),
    row('verdict', '合否判定', ['不合格'], { merged: true, unit: '', failedCells: [0] }),
  ];
  const header = [
    { name: '出荷日付', row: 0, left: 0, right: 0.25, valueText: '2026/12/01' },
    { name: '施工者名', row: 0, left: 0.25, right: 0.75, valueText: 'テスト施工' },
  ];
  const sheet = (slipNo: number, pages: unknown[]) => ({
    shipDate: '2026-12-01',
    shipNo: 1,
    branchNo: 1,
    slipNo,
    header,
    columns,
    batchTimes: ['08:30'],
    rows,
    pages,
  });
  const page = (pageNo: number, pageInSlip: number, rowFrom: number, rowTo: number) => ({
    pageNo,
    pageInSlip,
    rowFrom,
    rowTo,
    rowScale: 1,
    showFormula: pageInSlip === 1,
  });
  return {
    shipDateFrom: '2026-12-01',
    shipDateTo: '2026-12-05',
    shipNoFrom: '',
    shipNoTo: '',
    printCriteria: true,
    differenceDigits: 1,
    companyName: 'テスト株式会社',
    formulaLines: [
      'c 配合計画値：配合情報の単位量',
      'd 出荷指示配合値：出荷予定の指示（ない材料は c）',
    ],
    slips: [sheet(1, [page(1, 1, 0, 1), page(2, 2, 2, 2)]), sheet(2, [page(3, 1, 0, 2)])] as never,
    slipCount: 2,
    pageCount: 3,
    warnings: [],
    ...overrides,
  };
}

export function sampleNote(overrides: Partial<DeliveryNote> = {}): DeliveryNote {
  return {
    shipDate: '2026-12-01',
    shipNo: 1,
    branchNo: 1,
    slipNo: 2,
    noText: '2',
    deliveryDateText: '2026年12月1日',
    addressee: 'テスト施工 殿',
    companyFactoryName: 'テスト株式会社　テスト工場',
    siteName: 'テスト現場',
    vehicleNumber: 'TEST-01',
    departureTime: '08:30',
    volumeText: '4.00',
    cumulativeText: '7.50',
    concreteTypeSymbol: '普通',
    designStrengthText: '21',
    slumpText: '15',
    maxSizeText: '20',
    cementTypeSymbol: 'N',
    mixTable: [
      { columnName: 'セメント', valueText: '300' },
      { columnName: '水', valueText: '160.0' },
    ],
    waterCementRatioText: '53.3',
    waterBinderRatioText: '53.3',
    fineAggregateRatioText: '45.5',
    sludgeSolidRatioText: '',
    remarks: ['配合の種別: 標準配合', 'テスト備考'],
    ...overrides,
  };
}

export const NOTE_URL = '/api/reports/delivery-note/2026-12-01/1/1/2';
export const NOTE_PATH = '/reports/delivery-note?shipDate=2026-12-01&shipNo=1&branchNo=1&slipNo=2';
