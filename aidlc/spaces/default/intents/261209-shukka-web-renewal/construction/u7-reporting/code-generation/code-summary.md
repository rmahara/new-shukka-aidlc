# u7-reporting コードの要約

## 作ったもの

帳票（単位量計量印字記録 S-5・納入書 S-5a）の、入力の検査・読み出し（u3〜u6 の口だけ。読み取りの取引の中）・列の割り当てと警告・行の組み立て（数値は u2 に頼む）・ページ分け（整数で比べる。`layout.fit` で旧システムの float32 の再現に切り替えられる）・2 つの GET（C8 の `/api/reports/*`）・表示と印刷（A4 縦・A5 横）。表・索引・見張り・口は持たない。

- 共有の型（`src/shared/report.ts`）: 帳票の中身の型（サーバー・画面・u8 の契約）。
- サーバー側（`src/server/report/`。28 ファイル）:
  - 純粋な部品: `decimal`（10 進の複製。`decimal.js` を読み込む唯一のファイル。`sumDecimals`・`roundFixed`）、`condition`（`parseUnitWeighingQuery`。欄ごとに誤りを集める）、`deliveryTarget`、`layout`・`rowBlocks`・`paginate`（整数の比べ方と `legacy-float32` の 2 方式）、`display`・`labels`・`rowSpecs`・`rows`・`header`・`warnings`・`slipInputs`（表示の桁・固定の文字・24 種の行・見出し・警告・u2 への入力）、`limits`・`errors`・`types`。
  - 読み出しと組み立て: `readTransaction`（`db` を使う唯一のファイル。読み取りの取引）、`sources`（4 つの口の呼び出し順・回数・上限の判定。失敗は空の値に変えない）、`u2Gateway`（`src/calc` を読み込む唯一のファイル）、`slipSheet`・`unitWeighing`・`deliveryNote`（組み立て）、`reportService`、`operationLog`（event `report.read`）。
  - 経路・組み立て: `routes`・`schemas`（C8 の 2 操作。ともに `auth: 'required'`）、`module`（`createReportModule`）、`index.ts`（公開の入口）。
- 画面側（`src/web/report/`。13 ファイル）: `UnitWeighingScreen`（S-5）・`ConditionForm`・`PreviewPane`・`UnitWeighingSheet`・`DeliveryNoteScreen`（S-5a）・`DeliveryNoteSheet`・`PaperPage`・`paper`（`@page` の定数。画面を開いているあいだだけ入れる）・`usePrintAll`（全ページを描いてから印刷）・`useUnitWeighing`・`reportChecks`（サーバーの文の複製）・`api.ts`・`report.css`。経路は `React.lazy` で分けた。新しい依存は入れていない。
- 画面の経路: `/reports/unit-weighing`（S-5。メニューの項目は `menuItems.ts` に最初からあった値のまま）、`/reports/delivery-note`（S-5a。出荷実績の「納入書」ボタンからだけ開く。メニューの項目なし）。

## 画面の主な動き

- S-5: 初期値（実績がある日の最小〜最大・保存済みの基準・「印字する」ON）は 2 つの読み出しで、失敗は独立に知らせ、既定の値で隠さない。管理者は先に基準を保存してから帳票を読み、一般の利用者は基準・差の桁を見るだけ（`readOnly`）で保存しない。欄の誤りと件数の上限の誤りは欄の下に出し、入力済みの内容は消さない。0 件は案内を出して前のプレビューを閉じる。失敗は「帳票を作れませんでした」と再試行。
- 表示は 1 ページだけを描く。前へ・次へ・「n / 全ページ」・拡大率（全体表示・50〜200%。サーバーへ読み直さない）・警告・不合格を文字と太字で示す。「印刷」は全ページを描いてから `window.print()` を呼び、`afterprint` で 1 ページに戻す。300 ページを超えると、準備に時間がかかる旨を出す。
- S-5a: 伝票のキーを検査して読み、A5 横 1 ページで表示する。伝票がなければサーバーの文（not_found）、失敗は「納入書を作れませんでした」と再試行、「出荷実績へ戻る」で `/slips` へ戻る。
- 数値はすべて、サーバーが返した固定桁の文字を並べるだけで、number に変換しない。`dangerouslySetInnerHTML` は使っていない。

