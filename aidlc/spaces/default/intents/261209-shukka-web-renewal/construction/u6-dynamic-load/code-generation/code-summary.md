# u6-dynamic-load コードの要約

## 作ったもの

動荷重（バッチと、バッチのビン別の明細）の、保存・検査（バッチ単位・明細の行）・当日累計バッチ数とバッチ数の重複の防止・明細の入れ替え・削除・下流への参照（C6 `listBatchesOfSlips`）・u3 のビンの口と u5 の伝票の口への見張りの登録と、画面 S-4 動荷重。

- サーバー側（`src/server/batch/`。20 ファイル）:
  - ストア（`batchStore`: 固定の SQL と準備した文の使い回し。一覧・1 件・重複の検査 2 つ・最大の 2 つ・挿入・`UPDATE`・削除・伝票ごとのバッチの数え。`lineStore`: バッチごとの明細・挿入・バッチごとに消す・ビンごとの数え）、行値 `IN` の入れ物（`keyTupleQuery`: u5 の入れ物と同じ作りの 4 列版。500 件ずつ。u4・u5 は変えていない）、キー（`batchKey`）、宛先の検査（`batchTarget`）、制約の違反の変換（`batchTransaction`: `batchWriteTransaction`。一意・主キー違反は duplicate〔field なし〕のまま返し、外部キー違反だけを conflict にする。CHECK・NOT NULL の違反は unexpected のまま）。
  - 検査（`validateBatchInput`: BR50.2。`validateBatchLines`: BR52.1〜BR52.4。`lineContext`: 明細の検査に要るビンの区分・小数桁と宛先の既存の明細を集める）、サービス（`batchService`: 登録・修正・削除。1 つの取引の中で、伝票の確認 → 重複の検査 → 保存 → 明細の入れ替え。権限は確認しない。`hooks`〔`afterChecks`・`afterBatchWrite`・`beforeLineWrite`〕）。
  - 参照（`reference`: C6 の `listBatchesOfSlips`。`screenReader`: 画面の読み出し `listForScreen`・`getBatch`）、見張り（`guards`: u3 の口の `Bin` と u5 の口の伝票。`registerBatchGuards`）、記録（`operationLog`: event `batch.write`。操作・キー・結果・時間だけ）。
  - 経路（`routes`・`schemas`・`limits`: C8 の 5 操作。すべて `auth: 'required'`。本文の上限 64KB・明細 13 行まで）、組み立て（`module`: `createBatchModule`）、公開の入口（`index.ts`。`DYNAMIC_LOAD_UNIT` を含む）、型（`types`）。
- 表: `src/server/db/schema.ts` に `batches`（主キー (出荷日, 出荷No, 枝番, 伝票No, バッチ数)・一意 (出荷日, 当日累計バッチ数)・CHECK・伝票への外部キー〔RESTRICT〕）、`batch_lines`（主キー・バッチへの外部キー〔CASCADE〕・ビンへの外部キー〔RESTRICT〕・CHECK）、索引 `idx_batch_lines_bin_number`。練量・設定値・計量値・表面水率は文字で保存し、CHECK は `CAST` を使わない。書式の CHECK 用の小さな部品 `decimalCheck` を同じファイルに足した。
- 画面側（`src/web/batch/`。11 ファイル）: `BatchesScreen`（S-4）・`BatchFields`（バッチ単位の欄）・`BatchLinesTable`（明細の表。行ごとに `React.memo`。横にスクロールできる枠）・`BatchList`（幅に応じて表とカード）、`useBatchData`（表示日・一覧・候補）、`useBatchEditor`（登録・修正・削除の流れ）、`batchChecks`（欄ごとの検査 `checkLine`・`checkBatch`）、`batchLines`（`padDecimal`・行の状態）、`api.ts`、`types.ts`、`batch.css`。経路は `React.lazy` で分けた。新しい部品ライブラリは入れていない。
- 画面の経路: `/batches`（メニューの項目 `batches` は `menuItems.ts` に最初からあった値のまま。変更なし）。

## 画面の主な動き

