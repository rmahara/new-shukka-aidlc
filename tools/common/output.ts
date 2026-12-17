import type { Problem, ToolError } from './errors.ts';
import type { Difference, ImportSummary, ReconcileSummary } from './summary.ts';

// 標準出力・標準エラーへ出すのは、この 1 ファイルだけ（NFR8.72）。
// 受け取る型は Problem・ImportSummary・ReconcileSummary（値を持たない型）と、固定の文の名前だけ。
// 自由な文字の引数を受ける関数は作らない。差の一覧だけが値を出す（printDifferences）。

/** 固定の文。値を含まない。確認・案内の文は、設計（security-design）の文のまま。 */
const NOTICES = {
  'confirm-missing':
    'この道具は、実在しない架空のデータだけを取り込みます。旧 DB の中身が架空であることを確かめたうえで、--confirmed-fictional を付けて実行してください。何も読まず、何も書いていません。',
  'ignore-unchecked': '無視の確認はしていない',
  'diff-warning': 'この出力には、実在のデータが含まれうる。コミットしない',
  'leftover-temp':
    '前回の一時のフォルダ（.u8-tmp-）が残っています。実データのコピーを含みうるので、確かめて、手で消してください（自動では消しません）。',
  unexpected: '想定外の失敗です。詳細は出しません（値を含みうるため）。',
  'pages-skipped': 'ページ分け: 正解データにページ情報がないため、比べていません。',
  'truth-self': '正解データの source が、許可された 3 つのどれでもありません。',
} as const;

export type NoticeId = keyof typeof NOTICES;

const USAGES = {
  'import-legacy': [
    '使い方: node tools/import-legacy/main.ts --legacy <旧 DB のコピー> --target <取り込み先> --confirmed-fictional [--expect-sample-counts]',
    '環境変数（引数が優先）: SHUKKA_LEGACY_DB・SHUKKA_IMPORT_TARGET',
    '旧 DB は読み取りだけです。架空のデータだけを取り込み、取り込み先は空でなければなりません。',
  ],
  reconcile: [
    '使い方: node tools/reconcile/main.ts --target <取り込み先> --truth <正解データ> [--truth-recheck <2 つ目の控え>] [--report <差の報告>] [--allow-partial]',
    '環境変数（引数が優先）: SHUKKA_IMPORT_TARGET・SHUKKA_TRUTH',
    '終了コード: 0 全件で差なし／1 差・欠落／2 使い方・場所／3 データ／4 想定外／5 一部だけ比べた',
  ],
} as const;

export type UsageId = keyof typeof USAGES;

const MAX_SHOWN_DIFFERENCES = 200;

export function printNotice(id: NoticeId): void {
  console.error(NOTICES[id]);
}

export function printUsage(id: UsageId): void {
  for (const line of USAGES[id]) console.log(line);
}

export function printLeftovers(count: number): void {
  console.error(NOTICES['leftover-temp']);
  console.error('残っているフォルダの数: ' + String(count));
}

function problemLine(problem: Problem): string {
  const where = problem.column === undefined ? problem.table : problem.table + '.' + problem.column;
  const key = problem.key === undefined ? '' : ' key=' + problem.key;
  return '  [' + problem.reason + '] ' + where + key;
}

/** 失敗の知らせ。固定の文と、問題（理由の種類・表・列・キー）だけ。 */
export function printFailure(error: ToolError): void {
  console.error(error.message);
  for (const problem of error.problems) console.error(problemLine(problem));
  if (error.omitted > 0) console.error('  ほか ' + String(error.omitted) + ' 件');
}

export function printImportSummary(summary: ImportSummary): void {
  console.log('取り込みが完了しました。');
  for (const t of summary.tables) {
    console.log(
      '  ' +
        t.legacy +
        ' ' +
        String(t.read) +
        ' 件 → ' +
        t.target +
        ' ' +
        String(t.written) +
        ' 件',
    );
  }
  for (const [column, count] of Object.entries(summary.paddedByColumn)) {
    console.log('  補正: ' + column + ' ' + String(count) + ' 件');
  }
  console.log('  経過時間: ' + String(summary.elapsedMs) + ' ms');
}

function coverageLine(summary: ReconcileSummary): string {
  if (summary.fullCoverage) return '全件を比べた（' + coverage(summary) + '）';
  return 'FR9.3 は未達。比べた ' + coverage(summary);
}

function coverage(summary: ReconcileSummary): string {
  return String(summary.slipsCompared) + ' / ' + String(summary.slipsInDb);
}

export function printReconcileSummary(summary: ReconcileSummary): void {
  // 先頭の固定の 1 行で、合格と区別する（N2）。
  console.log(coverageLine(summary));
  console.log(
    '比べた値: ' + String(summary.valuesCompared) + '（一致 ' + String(summary.matched) + '）',
  );
  console.log('差: ' + String(summary.differences));
  console.log('比べられなかった: ' + String(summary.notCompared));
  console.log('警告のある伝票: ' + String(summary.warningSlips));
  if (summary.partialSlips > 0) {
    console.log('項目は一部のみ（' + String(summary.partialSlips) + ' 伝票）');
  }
  if (summary.uncoveredDecimalPlaces.length > 0) {
    console.log('控えに含まれない小数桁: ' + summary.uncoveredDecimalPlaces.join(','));
  }
  if (summary.pageMatch !== undefined) {
    const p = summary.pageMatch;
    if (p.skipped) console.log(NOTICES['pages-skipped']);
    else
      console.log(
        'ページ分けの一致: exact-integer ' +
          String(p.exactInteger) +
          '・legacy-float32 ' +
          String(p.legacyFloat32),
      );
  }
  console.log('経過時間: ' + String(summary.elapsedMs) + ' ms');
}

function differenceLine(d: Difference): string {
  const key = [d.shipDate, String(d.shipNo), String(d.branchNo), String(d.slipNo)].join('/');
  const batch = d.batchNo === null ? '' : ' batch=' + String(d.batchNo);
  return (
    '  [' +
    d.kind +
    '] ' +
    key +
    ' ' +
    d.report +
    ' ' +
    d.item +
    batch +
    ' 期待=' +
    d.expected +
    ' 実測=' +
    d.actual
  );
}

/** 差の一覧の本文。先頭に注意の行。標準出力には 200 件まで。 */
export function differenceLines(differences: readonly Difference[]): string[] {
  return [NOTICES['diff-warning'], ...differences.map(differenceLine)];
}

export function printDifferences(differences: readonly Difference[]): void {
  if (differences.length === 0) return;
  const shown = differences.slice(0, MAX_SHOWN_DIFFERENCES);
  for (const line of differenceLines(shown)) console.log(line);
  const rest = differences.length - shown.length;
  if (rest > 0)
    console.log('  ほか ' + String(rest) + ' 件（総数 ' + String(differences.length) + '）');
}
