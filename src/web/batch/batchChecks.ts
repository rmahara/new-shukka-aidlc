import type { FieldIssue } from '../master/clientChecks.ts';
import { isAggregate } from './batchLines.ts';
import type { BatchForm, BinInfo, LineForm, LineForms } from './types.ts';

// 画面で、送る前にその場で出す、欄ごとの誤り。最終の判断はサーバー側。文に入力の値は入れない。

export const NO_SLIP_MESSAGE =
  'この出荷日の出荷実績（伝票）がありません。先に「出荷実績」の画面で伝票を登録してください。';
export const NO_BATCH_MESSAGE = '動荷重がありません。伝票を選んで登録してください。';
export const NO_LINES_MESSAGE = '設定値と計量値を 1 ビン以上入力してください。';

const TIME_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/;
const VOLUME_PATTERN = /^[0-9]{1,2}(\.[0-9]{1,2})?$/;
const SURFACE_PATTERN = /^[0-9]{1,2}(\.[0-9])?$/;
const MAX_BATCH_NO = 99;
const MAX_DAILY_BATCH_COUNT = 999;

/** 入力の欄の名前（ビン番号の行の欄）。サーバーの誤りの `lines[i].x` を、この名前に直す。 */
export function lineField(binNumber: number, name: keyof LineForm): string {
  return `line-${binNumber}-${name}`;
}

function integerIssue(
  issues: FieldIssue[],
  field: string,
  label: string,
  text: string,
  max: number,
): void {
  const value = text.trim();
  if (value === '') {
    issues.push({ field, message: `${label}を入力してください。` });
  } else if (!/^[0-9]{1,4}$/.test(value) || Number.parseInt(value, 10) < 1) {
    issues.push({ field, message: `${label}は 1〜${max} の整数で入力してください。` });
  } else if (Number.parseInt(value, 10) > max) {
    issues.push({ field, message: `${label}は 1〜${max} の整数で入力してください。` });
  }
}

function isZero(text: string): boolean {
  return /^0+(\.0+)?$/.test(text);
}

function checkBatchFields(form: BatchForm, isUpdate: boolean): FieldIssue[] {
  const issues: FieldIssue[] = [];
  if (!isUpdate && form.slipId === '') {
    issues.push({ field: 'slipId', message: '伝票を選択してください。' });
  }
  if (!isUpdate) integerIssue(issues, 'batchNo', 'バッチ数', form.batchNo, MAX_BATCH_NO);
  integerIssue(
    issues,
    'dailyBatchCount',
    '当日累計バッチ数',
    form.dailyBatchCount,
    MAX_DAILY_BATCH_COUNT,
  );
  const time = form.weighTime.trim();
  if (time === '') issues.push({ field: 'weighTime', message: '計量時刻を入力してください。' });
  else if (!TIME_PATTERN.test(time)) {
    issues.push({
      field: 'weighTime',
      message: '計量時刻は HH:mm（00:00〜23:59）で入力してください。',
    });
  }
  const volume = form.batchVolume.trim();
  if (volume === '') issues.push({ field: 'batchVolume', message: '練量を入力してください。' });
  else if (!VOLUME_PATTERN.test(volume)) {
    issues.push({
      field: 'batchVolume',
      message: '練量は整数 2 桁、小数 2 桁以内の数値で入力してください。',
    });
  } else if (isZero(volume)) {
    issues.push({ field: 'batchVolume', message: '練量は 0 より大きい値を入力してください。' });
  }
  return issues;
}

function digitsPattern(places: number): RegExp {
  return places > 0 ? new RegExp(`^[0-9]{1,5}(\\.[0-9]{1,${places}})?$`) : /^[0-9]{1,5}$/;
}

function digitsMessage(name: string, places: number): string {
  const tail = places > 0 ? `整数 5 桁、小数 ${places} 桁以内` : '整数 5 桁';
  return `${name}は${tail}の数値で入力してください。`;
}

function checkValue(
  issues: FieldIssue[],
  bin: BinInfo,
  name: 'settingValue' | 'measuredValue',
  label: string,
  text: string,
  saved: string | undefined,
): void {
  // 修正で、保存済みと同じ値は、ビンの桁が変わったあとでも、そのまま通す（サーバーと同じ）。
  if (text === '' || text === saved) return;
  if (!digitsPattern(bin.decimalPlaces).test(text)) {
    issues.push({
      field: lineField(bin.binNumber, name),
      message: `${bin.materialName}の${digitsMessage(label, bin.decimalPlaces)}`,
    });
  }
}

function checkSurface(issues: FieldIssue[], bin: BinInfo, line: LineForm, hasPair: boolean): void {
  const text = line.surfaceWaterRate.trim();
  if (text === '') return;
  const field = lineField(bin.binNumber, 'surfaceWaterRate');
  if (!isAggregate(bin)) {
    issues.push({
      field,
      message: `${bin.materialName}は骨材ではないため、表面水率は入力できません。`,
    });
  } else if (!hasPair) {
    issues.push({
      field,
      message: `${bin.materialName}の表面水率を入れるときは、設定値と計量値も入力してください。`,
    });
  } else if (!SURFACE_PATTERN.test(text)) {
    issues.push({
      field,
      message: `${bin.materialName}の表面水率は整数 2 桁、小数 1 桁以内の数値で入力してください。`,
    });
  }
}

function checkLineRow(
  issues: FieldIssue[],
  bin: BinInfo,
  line: LineForm,
  saved: LineForm | undefined,
): boolean {
  const setting = line.settingValue.trim();
  const measured = line.measuredValue.trim();
  const surface = line.surfaceWaterRate.trim();
  if (setting === '' && measured === '' && surface === '') return false;
  if (setting === '' && measured === '' && surface !== '') {
    checkSurface(issues, bin, line, false);
    return false;
  }
  if (measured === '') {
    issues.push({
      field: lineField(bin.binNumber, 'measuredValue'),
      message: `${bin.materialName}の計量値を入力してください。`,
    });
  }
  if (setting === '') {
    issues.push({
      field: lineField(bin.binNumber, 'settingValue'),
      message: `${bin.materialName}の設定値を入力してください。`,
    });
  }
  checkValue(issues, bin, 'settingValue', '設定値', setting, saved?.settingValue);
  checkValue(issues, bin, 'measuredValue', '計量値', measured, saved?.measuredValue);
  checkSurface(issues, bin, line, setting !== '' && measured !== '');
  return setting !== '' && measured !== '';
}

/**
 * 送る前の、欄ごとの誤り（BR50.2・BR52.1〜BR52.4 のうち、画面で見られるもの）。
 * saved は、修正のとき、保存済みの明細（同じ値は桁を問わない）。
 */
export function checkBatch(
  form: BatchForm,
  bins: readonly BinInfo[],
  lines: LineForms,
  isUpdate: boolean,
  saved: LineForms = {},
): readonly FieldIssue[] {
  const issues = checkBatchFields(form, isUpdate);
  let filled = 0;
  for (const bin of bins) {
    const line = lines[bin.binNumber];
    if (line !== undefined && checkLineRow(issues, bin, line, saved[bin.binNumber])) filled += 1;
  }
  if (filled === 0 && !issues.some((i) => i.field.startsWith('line-'))) {
    issues.push({ field: 'lines', message: NO_LINES_MESSAGE });
  }
  return issues;
}

/** 1 行だけの検査（1 つの欄の入力で、その行だけを調べ直すときに使う。NFR9.19）。saved は、保存済みのその行。 */
export function checkLine(bin: BinInfo, line: LineForm, saved?: LineForm): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  checkLineRow(issues, bin, line, saved);
  return issues;
}
