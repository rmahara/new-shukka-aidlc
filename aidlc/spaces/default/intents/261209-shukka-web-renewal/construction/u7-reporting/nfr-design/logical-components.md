# 論理部品 — u7-reporting

元になった資料: `performance-design.md`・`security-design.md`・`scalability-design.md`・`reliability-design.md`・`observability-design.md`、`nfr-requirements/tech-stack-decisions.md`（T47〜T54）、`functional-design/{entities,functional-spec,rules}.md`、u6 の `logical-components.md`、実装（`src/server/{main,app,logger}.ts`・`src/server/db/database.ts`・`src/server/{master,plan,slip,batch}/reference.ts`・`src/calc/index.ts`・`src/web/{App.tsx,slip/deliveryNote.ts,frame/*}`・`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`tsconfig.web.json`）。

u7 は、表・索引・採番・書き込み・口（ポート）・削除の見張りを持たない。持つのは、読み出しの順序・組み立て・ページ分け・2 つの GET・2 つの画面だけ。他ユニットの口（C3〜C6）と u2 の公開関数を呼ぶ。

## 1. 部品の一覧

サーバー（`src/server/report/`）:

| 部品（ファイル） | 責務 | 主な依存 |
|---|---|---|
| `index.ts`（入口） | 公開: `registerReportRoutes`・`REPORT_OPERATIONS`・`createReportModule`・`ReportModule`・型。`BUILT_IN_UNITS` に登録しない | module・routes |
| `module.ts` | `createReportModule(db, readers, hooks?)`。`ReportModule = { reports: ReportService, now }`。`readers` は 4 つの口の狭い `Pick<>`（差し替え用） | service |
| `reportService.ts` | 検査済みの入力 → 読み出し → 組み立て → `ReportOutcome`（`Result` ＋ `ReportMeasure`）。業務の失敗は `Result`、想定外は例外 | sources・unitWeighing・deliveryNote・limits |
| `readTransaction.ts` | `readInSnapshot(db, work)`。`db` を使う唯一の場所（`db.transaction`。`BEGIN` の遅延の取引） | `Db` |
| `sources.ts` | 4 つの口の呼び出し順（`performance-design.md` §2）。結果を plain な `ReportSource` にまとめる。上限（a）（b）・納入書の 200 件を判定。`afterRead` のフック | readers・limits |
| `condition.ts` | 単位量計量印字記録の query の検査（`parseUnitWeighingQuery`。純粋） | `isValidShipDate`・`digitsToInt`（u4 の入口） |
| `deliveryTarget.ts` | 納入書の宛先の検査（`parseDeliveryTarget`。`parseSlipKey`） | u5 の入口 |
| `limits.ts` | 定数: 500・2000・1000・200・32・5000・100・5。上限の誤りの文 | |
| `u2Gateway.ts` | `src/calc/index.ts` を読み込む唯一のファイル。`Calculator` と段階つきの包み（problems → `ReportCalcProblem`、例外 → `ReportStageError`）。`hooks.calc` で差し替え | `src/calc` |
| `decimal.ts` | `decimal.js` を読み込む唯一のファイル。`D` の複製・`sumDecimals`・`roundFixed` | `decimal.js` |
| `display.ts` | 行ごとの桁の決まり・差と基準の表記・日付の文字操作 | u2Gateway・decimal |
| `slipInputs.ts` | 伝票 → u2 の入力（ビンの候補・指示値の選び方・表面水率・バッチ順）とビンごとの合計 | decimal |
| `columns.ts` | 候補のビン → `assignColumns` → `ReportColumn` の並び | u2Gateway |
| `rowSpecs.ts`・`rows.ts` | 24 種の行（見出し・単位・桁の決まりの表）と行の組み立て | display・labels |
| `warnings.ts` | 3 種の警告（ビンマスタにない・使用中でない・列に入りきらない） | |
| `header.ts` | 題名・12 項目のヘッダー・`yyyy/MM/dd`。文字の操作だけ | display |
| `labels.ts` | 計算式 22 行・固定の文字 | |
| `rowBlocks.ts` | `blocksOf(rows)` | |
| `layout.ts`・`paginate.ts` | 整数（1/10 単位）の定数と `paginateSlip(blocks, layout)`（純粋） | |
| `slipSheet.ts` | 1 伝票の組み立て（`buildSlipSheet`）。`ReportCalcProblem` を投げる | 上の部品 |
| `unitWeighing.ts` | `buildUnitWeighingReport(source, criteria, printCriteria)`。伝票を回し、失敗を集め（先頭 5 件）、`pageNo` を振り、全ページ数の上限を判定 | slipSheet・paginate |
| `deliveryNote.ts` | `buildDeliveryNote(source)`。`computeDeliveryNoteItems` を 1 回。13 列の `mixTable` を（区分・スロット）で置く | u2Gateway |
| `errors.ts` | `ReportStageError`・`ReportReadError`・`ReportCalcProblem`。固定の文・`cause` なし | |
| `operationLog.ts` | `withReportLog`（`observability-design.md`） | `safeError`（u3 の入口） |
| `schemas.ts` | 2 つの操作の `responses`（`resultOf(z.unknown())`）。形の確認用の完全な Zod は `tests/` に置く | u1 の `schemas` |
| `routes.ts` | 2 つの `RouteDef`（`auth: 'required'`・タグ `u7-reporting`）。query は `request.query` を手で渡す（u5・u6 と同じ） | condition・service |
| `types.ts` | サーバー内の型（`ReportSource`・`ReportMeasure`・`ReportOutcome`・`UnitWeighingCondition`） | |

共有の型（`src/shared/report.ts`。新規ファイルのみ）: 帳票の中身の 7 つの型（`UnitWeighingReport`・`SlipSheet`・`ReportColumn`・`ReportRow`・`ReportPage`・`ReportWarning`・`DeliveryNote`）。サーバー・画面・u8 の契約。画面側に同じ型を重ねて持たない。

画面（`src/web/report/`）:

| 部品 | 責務 |
|---|---|
| `UnitWeighingScreen`（S-5） | 条件の欄・プレビュー・警告・ページ送り・拡大率・印刷 |
| `DeliveryNoteScreen`（S-5a） | 宛先の検査・取得・プレビュー・印刷 |
| `ConditionForm` | 出荷日・出荷No・基準 6 つ・差の桁・「印字する」。Enter の移動は u1 の `onEnterMoveKeyDown`。一般の利用者の基準の欄は `readOnly` |
| `PreviewPane` | 拡大率・前へ・次へ・「n / 全ページ」・印刷。横スクロールの枠 |
| `WarningList` | 警告（`role="status"`・`no-print`） |
| `PaperPage`・`UnitWeighingSheet`・`DeliveryNoteSheet` | A4 縦（209.5 × 296.5 mm）・A5 横（209.5 × 147.5 mm）の紙面。`box-sizing: border-box`・最後以外に `break-after: page`。表示中の 1 ページだけを描く（`React.memo`） |
| `paper.ts` | `@page` の定数の文字（2 種）。画面を開いている間だけ `<style>` に入れる |
| `usePrintAll` | 印刷の押下で全ページを描き、描画後に `window.print()`。`afterprint` と戻りで 1 ページに戻す。300 ページ超の前置きの文 |
| `reportChecks.ts` | プレビュー押下時の入力の検査（サーバーの文の複製。u5・u6 の前例。web とサーバーの文を比べるテストあり） |
| `api.ts` | 帳票 2 つの取得と、`GET/PUT /api/settings/report-criteria`。`listSlipDates`（u5）と `deliveryNoteTarget`・`DELIVERY_NOTE_PATH`（u5 の `deliveryNote.ts`）は再利用し、重ねて定義しない |

## 2. 依存の向きと公開関数

```mermaid
flowchart TD
  routes[routes.ts] --> cond[condition / deliveryTarget]
  routes --> log[operationLog]
  routes --> svc[reportService]
  svc --> src[sources]
  svc --> build[unitWeighing / deliveryNote]
  src --> rt[readTransaction]
  src --> ports[(C3 C4 C5 C6 の口)]
  build --> sheet[slipSheet]
  sheet --> pag[paginate]
  sheet --> gw[u2Gateway]
  sheet --> dec[decimal]
  gw --> calc[(src/calc)]