- 表示する出荷日は、候補の選択と、自由に打てる日付の入力の両方で切り替える（実在する日付・2000〜2099 年。入力途中は読み出さない）。
- 一覧の状態（読み込み中・0 件・その日に伝票がない文と新規入力できないこと・失敗と再読み込み）。開いたとき・日を変えたとき・削除したとき・`not_found` のとき・再読み込みのときは、その日の先頭のバッチ（計量時刻が一番早いもの）を選ぶ。なければ新規入力にする。
- 行の選択で入力欄に出し、伝票・バッチ数は読み取りだけにする。修正できるのは当日累計バッチ数・計量時刻・練量・明細。
- 明細の表: ビンの小数桁にそろえて表示する（保存した桁が多いときはその桁）。表面水率の欄は、骨材の行にだけ描画する。Enter で右の欄へ・行末で次の行の先頭へ移る（共通の `onEnterMoveKeyDown`）。1 つの欄の入力では、誤りのある行だけを調べ直す（NFR9.19）。
- 登録・修正の確認の既定は「はい」、削除の確認の既定は「いいえ」。欄ごと・行ごとの誤りは文字と枠で出し、入力済みの内容は消さない。field のない duplicate は、画面全体の誤りとして出す。
- S-4 は、ほかの画面へのリンクを持たない。一般の利用者も、登録・修正・削除ができる（ログインは必要）。
- 設定値・計量値・表面水率・練量は文字のまま扱い、number に変換しない。`dangerouslySetInnerHTML` は使っていない。

## テスト