## テスト

- u7 は 214 件（すべて成功。実測）: サーバー側 174 件（`npx vitest run tests/u7/server`。10 ファイル）、画面 30 件（`npx vitest run tests/u7/web`。3 ファイル）、時間のテスト 10 件（`npx vitest run --project timing tests/u7/timing`）。時間のテストは `tests/u7` の指定には含まれない（`timing` project に分かれている）。
- `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）が通る。全体 1615 件成功。カバレッジ: 全体の行 97.82%（下限 80%）、`src/server/report/` 行 96.93%、`src/web/report/` 行 94.84%。
- `npm audit`: 指摘 0 件。
- 時間の実測（目標の値は変えていない）: 36 伝票は平均 72 ミリ秒・応答 約 350KB（目標: 平均 1 秒・最大 2 秒・1MB）、500 伝票 × 4 バッチは平均 1117 ミリ秒・約 7.7MB、20 伝票 × 99 バッチは平均 824 ミリ秒・約 5.7MB（目標: 平均 8 秒・16MB）。
- `layout.fit` の 2 方式（`exact-integer` と `legacy-float32`）は、1 行のブロック 1〜200 と、バッチ 0〜99 × 基準あり・なしの全件で、ページ分けが一致した。

## 規則とテストの対応表（BR60〜BR66）

| 規則 | 主なテスト |
|---|---|
| BR60.1 ログインが必要・一般の利用者も使える | `tests/u7/server/api.test.ts`（「操作の共通」。「ログインが必要（401）。一般の利用者でも使える」） |
| BR60.2 読むだけ（何も書かない） | `api.test.ts`（「保存しない: …どの表の行数も変わらない」） |
| BR60.3 問い合わせの回数 | `queries.test.ts`（「単位量計量印字記録の問い合わせの回数」・「納入書の問い合わせの回数」）、`api.test.ts`（「作成の回数」） |
| BR60.4 1 件でも作れなければ全体を失敗にする | `unitWeighing.test.ts`（「作れない伝票」） |
| BR61.1 条件の検査・上限 | `condition.test.ts`（「parseUnitWeighingQuery」）、`webChecks.test.ts`（画面とサーバーの文の一致）、`queries.test.ts`（上限超え）、`unitWeighing.test.ts`（「上限」）、画面 `unitWeighing.test.tsx`（欄の誤り） |
| BR61.2 0 件は空の帳票 | `unitWeighing.test.ts`（「0 件の条件は、空の帳票」）、画面 `unitWeighing.test.tsx`（0 件の案内） |
| BR61.3・BR61.4 プレビュー・初期値 | 画面 `unitWeighing.test.tsx`（「S-5 プレビュー」・「S-5 初期値」） |
| BR62.1〜BR62.3 列の割り当て・警告 | `unitWeighing.test.ts`（「単位量計量印字記録」。列に入りきらないビン・未使用のビンの警告）、`display.test.ts`（「出さなかったビンの警告」） |
| BR63.1〜BR63.5 行の組み立て・桁・表示の文字 | `unitWeighing.test.ts`（順算・判定・逆算の行）、`display.test.ts`（「表示の文字」）、`rounding.test.ts`（「10 進の部品」） |
| BR64.1 ページ分け | `paginate.test.ts`（「paginateSlip（NFR7.48 の境界）」・「layout.fit の 2 方式の一致」）、`timing/performance.test.ts`（1000・1001 ページの境界） |
| BR64.2 印刷（用紙・全ページ） | 画面 `unitWeighing.test.tsx`（「S-5 表示」）、`deliveryNote.test.tsx`（用紙 A5 横・印刷） |
| BR65.1〜BR65.4 納入書 | `api.test.ts`（「納入書」。項目・累計・配合表 13 列）、`condition.test.ts`（「parseDeliveryTarget」）、画面 `deliveryNote.test.tsx` |
| BR66.1〜BR66.3 画面の状態 | 画面 `unitWeighing.test.tsx`・`deliveryNote.test.tsx`（状態表のとおりの各状態） |

## 受け入れ基準（AC）とテストの対応

| AC | テスト |
|---|---|
| AC6.1.1 | 画面 `unitWeighing.test.tsx`、`condition.test.ts`、`unitWeighing.test.ts` |
| AC6.1.2 | `unitWeighing.test.ts`、`display.test.ts` |
| AC6.1.3・AC6.1.4・AC6.1.5 | `unitWeighing.test.ts`、`display.test.ts` |
| AC6.1.6 | 画面 `unitWeighing.test.tsx` |
| AC6.1.7 | `paginate.test.ts`、`timing/performance.test.ts`、画面 `unitWeighing.test.tsx` |
| AC6.2.1〜AC6.2.4 | `api.test.ts`（「納入書」）、`timing/performance.test.ts`（同じ予定 200 件・201 件） |
| AC6.2.5 | 画面 `deliveryNote.test.tsx` |

## u1・u5 などへの追加の一覧

- `src/server/logger.ts`（伏せる項目に 13 の名前: `addressee`・`companyFactoryName`・`valueText`・`cells`・`rows`・`header`・`mixTable` と、基準の `cementThreshold` ほか 6 つ）。
- `src/server/app.ts`（`AppDeps` に `report?: ReportModule`・`registerReportRoutes`）・`src/server/main.ts`（`createReportModule` を u6 の登録のあとに作り、`buildApp` に渡す。`BUILT_IN_UNITS`・見張りの登録・起動の確認・`reasonOf` は変えていない。`REPORT_UNIT` は作らない）。
- `eslint.config.js`（`src/server/report/**` の number への変換の禁止、`src/web/report/**` の `dangerouslySetInnerHTML` の禁止、`tests/u7` の node・browser の区画）。
- `vitest.config.ts`（u7 のテストの入口と、`src/server/report/**`・`src/web/report/**` の行 80% の下限。時間のテスト。NFR6.8）、`tsconfig.server.json`・`tsconfig.web.json`（u7 の各フォルダ）。
- `src/web/App.tsx`（`/reports/unit-weighing`・`/reports/delivery-note` の経路。`React.lazy`）。
- `src/web/slip/deliveryNote.ts`（説明のコメントだけ。コードは変えていない）。
- **既存テスト 1 件の期待を直した**（計画の前提どおり）: `tests/u5/web/slips.test.tsx` の「納入書の経路へ…移る」の題名と期待を、未定義の経路の画面から、納入書の画面（`delivery-note-screen`）に直した。あわせて `tests/u5/web/support.tsx` の `slipFake` に、`GET /api/reports/delivery-note` の最小の応答を足した。`npm run check` で全体を通して、ほかの u1〜u6 のテストが変わらず通ることを確かめた。
- 変えていないもの: `src/server/db/schema.ts`、`src/server/master/`、`src/server/plan/`、`src/server/slip/`、`src/server/batch/`、`src/calc/`、`src/web/screens/menuItems.ts`、`README.md`、`package.json`。

## 設計からの逸脱

1. バッチ行の見出し（「ﾊﾞｯﾁ」）は、2 行目以降を空にしている。旧システムはページの先頭でも見出しを出すので、その点は近似。
2. 全ページ 1000・1001 の境界は、既定の紙面では届かない（バッチ 2000 件の上限で、最大 800 ページ前後）。このため、時間のテストで `hooks.layout` に小さな紙面を渡して確かめた。
3. 画面の検査の文とサーバーの文の突き合わせのテストは、`tests/u7/server/webChecks.test.ts` に置いた（`tests/u7/web/` に置くと、web の tsconfig に fastify の型が混ざって型の検査が落ちるため）。計画の `tests/u7/web/` の指定からの変更。
4. 警告・失敗の行頭の文は、u5 と同じ書き方にそろえた。BR62.3 の文面の細部は、実装での判断。
5. テストファイルは、計画の細かい分け（`sources`・`consistency`・`failure`・`readOnly`・`logging`・`structure`・`schemaShape` など）を、`api.test.ts`・`queries.test.ts`・`unitWeighing.test.ts` などにまとめた。件数は 214（計画は約 200）。

## 実行していないテスト・未確認のこと

- ブラウザでの手の確認は、この段階では行っていない（Build and Test で行う）: 紙面の見た目・位置（NFR3.12）、Chrome・Edge の印刷プレビューの用紙・ページ数（NFR3.11）、印刷の実機、表示までの時間（NFR9.20 の 10 秒・NFR9.23・NFR9.25）、100・300・1000 ページの印刷の準備。手順は `unit-test-instructions.md`。
- 旧アプリのサンプルとの全件の突き合わせは u8 で行う。
- 遅い帳票（5 秒超）の warn 記録（NFR8.66）のテストは、レビュー 1 回目のあとに足した（`tests/u7/server/unitWeighing.test.ts`「遅い帳票の記録（NFR8.66）」）。同時の操作（NFR7.43）の専用のテストも持たない（同期に作る設計）。
- 別の接続が書くときの扱い（NFR2.14）は、アプリを止めて行う使い方の前提で、専用のテストはない。
- 組み立ての時間は、サンプルの規模の実測が 36 伝票で平均 72 ミリ秒、上限の規模が平均 1.1 秒で、目標に余裕がある。

## レビュー 1 回目のあとの変更

- 逆算の結果に該当のバッチがないときは、空の値にせず、固定の文の想定外の失敗にする（`slipSheet.ts`）。
- 納入書の画面は、伝票のキーが変わったら、前の納入書を出さず「作成中」に戻る。
- 遅い帳票の警告の記録（5 秒超）のテストを足した（`tests/u7/server/unitWeighing.test.ts`）。
- テストは 218 件、`npm run check` 通過（全体の行 97.83%、`server/report` 行 96.94%、`web/report` 行 94.91%）。
- バッチ行の見出しを 2 行目以降で空にする近似は、数値・行・ページ分けを変えないので許容し、手の確認で見る。

## テストの追加（Loop-back 2）

- 経緯: Build and Test で、AC2.4.2・AC2.4.4（納入書・単位量計量印字記録の会社名・工場名の印字）を確かめるテストがどのユニットにもなく、未確認（テスト不足）になった。u3 は「印字は u7」としていたが、u7 の追跡に入っていなかった。
- 足したテスト: `tests/u7/server/companyName.test.ts`（新規、11 件。名前はすべて架空）。納入書の `companyFactoryName` は、空でないものを全角の空白でつなぐ。単位量計量印字記録の `companyName` は会社名のみ。

| AC | 確かめたこと | テスト |
|---|---|---|
| AC2.4.2 | 会社名を変更して登録すると、変更後の名前が印字される。変更前の値は出ない。未設定は空 | `companyName.test.ts` |
| AC2.4.4 | 両方ある・会社名だけ・工場名だけ・両方空（空欄）。空白だけの工場名、50 文字、前後の空白、全角・記号・HTML 記号、複数伝票 | `companyName.test.ts` |

- 結果: 期待と実装は一致し、不具合はなかった。`tests/u7` は 15 ファイル・229 件（218 件＋11 件）すべて成功。`npm run check` 終了コード 0。時間のテスト 10 件通過。
- 実装（`src/`）・既存テストの期待・目標は変えていない。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`・`traceability.json`、`nfr-requirements/*.md`、`nfr-design/*.md`。
- `inception/contract-design/contract-summary.md`（C2〜C6・C8・C10）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- `code-generation/code-generation-plan.md`・`unit-test-instructions.md`、u6 の `code-generation/code-summary.md`（書き方の手本）。
- `team.md`（develop ブランチ、test-after、行 80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。
- テストの件数・カバレッジ・`npm audit` は、実行した結果（`npx vitest run tests/u7/server`・`tests/u7/web`、`npx vitest run --project timing tests/u7/timing`、`npm run check`、`npm audit`）。変更したファイルの一覧は、ファイルの更新時刻と `git status` で確かめた（`source-manifest.json`）。

## Assumptions & Open Questions

- None.

## 実データの確認

テストの値は、架空の値（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` と、手で決めた数）だけ。実在の取引先名・単価・車両の番号・配合の実績は入れていない。コミットはしていない。
