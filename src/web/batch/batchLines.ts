import type {
  BatchDetailValue,
  BatchForm,
  BatchKey,
  BatchRow,
  BinInfo,
  LineBody,
  LineForm,
  LineForms,
  SlipChoice,
  SlipKey,
} from './types.ts';

// 明細の入力の状態（ビン番号ごと）と、番号・キーの小さな関数。数の計算はしない（文字のまま扱う）。

export const EMPTY_LINE: LineForm = { settingValue: '', measuredValue: '', surfaceWaterRate: '' };

/** 骨材（区分 4 細骨材・5 粗骨材）か。表面水率を入れられるのは骨材だけ。 */
export function isAggregate(bin: BinInfo): boolean {
  return bin.category === 4 || bin.category === 5;
}

/** 新規入力の明細（全ビンが空）。 */
export function blankLines(bins: readonly BinInfo[]): LineForms {
  return Object.fromEntries(bins.map((b) => [b.binNumber, EMPTY_LINE]));
}

/** 保存済みのバッチの明細を、入力の状態にする（登録のないビンは空）。 */
export function linesFromDetail(detail: BatchDetailValue): LineForms {
  const blank = blankLines(detail.bins);
  const saved = Object.fromEntries(
    detail.lines.map((l) => [
      l.binNumber,
      {
        settingValue: l.settingValue,
        measuredValue: l.measuredValue,
        surfaceWaterRate: l.surfaceWaterRate ?? '',
      },
    ]),
  );
  return { ...blank, ...saved };
}

/** 送る明細: 全ビンを、ビンの順に送る（サーバーの誤りの添字と、ビンの並びが 1 対 1 になる）。 */
export function lineBodies(bins: readonly BinInfo[], lines: LineForms): readonly LineBody[] {
  return bins.map((bin) => {
    const line = lines[bin.binNumber] ?? EMPTY_LINE;
    return {
      binNumber: bin.binNumber,
      settingValue: line.settingValue.trim(),
      measuredValue: line.measuredValue.trim(),
      surfaceWaterRate: line.surfaceWaterRate.trim(),
    };
  });
}

/**
 * 小数桁にそろえて 0 を足す（文字の操作だけ。例 `1.5` を 2 桁なら `1.50`）。
 * 桁より多い・数の形でない文字は、そのまま返す（誤りはその場の検査とサーバーが示す）。
 */
export function padDecimal(text: string, places: number): string {
  const value = text.trim();
  if (places <= 0 || !/^[0-9]+(\.[0-9]*)?$/.test(value)) return value;
  const [integer = '', fraction = ''] = value.split('.');
  if (fraction.length > places) return value;
  return `${integer}.${fraction.padEnd(places, '0')}`;
}

export function slipIdOf(key: {
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}): string {
  return `${key.shipNo}-${key.branchNo}-${key.slipNo}`;
}

/** 出荷No 3 桁・枝番 2 桁の表記（例 `001-01`）。 */
export function numbersText(key: { readonly shipNo: number; readonly branchNo: number }): string {
  return `${String(key.shipNo).padStart(3, '0')}-${String(key.branchNo).padStart(2, '0')}`;
}

export function keyOf(row: BatchKey): BatchKey {
  const { shipDate, shipNo, branchNo, slipNo, batchNo } = row;
  return { shipDate, shipNo, branchNo, slipNo, batchNo };
}

export function sameKey(a: BatchKey, b: BatchKey): boolean {
  return (
    a.shipDate === b.shipDate &&
    a.shipNo === b.shipNo &&
    a.branchNo === b.branchNo &&
    a.slipNo === b.slipNo &&
    a.batchNo === b.batchNo
  );
}

export function rowId(key: BatchKey): string {
  return `${key.shipDate}-${key.shipNo}-${key.branchNo}-${key.slipNo}-${key.batchNo}`;
}

export function findSlip(slips: readonly SlipChoice[], slipId: string): SlipChoice | undefined {
  return slips.find((s) => slipIdOf(s) === slipId);
}

export function slipKeyOf(choice: SlipChoice): SlipKey {
  const { shipDate, shipNo, branchNo, slipNo } = choice;
  return { shipDate, shipNo, branchNo, slipNo };
}

function numberText(value: number | null): string {
  return value === null ? '' : String(value);
}

/** 新規入力の既定: 最初の伝票と、番号の初期値（利用者が変えられる。BR51.1）。 */
export function blankForm(
  slips: readonly SlipChoice[],
  nextDailyBatchCount: number | null,
): BatchForm {
  const first = slips[0];
  return {
    slipId: first === undefined ? '' : slipIdOf(first),
    batchNo: first === undefined ? '' : numberText(first.nextBatchNo),
    dailyBatchCount: numberText(nextDailyBatchCount),
    weighTime: '',
    batchVolume: '',
  };
}

/** 一覧の行から、読み取りの欄に出す文。 */
export function formFromDetail(detail: BatchDetailValue): BatchForm {
  const { batch } = detail;
  return {
    slipId: slipIdOf(batch),
    batchNo: String(batch.batchNo),
    dailyBatchCount: String(batch.dailyBatchCount),
    weighTime: batch.weighTime,
    batchVolume: batch.batchVolume,
  };
}

export function rowLabel(row: BatchRow): string {
  return `${numbersText(row)} 伝票No ${row.slipNo} バッチ数 ${row.batchNo}`;
}

/** 確認の文に出す、伝票の表記（旧システムの Hyoji: 出荷No 001-01 の伝票No N）。 */
function slipText(key: {
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
}): string {
  return `出荷No ${numbersText(key)} の伝票No ${key.slipNo}`;
}

/** 登録・更新の確認の文（旧システムの文。計量値などの入力値は含めない）。key が null なら追加。 */
export function saveText(
  form: BatchForm,
  key: BatchKey | null,
  slips: readonly SlipChoice[],
): string {
  const batch = `バッチ数 ${form.batchNo}（当日累計 ${form.dailyBatchCount}）`;
  if (key !== null) return `${slipText(key)} の${batch}を更新します。よろしいですか？`;
  const slip = findSlip(slips, form.slipId);
  return slip === undefined
    ? `${batch}を追加します。よろしいですか？`
    : `${slipText(slip)} に${batch}を追加します。よろしいですか？`;
}

export function deleteText(key: BatchKey): string {
  return `${slipText(key)} のバッチ数 ${key.batchNo} のバッチを削除します。よろしいですか？`;
}
