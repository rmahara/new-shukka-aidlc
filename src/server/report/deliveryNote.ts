import type { DeliveryNoteInput, MixTableValue } from '../../calc/index.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { DeliveryNote, MixTableCell } from '../../shared/report.ts';
import { formatSlipKey } from '../slip/index.ts';
import { formatJapaneseDate } from './display.ts';
import { ReportCalcProblem } from './errors.ts';
import { columnNameOf } from './labels.ts';
import { isKnownCategory } from './slipInputs.ts';
import type { DeliverySource, ReportMeasureParts } from './types.ts';
import type { U2Gateway } from './u2Gateway.ts';

// 納入書の組み立て（BR65.2〜BR65.4）。DB は読まない。

const FULL_WIDTH_SPACE = '　';
const FIXED_REMARK = '配合の種別: 標準配合';

/** 配合表の固定の 13 列（区分, 詰め順）。 */
const TABLE_COLUMNS: readonly (readonly [number, number])[] = [
  [1, 1],
  [2, 1],
  [2, 2],
  [3, 1],
  [4, 1],
  [4, 2],
  [4, 3],
  [5, 1],
  [5, 2],
  [5, 3],
  [6, 1],
  [6, 2],
  [6, 3],
];

function mixTableValuesOf(source: DeliverySource, mixNumber: string): MixTableValue[] {
  const mix = source.mixes.find((m) => m.mix.mixNumber.toLowerCase() === mixNumber.toLowerCase());
  const bins = new Map(source.bins.map((b) => [b.binNumber, b]));
  const values: MixTableValue[] = [];
  for (const line of mix?.lines ?? []) {
    const bin = bins.get(line.binNumber);
    if (line.tableUnitQuantity === null || bin === undefined) continue;
    if (!bin.isInUse || !isKnownCategory(bin.category)) continue;
    values.push({
      binNumber: line.binNumber,
      category: bin.category,
      tableUnitQuantity: line.tableUnitQuantity,
      decimalPlaces: bin.decimalPlaces,
    });
  }
  return values;
}

/** 配合マスタの整数の値を、そのまま文字にする（ない値は空の文字）。数値の計算はしない。 */
function textOf(value: number | null | undefined): string {
  return value === null || value === undefined ? '' : String(value);
}

function joinNames(company: string, factory: string): string {
  return [company, factory].filter((v) => v !== '').join(FULL_WIDTH_SPACE);
}

export interface DeliveryBuild {
  readonly result: Result<DeliveryNote>;
  readonly parts: ReportMeasureParts;
}

function parts(failed: readonly string[]): ReportMeasureParts {
  return {
    slipCount: 1,
    pageCount: failed.length === 0 ? 1 : null,
    warningCount: 0,
    printCriteria: null,
    failedSlips: [],
    failedFields: failed,
    omittedSlips: 0,
  };
}

function buildNote(source: DeliverySource, calc: U2Gateway): DeliveryNote {
  const { slip } = source;
  const mix = source.mixes.find(
    (m) => m.mix.mixNumber.toLowerCase() === slip.mixNumber.toLowerCase(),
  );
  const contract = source.contracts.find(
    (c) => c.contractCode.toLowerCase() === slip.contractCode.toLowerCase(),
  );
  const input: DeliveryNoteInput = {
    targetSlipKey: formatSlipKey(slip),
    slips: source.planSlips.map((s) => ({
      slipKey: formatSlipKey(s),
      quantity: s.quantity,
      departureTime: s.departureTime === '' ? null : s.departureTime,
      runningCount: s.slipNo,
    })),
    mixName: mix?.mix.mixName ?? null,
    mixTableValues: mixTableValuesOf(source, slip.mixNumber),
  };
  const items = calc.deliveryNote(input);
  const cells = new Map(items.mixTable.map((c) => [`${c.category}/${c.slot}`, c.displayText]));
  const mixTable: MixTableCell[] = TABLE_COLUMNS.map(([category, slot]) => ({
    columnName: columnNameOf(category, slot),
    valueText: cells.get(`${category}/${slot}`) ?? '',
  }));
  const ratio = mix?.mix.fineAggregateRatio ?? null;
  return {
    shipDate: slip.shipDate,
    shipNo: slip.shipNo,
    branchNo: slip.branchNo,
    slipNo: slip.slipNo,
    noText: String(slip.slipNo),
    deliveryDateText: formatJapaneseDate(slip.shipDate),
    addressee: `${contract?.contractorName ?? ''} 殿`,
    companyFactoryName: joinNames(source.company.companyName, source.company.factoryName),
    siteName: contract?.siteName ?? '',
    vehicleNumber: slip.vehicleNumber,
    departureTime: slip.departureTime,
    volumeText: calc.format(slip.quantity, 2, 'quantity'),
    cumulativeText: items.cumulativeQuantity ?? '',
    concreteTypeSymbol: items.concreteTypeSymbol,
    designStrengthText: textOf(mix?.mix.designStrength),
    slumpText: textOf(mix?.mix.slump),
    maxSizeText: textOf(mix?.mix.maxAggregateSize),
    cementTypeSymbol: items.cementTypeSymbol,
    mixTable,
    waterCementRatioText: items.waterCementRatio ?? '',
    waterBinderRatioText: items.waterBinderRatio ?? '',
    fineAggregateRatioText: ratio === null ? '' : calc.format(ratio, 1, 'fineAggregateRatio'),
    sludgeSolidRatioText: '',
    remarks: [FIXED_REMARK, mix?.mix.remarks ?? ''],
  };
}

export function buildDeliveryNote(source: DeliverySource, calc: U2Gateway): DeliveryBuild {
  try {
    return { result: ok(buildNote(source, calc)), parts: parts([]) };
  } catch (error: unknown) {
    if (!(error instanceof ReportCalcProblem)) throw error;
    const fields = [...new Set(error.problems.map((p) => p.field))];
    return {
      result: fail('invalid_input', '納入書を作れませんでした。', {
        details: { problems: fields },
      }),
      parts: parts(fields),
    };
  }
}