```

テキストの形: 入口（routes）→ 入力の検査 → サービス → 読み出し（読み取りの取引の中で口を呼ぶ）→ 組み立て（取引の外・DB なし）→ 結果。`u2Gateway.ts` だけが `src/calc` を、`decimal.ts` だけが `decimal.js` を、`readTransaction.ts` だけが `db` を読み込む（`tests/u7/server/structure.test.ts` が、ファイルの文字で確かめる）。画面は、`src/shared/report.ts` の型とサーバーの応答だけに依存し、10 進を計算しない。

公開（`index.ts`）: `registerReportRoutes(app, report)`・`REPORT_OPERATIONS`・`createReportModule`・`ReportModule`。他ユニット（u8 を含む）は、HTTP（C8）と `src/shared/report.ts` の型を使う。

## 3. 組み立ての変更（既存ファイル）

| ファイル | 変更 |
|---|---|
| `src/server/main.ts` | `batch` の後に `createReportModule(db, { master: master.reference, plan: plan.reference, slip: slip.reference, batch: batch.reference })` を作り、`buildApp` に `report` を渡す。見張りの登録・起動の確認・組み込みの一覧・`reasonOf` は変えない |
| `src/server/app.ts` | `AppDeps` に `report?: ReportModule`。あれば `registerReportRoutes` |
| `src/server/logger.ts` | `REDACT_PATHS` に 13 の名前（直下と `*.` つき） |
| `eslint.config.js` | `src/server/report/**/*.ts` を数値変換の禁止の区画へ。`src/web/report/**/*.{ts,tsx}` を `dangerouslySetInnerHTML` の禁止の区画へ。`tests/u7/{server,support,timing}/**` を Node のグローバルの区画へ、`tests/u7/web/**` をブラウザの区画へ |
| `vitest.config.ts` | `thresholds` に `src/server/report/**`・`src/web/report/**`（行 80%）。`TIMING_SENSITIVE` に `tests/u7/timing/**/*.test.ts`。`server` と `web` の include に `tests/u7/server/**`・`tests/u7/web/**` |
| `tsconfig.server.json` | `include` に `src/server/report`・`tests/u7/server`・`tests/u7/support`・`tests/u7/timing` |
| `tsconfig.web.json` | `include` に `tests/u7/web` |
| `src/web/App.tsx` | `AuthGate` の中に、遅延読み込みの 2 つの経路 `/reports/unit-weighing`・`/reports/delivery-note` |
| 変更しない | `src/server/db/schema.ts`・`src/server/master/guardCheck.ts`・u3〜u6 の `src/server/**`・`menuItems.ts`（`/reports/unit-weighing` はすでにある） |
| 既存ファイルの更新（説明の古くなる所） | `src/web/slip/deliveryNote.ts` の説明のコメント（「移り先は u7。未定義の経路」という趣旨の文）は、u7 が経路を定義すると古くなる。コメントだけを、「移り先は u7 の S-5a」に直す（コードは変えない。`DELIVERY_NOTE_PATH`・`deliveryNoteTarget` は、そのまま使う）。 |
| 既存テストの更新 | `tests/u5/web/slips.test.tsx` の「納入書の経路へ、キーをクエリで渡して移る」テスト。題名の「（移り先は u7。未定義の経路の画面になる）」も古くなるので、題名と期待を直す。いまは未定義の経路の画面（`not-found-body`）を期待しているが、u7 が経路を定義すると S-5a になる。期待を S-5a の根の `data-testid` に直し、未知の `GET /api/reports/delivery-note` への応答の差し替え（`slipFake`）を最小限で足す。移り先のキー（`where`）の検査は、そのまま |

実際に読んで、変更が要らないと確かめた既存のテスト: `tests/u1/server/database.test.ts`（表の一覧。表が増えない）・u3〜u5 の見張りと登録者のテスト・OpenAPI のテスト（パスの前置きで絞る）・`REDACT_PATHS` のテスト（含まれるかだけ）・`tests/u1/server/bundleSize.test.ts`（遅延読み込み）・`tests/u1/web/authFlow.test.tsx`（`/unknown-screen` を使う）。

## 4. テストの置き場所

- `tests/u7/server/`: `condition`・`deliveryTarget`・`sources`（呼び出しの回数・順・上限）・`consistency`（読み取りの取引・割り込み）・`paginate`（境界の一覧）・`rounding`（`D` の見張り・丸めの一致）・`unitWeighing`（手計算の小さい例）・`deliveryNote`・`warnings`・`failure`（BR60.4・`hooks.calc`）・`logging`・`readOnly`（全表の要約が不変）・`routes`（`inject`。権限・`no-store`・OpenAPI）・`structure`（ソースの文字: `db`・`calc`・`decimal.js`・SQL・書き込み）・`schemaShape`（完全な Zod で応答の形）。
- `tests/u7/web/`: S-5・S-5a の画面・`reportChecks`・サーバーとの文の突き合わせ・XSS・`paper`（`<style>` が定数）・印刷（`usePrintAll`）・拡大率・300 ページ超の文。
- `tests/u7/timing/`: 規模・上限・偏った形・応答の大きさ・同時の呼び出し（直列。カバレッジなし）。
- `tests/u7/support/`: `queryCounter`（u4 の `countExecutions` と同じ作り。`BEGIN`・`COMMIT` は数えない）・`seedReportData`（u6 の `seedBulkBatches` の流儀。架空の値・準備した文で一括）・第 2 の接続（`busy_timeout = 0`）の部品・u2 の差し替えの部品。

## 5. 影響の範囲

u7 を取り除いたときに戻すもの: `src/server/report/`・`src/web/report/`・`src/shared/report.ts`・`tests/u7/`・上の変更の表の行。保存データ・表・他ユニットの口・起動の確認には、何も残らない。他のユニットへの変更は、u5 の 1 つのテストの期待だけ。

## 6. 外部の依存

新しい依存を足さない（`package.json` を変えない）。使うのは、すでにある `decimal.js`・`fastify`・`zod`・`pino`・React・`react-router`。印刷は `window.print()` と CSS（`@page`）だけ。PDF の部品・印刷のライブラリ・帳票のエンジンは使わない（T47・T54）。

## Sources

- `tech-stack-decisions.md`（T47〜T54）。各設計の文書。u6 の `logical-components.md`。上の「元になった資料」の実装。

## Assumptions & Open Questions

- ファイルの分け方（約 30 ファイル）は、1 ファイル 200〜400 行・最大 800 行の目安に合わせた仮の分け方。コード生成の計画で、小さすぎるファイルを統合してよい（ただし、`u2Gateway.ts`・`decimal.ts`・`readTransaction.ts` の 3 つの「唯一の入口」は崩さない）。[assumption]
- `src/shared/report.ts` は、u1 が持つ領域への新規ファイルの追加。既存ファイルは変えない。[assumption]
- OpenAPI に query の項目と応答の形が出ない。query は `summary` に項目名と `printCriteria` の説明を書く方針で確定（`security-design.md`）。応答の形は、u8 が `src/shared/report.ts` の型を読む。[assumption]
- `tests/u5/web/slips.test.tsx` の更新は、u5 のテストへの変更なので、コード生成の計画で依頼者に示す。[assumption]