- u6 は 272 件（すべて成功。`npx vitest run tests/u6` と、時間のテストの別実行で実測）: サーバー側 225 件（表 14・ストア 13・検査 23・サービス 22・参照 11・見張り 9・同時の登録 7・API 16・起動 4・記録 4・禁止の規則 6 のテストの本数〔`it.each` で展開される分を除く〕。`npx vitest run tests/u6/server`）、画面 40 件（`tests/u6/web/`。`npx vitest run tests/u6/web`）、時間のテスト 7 件（`tests/u6/timing/`。`npx vitest run --project timing tests/u6/timing`）。時間のテストは `tests/u6` の指定（`timing` project に分かれている）には含まれず、上の 225・40 は時間のテストを除いた件数。
- `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）が通る。全体 1408 件成功。カバレッジ: 全体の行 98.15%（下限 80%）、`src/server/batch/` 行 100%、`src/web/batch/` 行 95.32%。
- `npm audit`: 指摘 0 件。
- 時間のテスト 7 件は成功（伝票 5 万件・バッチ 20 万件・明細 200 万行で、画面の読み出し 3 通り〔NFR9.14〕・C6 の 3 つの規模〔NFR9.15〕・見張りの数え〔NFR9.17〕・書き込み〔NFR9.18〕。実行した SQL に表の全件の走査がないこと）。目標の値は変えていない。
- u5 の画面テスト 1 本が、全体実行のカバレッジの負荷で 1 度だけ時間切れで失敗したが、再実行で通った。u5 のテストは変えていない。u6 の画面テストには、読み込みを待つ負荷を減らすため `beforeAll` で先読みを入れた。
- u2 の時間のテストは、`npx vitest run --project timing` 全体では、別プロセスの CPU の影響で落ちることがある（u3〜u5 の報告と同じ既知の件）。確かめたのは u6 の時間のテスト 7 件。u2 のコード・テストは変えていない。

## 規則とテストの対応表（BR50〜BR55）

| 規則 | 主なテスト |
|---|---|
| BR50.1 一般の利用者も使える（ログインは必要） | `tests/u6/server/api.test.ts`（「5 操作が、一般の Session で成功する」・「ログインなしは 401」） |
| BR50.2 バッチ単位の検査 | `validation.test.ts`（「バッチ単位の検査（BR50.2）」）、画面 `batches.test.tsx`・`batchChecks.test.ts` |
| BR50.3 伝票は登録済みのもの | `batchService.test.ts`（「登録」。伝票がなければ conflict・宛先の伝票のキーだけを使う） |
| BR51.1 バッチ数の初期値・重複 | `batchService.test.ts`（「番号の初期値と欠番」）、`reference.test.ts`（初期値・上限を超えると空） |
| BR51.2 当日累計バッチ数の初期値・重複 | `batchService.test.ts`（同上。修正では自分を数えない）、`reference.test.ts` |
| BR51.3 欠番を詰めない | `batchService.test.ts`（「番号の初期値と欠番」） |
| BR51.4 取引の中で重複を検査 | `batchService.test.ts`（途中の失敗で何も残らない）、`concurrency.test.ts`（第 2 の接続の BUSY・入れ子の登録・制約への裏付け）、`schema.test.ts`（主キー・一意）、`stores.test.ts`（制約違反の変換） |
| BR52.1 明細の行（使用中 + 登録済み） | `validation.test.ts`（「明細の行（BR52.1）」） |
| BR52.2 設定値と計量値は対 | `validation.test.ts`（「設定値と計量値の対（BR52.2）」） |
| BR52.3 値の桁・保存済みの値は丸めない | `validation.test.ts`（「値の桁（BR52.3）」） |
| BR52.4 表面水率は骨材だけ | `validation.test.ts`（「表面水率は骨材だけ（BR52.4）」）、画面 `batches.test.tsx` |
| BR52.5 修正は明細の入れ替え | `batchService.test.ts`（「修正（BR52.5）」） |
| BR53.1 削除は制限なし | `batchService.test.ts`（「削除（BR53.1）」）、`schema.test.ts`（明細が一緒に消える） |
| BR53.2 ビンを数える見張り | `guard.test.ts`（「ビンの見張り（u3 の口の Bin）」。u3 のビンの削除が in_use・読めないキーは 0 件）、`startup.test.ts` |
| BR53.3 バッチを数える見張り | `guard.test.ts`（「伝票の見張り（u5 の口）」。u5 の伝票の削除が in_use）、`startup.test.ts` |
| BR54.1 一覧の並び・表示日の既定 | `reference.test.ts`（「画面の読み出し（BR54.1・BR54.2）」。問い合わせの回数） |
| BR54.2 伝票がない日は新規入力できない | `reference.test.ts`（伝票の選択肢）、画面 `batches.test.tsx`（案内の文） |
| BR54.3 登録・修正・削除のあとの動き | 画面 `batches.test.tsx`（「登録」「修正・削除」） |
| BR54.4 明細の表 | 画面 `batches.test.tsx`（「明細の表と選択」）、`batchChecks.test.ts`（`padDecimal`） |
| BR55.1 バッチの読み出し（C6） | `reference.test.ts`（「C6 listBatchesOfSlips」。境界の回数・並び・読めないキー・文字のままの値） |

## 受け入れ基準（AC）とテストの対応

| AC | テスト |
|---|---|
| AC5.1.1 | `batchService.test.ts`、`validation.test.ts`、`api.test.ts`、画面 `batches.test.tsx` |
| AC5.1.2・AC5.1.3 | `validation.test.ts`、画面 `batches.test.tsx` |
| AC5.1.4 | `batchService.test.ts`、画面 `batches.test.tsx` |
| AC5.1.5 | `concurrency.test.ts`、`batchService.test.ts` |
| AC5.2.1 | `reference.test.ts`、画面 `batches.test.tsx` |
| AC5.2.2・AC5.2.4 | 画面 `batches.test.tsx`（伝票がない日の案内・バッチがない日は空で見るだけ） |
| AC5.2.3 | `batchService.test.ts`、`guard.test.ts`、画面 `batches.test.tsx` |

## u1・u3・u4・u5 への追加の一覧

- `src/server/db/schema.ts`（`batches`・`batch_lines`・`idx_batch_lines_bin_number`。`CREATE ... IF NOT EXISTS`。`decimalCheck`）。
- `src/server/logger.ts`（伏せる項目に `settingValue`・`measuredValue`・`surfaceWaterRate`・`batchVolume`・`weighTime`・`lines`）。
- `src/server/app.ts`（`AppDeps` に `batch?: BatchModule`・`registerBatchRoutes`）・`src/server/main.ts`（`createBatchModule`・既定の起動のとき `registerBatchGuards` を u5 の登録のあと・確認の前に・組み込みの一覧に `DYNAMIC_LOAD_UNIT`。`BUILT_IN_UNITS` は空のまま。`reasonOf` は変えていない）。
- `eslint.config.js`（`src/server/batch/**` の number への変換の禁止、`src/web/batch/**` の `dangerouslySetInnerHTML` の禁止、`tests/u6` の node・browser の区画）。
- `vitest.config.ts`（u6 のテストの入口と、`src/server/batch/**`・`src/web/batch/**` の行 80% の下限。時間のテストの入口。NFR6.7）、`tsconfig.server.json`・`tsconfig.web.json`（u6 の各フォルダ）。
- `src/web/App.tsx`（`/batches` の経路。`React.lazy`）。`src/web/screens/menuItems.ts` は変更なし。
- **既存テスト 3 件の期待の値だけを、u6 の組み込みに合わせて直した**（計画の前提どおり）:
  1. `tests/u1/server/database.test.ts`: 表の一覧に `batch_lines`・`batches` を `bins` の前に足した（コメントの表の数も直した）。
  2. `tests/u4/server/guard.test.ts`: 起動のテストの `kinds` の `Bin: ['u4']` を `['u4', 'u6']` にした。
  3. `tests/u5/server/guard.test.ts`: 起動のテストの `slip-port-check` の `registrants` を `['u6']` にした。
  - Step 1 の検索（`/batches`・`menu-item-batches`・`DYNAMIC_LOAD`・`u6`・`batch_lines` ほか）で、ほかの既存テストへの影響は見つからなかった。`npm run check` で全体を通して、u1〜u5 のテストが変わらず通ることを確かめた。
- 変えていないもの: `src/server/master/`（`BUILT_IN_UNITS`・`EXPECTED_REGISTRANTS`・入口を含む）、`src/server/slip/`、`src/server/plan/`、`src/server/db/decimalCodec.ts`、`README.md`、`src/web/screens/menuItems.ts`。

## 設計からの逸脱

1. ビンの読み出しは `listBins(false)`（全ビンを 1 回の問い合わせ）で行い、使用中かどうかは読んだ結果から分ける。そのため、画面の一覧の問い合わせは 7 回以内、バッチ 1 件の読み出しは 3 回（設計は 4 回以内。回数は設計の上限の内側）。
2. 入れ子の登録（`afterChecks` から同じ番号を登録）では、外側の挿入が主キー違反になり、field なしの duplicate として全体が戻る（計画の「外側が field つきの duplicate」を実態に直し、`unit-test-instructions.md` もそれに合わせた。何も変わらず、片方だけが保存されることは同じ）。
3. バッチ単位の検査に失敗しても、明細の検査を読み取りだけで行い、誤りをまとめて返す（保存はしない）。
4. 明細の CHECK は、数字と小数点だけ・桁数・計量時刻の範囲・練量が 0 でないこと・ビン番号の範囲まで。先頭の 0 の扱い（`007` → `7`）は、アプリの検査・正規化だけで行い、保存先の CHECK には入れていない（`GLOB`・`length` で書ける範囲に留めた。NFR1.11 の確かめ方は、その範囲で行った）。
5. 画面: 行の検査 `checkLine` は、欄の入力のとき誤りのある行だけを調べ直す（NFR9.19）。Enter の移動は共通の `onEnterMoveKeyDown`。`useRowSelection` は使わず、u5 の `SlipList` と同じ独自のキー操作にした。
6. 選んだバッチが一覧から消えたとき・開いたとき・日を変えたとき・削除したとき・`not_found` のとき・再読み込みのときは、その日の先頭のバッチを選ぶ。なければ新規入力にする。
7. `tests/u6/support/` は、`explain`・`queryCounter` を複製せず、u4 のものを import している。

## 実行していないテスト・未確認のこと

- 旧アプリの数値との突き合わせ・動荷重 536 行（66 バッチ）の取り込みは u8 で行う。帳票での表示・順算・逆算は u7 の仕事（u6 では、C6 が保存した 10 進の文字のまま返すことだけを確かめた）。
- ブラウザでの目視（360px と 1024px の幅での横スクロール・13 行の明細をキーボードで続けて入力して遅れがないこと）は、この段階では行っていない。画面のテスト（jsdom）で、文字とアイコンの状態の表示・Tab・Enter・矢印・幅に応じた表とカード・明細の枠を確かめた。
- バックアップ（NFR7.41）は、README の 1 行（u3 で書いたもの）がそのまま当てはまるため、README を変えていない。専用のテストはない。
- 行値 `IN` の入れ物が u4・u5・u6 の 3 か所に同じ作りで並ぶ。共通の場所へ集める整理は、挙動を変えない作業で u4・u5 を触るため、行っていない（依頼者の判断に任せる）。

## レビュー 1 回目のあとの変更

- バッチが 1 件もない日は、設計（S-4 の状態表）どおり「入力欄は空で見るだけ」にした。「新規入力に戻す」を押すと、初期値入りの新規入力になる。伝票のない日の案内は、そのとき出す（常時表示はやめた）。
- ビンなどの読み出しの失敗は、空の一覧にせず、想定外の失敗として扱う（`src/server/batch/readValue.ts`）。
- 登録・修正・削除の確認の文を、旧システムの文（出荷No・伝票No・バッチ数・当日累計入り）に合わせた。入力値は含めない。
- 起動の検出テストの題を実際の中身に直し、main.ts の既定の一覧に u6 と u5 の定数が入っていることを確かめるテストを足した。
- テストは 275 件（サーバー 226・画面 42・時間 7）、`npm run check` 通過（1411 件成功。全体の行 98.16%、`server/batch` 行 100%、`web/batch` 行 95.47%）。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`・`traceability.json`、`nfr-requirements/*.md`、`nfr-design/*.md`。
- `inception/contract-design/contract-summary.md`（C0・C1・C3・C5・C6・C7・C8・C9・C10）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- `code-generation/code-generation-plan.md`・`unit-test-instructions.md`、u5 の `code-generation/code-summary.md`（書き方の手本）。
- `team.md`（develop ブランチ、test-after、行 80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。
- テストの件数・カバレッジ・`npm audit` は、実行した結果（`npx vitest run tests/u6`・`tests/u6/server`・`tests/u6/web`、`npx vitest run --project timing tests/u6/timing`、`npm run check`、`npm audit`）。変更したファイルの一覧は、ファイルの更新時刻と内容の検索で確かめた（`source-manifest.json`）。

## Assumptions & Open Questions

- None.

## 実データの確認

テストの値は、架空の値（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` と、手で決めた数）だけ。実在の取引先名・単価・車両の番号・配合の実績は入れていない。コミットはしていない。
