import type { HeaderItem, ReportColumn } from '../../shared/report.ts';
import type { ColumnPlacement } from '../../calc/index.ts';
import type { Bin } from '../master/index.ts';
import { formatSlashDate, shipNoText } from './display.ts';
import { columnNameOf } from './labels.ts';
import type { SlipContext } from './slipInputs.ts';
import type { U2Gateway } from './u2Gateway.ts';

// ヘッダー 4 行 12 項目（BR63.5。項目名は旧システムのまま・空白を含む）と、帳票の列（BR62.2）。文字の操作だけ。

/** 列見出しの 1 段目は区分名＋丸数字（詰め順）、2 段目はビン記号。placements は、区分・詰め順の並び。 */
export function buildColumns(
  placements: readonly ColumnPlacement[],
  bins: ReadonlyMap<number, Bin>,
): ReportColumn[] {
  return placements.map((p) => ({
    binNumber: p.binNumber,
    category: p.category,
    slot: p.slot,
    columnName: columnNameOf(p.category, p.slot),
    binSymbol: bins.get(p.binNumber)?.binSymbol ?? '',
    decimalPlaces: bins.get(p.binNumber)?.decimalPlaces ?? 0,
  }));
}

function item(
  name: string,
  row: number,
  left: number,
  right: number,
  valueText: string,
): HeaderItem {
  return { name, row, left, right, valueText };
}

export function buildHeader(ctx: SlipContext, calc: U2Gateway): HeaderItem[] {
  const { slip, mix, contract } = ctx;
  const surcharge =
    mix === undefined ? '' : calc.format(mix.mix.volumeSurcharge, 3, 'volumeSurcharge');
  return [
    item('出荷日付', 0, 0, 0.25, formatSlashDate(slip.shipDate)),
    item('施工者名', 0, 0.25, 0.75, contract?.contractorName ?? ''),
    item('配合番号', 0, 0.75, 1, slip.mixNumber),
    item('出荷No', 1, 0, 0.25, shipNoText(slip.shipNo, slip.branchNo)),
    item('現 場 名', 1, 0.25, 0.75, contract?.siteName ?? ''),
    item('呼 び 方', 1, 0.75, 1, mix?.mix.mixName ?? ''),
    item('伝票No', 2, 0, 0.25, String(slip.slipNo)),
    item('車    番', 2, 0.25, 0.5, slip.vehicleNumber),
    item('製 造 量', 2, 0.5, 0.75, calc.format(slip.quantity, 2, 'quantity')),
    item('容積割増', 2, 0.75, 1, surcharge),
    item('発 時 刻', 3, 0.25, 0.5, slip.departureTime),
    item('時    刻', 3, 0.5, 1, ctx.batches.map((b) => b.batch.weighTime).join('  ')),
  ];
}
