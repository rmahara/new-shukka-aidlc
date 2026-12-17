# コード生成の計画 — u7-reporting

## Summary

- 修正（Loop-back 2。Build and Test の指摘）: AC2.4.2・AC2.4.4（納入書・単位量計量印字記録の会社名・工場名の印字）を確かめるテストがどのユニットにもないため、`tests/u7/` にテストだけを足す（Step 17〜20）。実装・既存テストの期待・目標は変えない。失敗したときは、実装を直さず、印字の不具合として報告する

- Builds: 帳票（単位量計量印字記録 S-5・納入書 S-5a）の、入力の検査・読み出し（u3〜u6 の口だけ。読み取りの取引の中）・列の割り当てと警告・行の組み立て（数値は u2 に頼む）・ページ分け（整数で比べる。`layout.fit` で旧システムの float32 の再現に切り替えられる）・2 つの GET（C8 の `/api/reports/*`。`printCriteria` つき）・表示と印刷（A4 縦・A5 横）
- Touches: 新規は `src/server/report/`、`src/web/report/`、`src/shared/report.ts`、`tests/u7/`。u1・u5 などへの追加は、`src/server/app.ts`・`src/server/main.ts`（`createReportModule`）、`src/server/logger.ts`（伏せる項目 13）、`src/web/App.tsx`（経路 2 つ）、`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`tsconfig.web.json`、`src/web/slip/deliveryNote.ts` の説明のコメント 1 か所、既存テスト 1 件（`tests/u5/web/slips.test.tsx` の「納入書の経路へ…」の題名と期待）。表・`schema.ts`・見張り・口は持たない
- Tests: 約 200 件（サーバー 約 150・画面 約 40・時間 約 10。ページ分け・丸め・純粋な部品・読み出し・API・画面と印刷の指定・禁止の規則・時間。Vitest）。全体で行 80% 以上を `npm run check` で確かめる

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u7`（`unit-test-instructions.md`）。

## 前提と、この計画が変えるもの

- 使う技術・書き方の規則は、`nfr-requirements/tech-stack-decisions.md`（T47〜T54）、`nfr-design/` の 5 つの設計と `logical-components.md` のとおり。依存の向きは `logical-components.md` §2 の図。u5・u6 の作り（`createBatchModule` 型の `createReportModule`・`routes.ts`・`operationLog.ts`・`schemas.ts`・`src/web/batch/`・`tests/u6/support/`）を手本にし、使えるものは使う。
- **u7 は、データの層（表・索引・制約）も、リポジトリ（SQL）も、見張りも、口も、採番も持たない。** Testing Contract の層のうち「データの層」は該当なし（`src/server/db/schema.ts` を変えない）。「リポジトリ／読み出し」は、他ユニットの口（C3〜C6）を呼ぶ `readTransaction.ts`・`sources.ts` に当たる。データの要素（表・列・索引）を足さないので、`Adds:` の行も `## Assumptions` の節も置かない。
- **u2 の計算には触れない**: `src/calc/index.ts` の公開の入口だけを `u2Gateway.ts` から使う。u2 の数値そのものは、u2 のテストが受け持つ（u7 のテストは、u2 に渡す入力の組み立て・行と列への置き方・警告・ページ分け・見出し・固定の文字・画面と印刷の指定を確かめる）。
- **u1・u3〜u6 への追加は、次の 9 点だけ**（u1〜u6 のテストは、下の 1 件の期待を除き、変えずに通ること）:
  1. **`src/server/main.ts`**: `createBatchModule` のあと（u6 の見張りの登録の直後。現在 105〜106 行目）に、`createReportModule(db, { master: master.reference, plan: plan.reference, slip: slip.reference, batch: batch.reference })` を作り、`buildApp` に `report` を渡す（Db を渡す）。見張りの登録・起動の確認・組み込みの一覧・`reasonOf`・`StartOptions` は変えない。**`BUILT_IN_UNITS` は空のまま**、`REPORT_UNIT` のような名前を作らない。Step 9。
  2. **`src/server/app.ts`**: `AppDeps` に `report?: ReportModule` を足し、渡されたときだけ `registerReportRoutes` を呼ぶ。Step 9。
  3. **`src/server/logger.ts`**: `REDACT_PATHS` の名前の一覧に 13 の名前（直下と `*.` つき）を足す。帳票の中身 7 つ: `addressee`・`companyFactoryName`・`valueText`・`cells`・`rows`・`header`・`mixTable`。基準 6 つ: `cementThreshold`・`admixtureThreshold`・`waterThreshold`・`fineAggregateThreshold`・`coarseAggregateThreshold`・`chemicalThreshold`。Step 9。
  4. **`eslint.config.js`** は 4 種類: ①10 進の禁止の区画（`Number`・`parseFloat`・単項 `+`・`.toNumber()`）に `src/server/report/**/*.ts`、②`dangerouslySetInnerHTML` の禁止の区画に `src/web/report/**/*.{ts,tsx}`、③テストの node の区画に `tests/u7/server/**`・`tests/u7/support/**`・`tests/u7/timing/**`、④テストの browser の区画に `tests/u7/web/**/*.{ts,tsx}`。u3〜u6 の区画の規則を、すべて含める。Step 2・14。
  5. **`vitest.config.ts`** は 3 か所: ①`coverage.thresholds` に `src/server/report/**`・`src/web/report/**` の行 80% を 2 行、②`TIMING_SENSITIVE` に `tests/u7/timing/**/*.test.ts`（`timing` の include は `TIMING_SENSITIVE` を使うので、別に足さない）、③`server` の include に `tests/u7/server/**/*.test.ts`、`web` の include に `tests/u7/web/**/*.test.{ts,tsx}`。Step 2。
  6. **`tsconfig.server.json`**: `include` に `src/server/report`・`tests/u7/server`・`tests/u7/support`・`tests/u7/timing`。**`tsconfig.web.json`**: `include` に `tests/u7/web`（`src/web`・`src/shared` は、すでに全体が入っているか、Step 1 で確かめる。新しい `src/shared/report.ts` が両方の型の検査に入ること）。Step 1。
  7. **`src/web/App.tsx`**: `AuthGate` の中に、遅延読み込み（`React.lazy`）の経路 `/reports/unit-weighing`（`UnitWeighingScreen`）と `/reports/delivery-note`（`DeliveryNoteScreen`）を、`*`（見つからない）の前に足す。Step 12。
  8. **メニューの項目（`src/web/screens/menuItems.ts`）は変えない**: 確かめたところ、`{ id: 'unit-weighing', label: '単位量計量印字記録', path: '/reports/unit-weighing' }`（38 行目）が最初からある。納入書の項目はない（S-5a は、出荷実績の「納入書」ボタンからだけ開く。メニューに置かない）。
  9. **`src/web/slip/deliveryNote.ts` の説明のコメント**（19〜20 行目「納入書の画面は u7 の仕事で、できるまでは、この経路は u1 の未定義経路の画面になる」）を、「移り先は u7 の S-5a」の趣旨に直す。コードは変えない（`DELIVERY_NOTE_PATH`・`deliveryNoteTarget`・`openDeliveryNote` はそのまま使う）。同じファイルの 4 行目のコメント（「納入書の画面（u7 の S-5a）の経路」）は、すでに合っているので変えない。Step 12。
- **新規ファイル（u1 が持つ領域への追加）**: `src/shared/report.ts`（帳票の中身の 7 つの型: `UnitWeighingReport`・`SlipSheet`・`ReportColumn`・`ReportRow`・`ReportPage`・`ReportWarning`・`DeliveryNote`。サーバー・画面・u8 の契約。画面側に同じ型を重ねて持たない）。既存ファイルは変えない。Step 3。
- **変えないもの**: `src/server/db/schema.ts`、`src/server/master/**`（`guardCheck.ts` を含む）、`src/server/plan/**`、`src/server/slip/**`、`src/server/batch/**`、`src/calc/**`、`src/server/db/decimalCodec.ts`、`src/web/screens/menuItems.ts`、`README.md`、`package.json`（新しい依存を足さない。T47〜T54）。
- **既存テストの期待の更新は、ちょうど 1 件**（`logical-components.md` §3 の指摘。実際のテストを読んで場所を確かめた）: `tests/u5/web/slips.test.tsx` の 363〜378 行目のテスト。
  - 題名「選んでいるときは、納入書の経路へ、伝票のキーをクエリで渡して移る（移り先は u7。未定義の経路の画面になる）」から、「（移り先は u7。未定義の経路の画面になる）」を外し、「…移り、納入書の画面（S-5a）が開く」の趣旨に直す。
  - 374 行目の `expect(await screen.findByTestId('not-found-body')).toBeInTheDocument();` を、S-5a の根の `data-testid`（Step 12 で決める名前。`delivery-note-screen` を仮置き）の存在の確認に直す。
  - 移り先の画面が `GET /api/reports/delivery-note/...` を呼ぶので、このテストの `slipFake`（`App` の中で、未知の URL を呼ぶと失敗するかを、Step 13 で読んで確かめる）に、その URL への最小の応答（成功でも失敗でもよい。画面が開くことだけを確かめる）を足す。最小の足し方は Step 13 で決める。
  - 375〜377 行目の「移り先のキー（`where` の `/reports/delivery-note?shipDate=…`）」の確認は、そのまま。380〜384 行目の `deliveryNoteTarget` のテストと、352〜361 行目の「伝票を選んでいないときは、選ぶよう案内する」は、変えない。
- **ほかの既存テストへの影響の確かめ**: Step 1 で、`tests/` 全体を、`/reports`・`reports/delivery-note`・`unit-weighing`・`menu-item-unit-weighing`・`not-found-body`・`delivery-note`・`REDACT_PATHS`・`guard-check`・`slip-port-check` などで、もう一度検索し、上の 1 件のほかに影響がないことを確かめて `code-summary.md` に書く。この計画を書くときの検索では、`/reports` を含む既存テストは `tests/u5/web/slips.test.tsx` の 1 件だけで、`tests/u1/web/authFlow.test.tsx` の `not-found-body`（69 行目）は `/unknown-screen` を開くテストなので変わらない。`unit-weighing` を含む既存テストはない（u3 の `report-criteria` の語は、基準の設定の API のテスト）。`tests/u1/server/database.test.ts`（表が増えない）・u3〜u6 の見張りと登録者のテスト（`BUILT_IN_UNITS` を変えない）・u1 の OpenAPI のテストと `bundleSize.test.ts`（遅延読み込み）は、`logical-components.md` §3 で、変わらないと確かめられている。Step 15 の `npm run check` で、全体を通して確かめる。
- 設計のレビューで出た、次の決定を、実装に反映する（`nfr-requirements/`・`nfr-design/` の文書に書いた）:
  - 作成の型は 1 本だけ: 入力の検査（取引の外。誤りがあれば何も読まない）→ 読み出し（読み取りの取引 `db.transaction`〔`BEGIN`。`BEGIN IMMEDIATE` にしない〕の中。口の呼び出しだけ）→ 組み立て（取引の外。純粋）→ `Result`。何も書かない。`db` を使うのは `readTransaction.ts` だけ、`src/calc` を読み込むのは `u2Gateway.ts` だけ、`decimal.js` を読み込むのは `decimal.ts` だけ（`structure.test.ts` が文字で確かめる。「唯一の入口」の 3 つは、ファイルの統合で崩さない）。
  - 読む回数は、単位量計量印字記録が 11 回以内（伝票 1・バッチと明細 2・予定と指示値 2・配合と契約 3・ビン 1・会社名 1・基準 1）、納入書が 7 回以内。順序は、`findSlips` → 500 件の判定 → `listBatchesOfSlips` → 2000 件の判定 → ほかの読み出し（安い判定を先に）。0 件は 1 回、入力の誤りは 0 回。
  - 上限は、伝票 500 件・バッチ 2000 件・全ページ 1000 ページ（超えたら invalid_input。field は `shipDateFrom`）。納入書は、同じ予定の伝票 200 件（超えたら invalid_input。field なし）。
  - 1 件でも作れなければ全体を失敗にする（BR60.4）: `ReportCalcProblem` は伝票ごとに集めて（先頭 5 件と「ほかに N 件」）invalid_input、`ReportStageError`・`ReportReadError`（固定の文・`cause` なし）は即座に unexpected。壊れた値の `decimal.js` の例外も、`decimal.ts` の形の検査と包みで、値を含めずに扱う。
  - ページ分けは、長さを 1/10 に取り直した整数だけで比べる（`exact-integer`。既定）。`layout.fit: 'legacy-float32'` は、旧システム（`Report/TanniryoLayout.cs`）の `Math.fround` による 32 ビットの四則演算と許容 0.01 の再現で、同じ `paginateSlip` の中の比べ方だけを切り替える。2 つの方式が、行数 1〜200 の 1 行ずつのブロックと、バッチ 0〜100 の伝票の形で一致することを見張る（Step 4）。
  - 10 進の部品（`decimal.ts`）は、u2 の `D` と同じ `Decimal.clone({ precision: 28, rounding: ROUND_HALF_UP })` の複製を 1 つだけ持つ。丸め直さない値（u2 が固定桁で返したもの）と、u7 が丸める値（m・骨材の計の〔A〕〔B〕の桁 5 など）の区別は、`display.ts` の表（`reliability-design.md` §4）のとおり。
  - 帳票の応答は `Cache-Control: no-store`（u1 の `registerSecurityHeaders` が付けるので、u7 は足さない）。応答のスキーマの `value` は `z.unknown()`（最大 16 MB を写し直さない）。形の確認は、テストの中の完全な Zod で行う。query の検査は Zod でなく `condition.ts`（`parseUnitWeighingQuery`）で行う。
  - 記録は、event `report.read`（`withReportLog`。操作・キー・結果・時間・件数・段階の名前・field の名前だけ。帳票の値を渡さない作り）。起動の確認の記録（`guard-check`・`slip-port-check`）は、u6 までの内容のまま。
  - 画面は、表示中の 1 ページだけを描き、「印刷」を押したときだけ全ページを描いてから `window.print()` を呼ぶ（`usePrintAll`。`afterprint` と戻りの両方で 1 ページに戻す。300 ページ超で前置きの文）。用紙の指定（`@page { size: A4 portrait; margin: 0 }`・`@page { size: A5 landscape; margin: 0 }`）は、定数の文字の `<style>` を、それぞれの画面の表示中だけ入れる。
  - 最後の入力欄の Enter は、「プレビュー」のボタンへフォーカスを移すだけ（押すのは、もう一度 Enter。u1 の `onEnterMoveKeyDown`）。
- **u6 のコード生成で見つかった反省の反映**:
  - **画面の状態は、機能設計の状態表のとおりに実装する**。S-5 は 8 状態（読み込み中〔初期値〕・入力中・作成中・0 件・失敗・表示・欄の誤り〔件数の上限を含む〕・初期値の読み込みに失敗）、S-5a は 5 状態（伝票が指定されていない／形が正しくない・作成中・表示・伝票がない〔not_found〕・失敗）。各状態の、条件の欄・プレビューの枠・ボタンの押せる／押せない（見るだけ・「印刷」は押せない・二重の送信の防止）を、`functional-spec.md` の表の文のとおりに作り、画面のテスト（Step 13）で、状態ごとに 1 件以上確かめる。表にない状態を足さない。
  - **起動のテストは、題と中身を一致させる**（Step 10）: 「既定で起動でき、…」と題するテストは、既定の起動を通す。`BUILT_IN_UNITS` が空のままであることを確かめると題するテストは、その値を直接調べる。記録の内容（`guard-check` の `kinds`・`slip-port-check` の `registrants` が u6 までのまま）を確かめると題するテストは、その記録の行を調べる。書けないこと（登録を抜いて起動を止める確認など、u7 に確認がないもの）は、題に入れない。
  - **読み出しの失敗を `?? []` などで隠さない**: サーバーは、口が失敗の `Result` を返したら `ReportReadError`（unexpected）にし、空の値に置き換えない（`sources.ts`）。画面は、初期値の 2 つの読み出し（実績がある日・基準）の失敗を、「読み込めませんでした」と再読み込みとして出し（状態「初期値の読み込みに失敗」）、空の一覧・既定の基準として扱って成功に見せない。失敗の応答（`ok: false`）を、成功の既定値に変えるコードがないことを、サーバーの `sources` のテストと画面のテストで確かめる。
  - **確認・案内・誤りの文は、旧システムの文に合わせる**: 文は、`functional-design/rules.md` と `functional-spec.md` に書いた旧システムの文（BR61.1 の条件の誤り・BR61.2 の「条件に合う出荷実績がありません。」・BR66.2 の「納入書を出す伝票が指定されていません。…」・BR62.3 の警告の先頭の説明文・BR65.3 の累計の文・上限の文）を、そのまま使う。文を書くときは、そのファイルの文を貼り、言い換えない。画面の検査の文（`reportChecks.ts`）とサーバーの文は、同じ文であることを、突き合わせるテストで確かめる。S-5・S-5a には登録・削除の確認の文はない（読むだけ）。
- 追加のライブラリは入れない（PDF・画像・ヘッドレスブラウザ・仮想化・表の部品を使わない）。
- コードに、実在の取引先名・単価・車両の番号・配合の実績を書かない（project.md）。テストの値は、架空のもの（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` の車番、手で決めた数）だけ（NFR5.7）。**旧アプリのサンプルのデータ（`legacy-shukka` の `DbInitSample` など）は、読み取りのみで、テストにも文書にも写さない**。
- 1 つのファイルは 800 行以内、1 つの関数は 50 行以内、入れ子は 4 段以内（チームの決まり）。`logical-components.md` の約 30 ファイルは、1 ファイル 200〜400 行の目安。小さすぎるファイルは統合してよい。

## 実装の手順

### A. 準備（構成の骨組みとテストの実行環境）

- [ ] **Step 1: 構成の骨組み**。`src/server/report/`・`src/web/report/`・`tests/u7/{server,web,timing,support}/` を作り、`tsconfig.server.json`・`tsconfig.web.json` の include に足す（前提 6）。`src/shared/` が両方の tsconfig に入っていることを確かめる。次を読んで確かめ、`code-summary.md` に書く: `main.ts` の `master.reference`・`plan.reference`・`slip.reference`・`batch.reference` の名前と `Db` の型、u3〜u6 の `reference.ts` の戻り（`Result` の形）、`src/calc/index.ts` の公開の名前、`src/web/frame/enterMove.ts`・`inputChecks.ts` の公開、`tests/u5/web/slips.test.tsx` の `slipFake`。既存テストの事前の確認（前提の「ほかの既存テストへの影響の確かめ」。`tests/` 全体の検索）をして、結果を書く。
- [ ] **Step 2: テストの実行環境**。前提の 4（ESLint のテストの区画。③④）と 5（vitest.config の 3 か所）を入れる。`npx vitest run tests/u7` が実行できることを確かめる（最初のテストの前に）。テストの共通の部品（`tests/u7/support/`）に、`queryCounter.ts`（u4 の `countExecutions` と同じ作り。`tests/u4/support/` のものが使えるなら import して複製しない。`BEGIN`・`COMMIT` は数えない）、`explain.ts` は使わない（u7 は SQL を持たない）、`seedReportData.ts`（u6 の `seedBulkBatches` の流儀。伝票・バッチ・明細・予定・配合・契約・ビン・設定を、架空の値で、アプリを通さず、準備した文で、1 つの取引で入れる。36 伝票〔1 伝票 1〜3 バッチ。ビンの小数桁 0〜4 を混ぜる〕・500 伝票・バッチ 2000 件〔1 伝票 4 バッチ〕・20 伝票 × 99 バッチ・同じ予定に伝票 200 件／201 件・全ページ数を指定できる引数）、`harness.ts`（本物の SQLite に u3〜u6 の部品と u7 の `createReportModule` を作る。管理者・一般・なしの Session）、第 2 の接続を開く道具（一時ファイルのデータベース。`busy_timeout = 0`）、u2 の差し替えの部品（`hooks.calc`。例外・problems を返させる）、口の差し替えの部品（呼び出しを数える・失敗させる・割り込みを差し込む）を置く。

### B. 純粋な部品（10 進・ページ分け・行の組み立て）

- [ ] **Step 3: 型・定数・検査・10 進・ページ分けを実装**。`src/shared/report.ts`（7 つの型）、`report/types.ts`（`ReportSource`・`ReportMeasure`・`ReportOutcome`・`UnitWeighingCondition`）、`limits.ts`（500・2000・1000・200・32・5000・100・5 と、上限の誤りの文）、`errors.ts`（`ReportStageError`・`ReportReadError`・`ReportCalcProblem`。固定の文・`cause` なし）、`decimal.ts`（`sumDecimals`・`roundFixed`。入力の形の検査・`-0` を `0` に。`decimal.js` を読み込む唯一のファイル）、`condition.ts`（`parseUnitWeighingQuery`。5 項目だけを `Object.hasOwn` で読む・配列・32 文字・出荷日・出荷No の形と範囲・前後・`printCriteria`。欄ごとに集める。入力の値を文に入れない）、`deliveryTarget.ts`（`parseDeliveryTarget`。`parseSlipKey`）、`layout.ts`（1/10 に取り直した整数の定数・`DEFAULT_LAYOUT`・`layout.fit`）、`rowBlocks.ts`（`blocksOf`）、`paginate.ts`（`paginateSlip`。`exact-integer` と `legacy-float32` の 2 つの比べ方）。（BR61.1・BR64.1・NFR1.12・NFR1.13・NFR7.48・NFR8.60・NFR8.61）
- [ ] **Step 4: 純粋な部品のテスト**（実装のあとに実行。データベースなし）。`condition.test.ts`（範囲外の日付・存在しない日付・型違い・33 文字・2 回ある項目・形の誤った出荷No・範囲外の出荷No・開始と終了の逆転〔出荷No は短い方の長さまでの文字で比べる〕・`printCriteria=1`・複数の誤りが全欄で返ること・誤りの文に入力が含まれないこと・基準の項目が無視されること。表のテスト）、`deliveryTarget.test.ts`、`paginate.test.ts`（NFR7.48 の境界の一覧のすべて: n = 71・72、89・90、ブロックが残りにちょうど入る・1 行足りない、バッチ 89 以上のブロック、計算式が `used = Cf` と `Cf + 1`、`printCriteria` の ON と OFF、バッチ 0・1・3・4、小さい領域の高さの差し替え、同じ入力を 2 回で同じ結果。**`layout.fit` の 2 方式の一致の見張り**: 行数 1〜200 の 1 行ずつのブロックと、バッチ 0〜100 の伝票の形で、ページごとの行数・計算式の位置が `exact-integer` と `legacy-float32` で一致すること。`legacy-float32` の期待は、旧コードの手順〔`float` の足し算の繰り返し・許容 0.01・縮小は `max(0.8, aki / hitsuyo)`〕を、テストの中に `Math.fround` で書いて求める）、`rounding.test.ts`（u2 の `D`〔`src/calc/decimalContext.ts`。テストからは読んでよい〕と u7 の複製の `precision`・`rounding` が同じこと、`roundFixed` と u2 の `formatDecimal` が桁 0〜4 で一致〔`0.5`→`1`・`2.5`→`3`・`-0.5`→`-1`・`-0.0001`・`0`・整数部が 5 桁以上・有効数字 28 桁〕、桁 5 は手計算の期待、`0.1 + 0.2` の足し算が正確、壊れた値〔`'1e5x'`・41 文字の数字・`NaN`〕が値を含まない `ReportCalcProblem` になること）。（NFR7.48・NFR1.12・NFR8.60）
- [ ] **Step 5: 表示・見出し・行の組み立てを実装**（純粋。u2 を呼ばない部分）。`display.ts`（行ごとの桁の決まりの表・差と基準の表記〔`+1%`・`0%`・`-1%`・`±35%`・`±2.5%`〕・日付の文字操作〔`2026/12/01`・`2026年12月1日`。日付の型を通さない〕）、`labels.ts`（計算式 22 行・固定の文字・左の欄の見出し「材料」「単位」「ﾊﾞｯﾁ」。`rules.md` の旧システムの文をそのまま）、`rowSpecs.ts`・`rows.ts`（24 種の行。見出し・単位・桁・バッチ行か。`printCriteria` が OFF なら基準の行を作らない）、`header.ts`（題名・12 項目のヘッダー）、`warnings.ts`（3 種の警告。並びはビン番号の小さい順。区分が 1〜6 でない使用中のビンは警告せず値も入れない）、`slipInputs.ts`（伝票 → u2 の入力: ビンの候補〔配合のビンと動荷重のビン〕・指示値の選び方〔予定の指示値、なければ配合表単位量、配合の行がないビンは空欄〕・表面水率・バッチ順・ビンごとの合計〔`sumDecimals`〕）。（BR62.1〜BR62.3・BR63.1〜BR63.5・BR64.1）
- [ ] **Step 6: 純粋な部品のテスト 2**。`display.test.ts`（行種ごとの桁・差と基準の表記・小数桁 0〜4 の各ビンで m・〔A〕〔B〕が 1〜5 桁・空欄は空の文字・`-0` は `0`・1 月 1 日と 12 月 31 日の日付がずれない）、`header.test.ts`（12 項目・題名）、`warnings.test.ts`（3 種・並び・欠けた区分）、`slipInputs.test.ts`（指示値の選び方・予定がない・配合がない・バッチが 0 件の伝票・動荷重のビンだけが後ろに詰まる）、`labels` と `rowSpecs` の固定の文字が `rules.md` の文と一致すること。手で計算した小さい例（1 伝票・2 バッチ）の期待は、テストに直接書く（コードで求めた値を正解にしない）。

### C. 読み出しと組み立て（readTransaction・u2Gateway・サービス）

- [ ] **Step 7: 読み出し・u2 の入口・組み立て・サービスを実装**。`readTransaction.ts`（`readInSnapshot(db, work)`。`db` を使う唯一の場所）、`sources.ts`（4 つの口の呼び出し順と回数。500・2000・200 件の判定。キー・番号は重複を除いて渡す。口の失敗は `ReportReadError`。`afterRead` のフック。**空の値で隠さない**）、`u2Gateway.ts`（`src/calc/index.ts` を読み込む唯一のファイル。`Calculator` と、段階の名前つきの包み〔problems → `ReportCalcProblem`・例外 → `ReportStageError`〕。`hooks.calc` で差し替え）、`columns.ts`（候補のビン → `assignColumns` → `ReportColumn`）、`slipSheet.ts`（`buildSlipSheet`。u2 を 1 + B + 2 回だけ呼ぶ。読み出した値は先に `Map` に引き直す）、`unitWeighing.ts`（`buildUnitWeighingReport`。伝票を回して失敗を集め〔先頭 5 件〕、`pageNo` を振り、全ページ数の上限を判定）、`deliveryNote.ts`（`buildDeliveryNote`。`computeDeliveryNoteItems` を 1 回。13 列の配合表）、`reportService.ts`、`module.ts`（`createReportModule(db, readers, hooks?)`）、`operationLog.ts`（`withReportLog`。event `report.read`）、`index.ts`（公開の入口: `registerReportRoutes`・`REPORT_OPERATIONS`・`createReportModule`・`ReportModule`・型。`BUILT_IN_UNITS` に登録しない）。（BR60.1〜BR60.4・BR61.2・BR62.1〜BR63.5・BR65.1〜BR65.4・NFR2.15・NFR7.44〜NFR7.46・NFR8.64・NFR8.65）
- [ ] **Step 8: 読み出しと組み立てのテスト**。`unitWeighing.test.ts`（手で計算した小さい例〔1 伝票・2 バッチ。各行の全セルの文字を、テストに直接書く〕・列の割り当て・骨材の結合セル・基準の行の有無・バッチ 0 件の伝票・複数伝票の `pageNo` の通し番号と「（つづき）」）、`deliveryNote.test.ts`（印字項目・累計・記号・配合表 13 列・各比・備考・契約と配合が見つからない伝票・同じ予定に 200 件と 201 件）、`sources.test.ts`（問い合わせの回数: 伝票 1 件・36 件・500 件で 11 回で同じ・0 件が 1 回・入力の誤りが 0 回・(a) が 1 回・(b) が 3 回・納入書が 7 回〔同じ予定の伝票 1 件と 50 件で同じ〕・伝票がないとき 1 回。呼び出しの順。渡したキーが 500 件以内で重複がないこと。口の失敗が `ReportReadError` になり、空の値に変わらないこと）、`consistency.test.ts`（読み取りの取引の中で呼ばれること〔`db.inTransaction` が真〕・取引の中に割り込ませて別の接続が書いても帳票が同じ時点の値から作られること・待ち時間 0 の第 2 の接続）、`failure.test.ts`（BR60.4: 36 件のうち 1 件を壊すと全体が invalid_input で、文に伝票のキーが含まれ値が含まれない・7 件壊すと 5 件と「ほかに 2 件」・直せば成功・`hooks.calc` で例外を投げさせると unexpected で内部の情報が出ない・壊れた値が記録に出ない）、`readOnly.test.ts`（成功・0 件・入力の誤り・作れない伝票・想定外の失敗の前後で、全表の内容の要約が同じ。ファイルのデータベースで変更時刻・大きさが変わらない）、`logging.test.ts`（`report.read` の項目・値が記録に出ない・遅い帳票は warn・想定外の失敗でも出ない）、`structure.test.ts`（`src/server/report/**` に書き込みの文・`db.prepare`・`db.exec`・`pragma(`・SQL の文字列がない・`db` は `readTransaction.ts` だけ・`src/calc` は `u2Gateway.ts` だけ・`decimal.js` は `decimal.ts` だけ・`required-admin` が 1 つもなく `auth: 'required'` がちょうど 2 つ）。（NFR2.15・NFR7.44〜NFR7.46・NFR8.61・NFR8.63〜NFR8.65・NFR9.22）

### D. API（経路・本文の検査・組み立て）

- [ ] **Step 9: 経路と組み立てを実装**。`schemas.ts`（2 つの操作の `responses`。成功は `resultOf(z.unknown())`、失敗は `failureResultSchema`）、`routes.ts`（`REPORT_OPERATIONS` の 2 つの `RouteDef`。すべて `auth: 'required'`・タグ `u7-reporting`・query は `request.query` を手で `parseUnitWeighingQuery` に渡す。`summary` に条件の項目名と `printCriteria`〔省略は `true`〕の説明を書く）。`app.ts`・`main.ts`・`logger.ts` の変更（前提 1〜3）。`main.ts` の変更後、`createReportModule` が u6 の登録の直後にあり、見張りの登録・確認・組み込みの一覧が変わっていないことを読んで確かめる。（BR60.1・BR61.1・NFR7.47・NFR8.59〜NFR8.63）
- [ ] **Step 10: API・起動のテスト**。`routes.test.ts`（Fastify の `inject`。2 つの GET の成功・0 件〔ok で `slips` が空〕・400・401・404〔納入書で伝票がない〕。**一般の Session でも成功すること**〔BR60.1〕。ログインなしで 401 で、口が呼ばれないこと〔口の差し替えで確かめる〕。基準・差の桁の query が無視されること。2 つの GET の応答に `Cache-Control: no-store`。内部の情報が応答に出ないこと。OpenAPI に 2 つの操作がありタグ `u7-reporting`・`summary` に `printCriteria` の説明があること）、`schemaShape.test.ts`（応答の形を、テストの中の完全な Zod で確かめる。`cells` の要素がすべて文字・`formulaLines` が 1 回だけ・`pages` が行を複製せず範囲だけを持つこと）、`startup.test.ts`（題と中身を一致させる。「既定で起動でき、2 つの操作が OpenAPI にある」・「`BUILT_IN_UNITS` が空のままである」・「`guard-check` の `kinds` と `slip-port-check` の `registrants` が u6 までの内容のままである」）。操作の一覧（C8）と実装の突き合わせのテスト（u1 の NFR8.20）に u7 が入ること。（NFR7.47・NFR8.59〜NFR8.62）

### E. 画面（S-5 単位量計量印字記録・S-5a 納入書・印刷）

- [ ] **Step 11: 画面の共通の部品と S-5 を実装**。`src/web/report/`: `api.ts`（帳票 2 つの取得と、`GET/PUT /api/settings/report-criteria`。`listSlipDates`〔u5〕・`deliveryNoteTarget`・`DELIVERY_NOTE_PATH`〔u5 の `deliveryNote.ts`〕は再利用し、重ねて定義しない）、`reportChecks.ts`（プレビュー押下時の入力の検査。サーバーの文の複製。10 進は文字のまま検査する u1・u3 の部品を使う）、`paper.ts`（`@page` の定数の文字 2 種）、`PaperPage.tsx`（A4 縦 209.5 × 296.5 mm・A5 横 209.5 × 147.5 mm。`box-sizing: border-box`・最後以外に `break-after: page`。`React.memo`）、`usePrintAll.ts`（押下で全ページを描き、描画後に `window.print()`。`afterprint` と戻りで 1 ページに戻す。300 ページ超の前置きの文）、`PreviewPane.tsx`（拡大率〔全体表示・50%・75%・100%・150%・200%。CSS だけ〕・前へ・次へ・「n / 全ページ」・印刷。横にスクロールできる枠）、`WarningList.tsx`（`role="status"`・`no-print`）、`ConditionForm.tsx`（出荷日・出荷No・基準 6 つ・差の桁・「印字する」。Enter の移動は `onEnterMoveKeyDown`。一般の利用者の基準の欄は `readOnly`）、`UnitWeighingSheet.tsx`（表。見出しは `th`。不合格は太字と枠。骨材の結合セル）、`UnitWeighingScreen.tsx`（機能設計の状態表のとおりの 8 状態。初期値の 2 つの読み出しは `Promise.all` で、失敗は独立に「読み込めませんでした」と再読み込み。管理者は「プレビュー」で基準を保存してから作る。0 件で前のプレビューを閉じる）、`report.css`（印刷用のクラス・`@media print`・狭い画面で条件の欄を縦 1 列）。経路は `React.lazy`。10 進は計算せず、サーバーが返した文字を並べるだけ。`data-testid` を操作できる要素に付ける。（US6.1・S-5・NFR3.10〜NFR3.12・NFR4.7・NFR9.25・NFR9.26・BR61.3・BR61.4・BR64.2・BR66.1・BR66.3）
- [ ] **Step 12: S-5a と経路を実装**。`DeliveryNoteSheet.tsx`（A5 横・1 ページ。呼び方 5 欄・13 列の配合表・各比・備考・押印の枠。値は左寄せ／中央／右寄せの決まり。文字が入りきらないときは最小 5pt まで縮める）、`DeliveryNoteScreen.tsx`（機能設計の状態表のとおりの 5 状態。キーの検査〔4 つがそろわない・形が正しくなければサーバーを呼ばず案内と「出荷実績へ戻る」〕。「出荷実績へ戻る」は `/slips`。拡大率の切り替えと「印刷」）、`src/web/App.tsx` の経路 2 つ（前提 7）、`src/web/slip/deliveryNote.ts` の説明のコメント（前提 9）。（US6.2・S-5a・BR65.1〜BR65.4・BR66.2・NFR3.11）
- [ ] **Step 13: 画面のテスト**（Testing Library）。`tests/u7/web/`: S-5 の 8 状態それぞれ〔読み込み中・入力中・作成中〔「プレビュー」が押せない〕・0 件〔文・前のプレビューが閉じる〕・失敗〔再試行〕・表示・欄の誤り〔上限の誤りが出荷日の開始の欄に出る〕・初期値の読み込みに失敗〔入力できる〕〕、初期値の取得が 2 回だけであること、管理者は基準を保存してから作り一般は保存しないこと、一般の基準の欄が `readOnly`、Enter の移動〔最後の欄の Enter で「プレビュー」へフォーカスが移る〕、ページ送り〔先頭で「前へ」・末尾で「次へ」が押せない・100 ページの帳票で要素が 1 つだけ〕、拡大率の切り替えで取得が増えないこと、300 ページ超の案内、「印刷」で全ページの要素が描かれ `window.print` が 1 回呼ばれ 1 ページに戻ること、警告が表示のあとに 1 回出て `no-print` であること、不合格のセルの太字と枠・表の見出しが `th`・`<script>` や `"><img onerror=…>` を含む架空の現場名・車番・備考が文字として出ること（XSS）、`<style>` の中身が定数と完全に等しく帳票の値を含まず画面を離れると外れること・ページの要素の大きさが用紙より小さいこと・`break-after: page`・条件の欄の縦 1 列への切り替え〔`matchMedia`〕・プレビューの枠が横にスクロールできること、S-5a の 5 状態、`reportChecks` の文とサーバーの文の突き合わせ。**既存テスト 1 件の更新**（前提の `tests/u5/web/slips.test.tsx`。題名・期待・`slipFake` への最小の応答）。画面の部品が `localStorage` などを使わないこと。（NFR3.10〜NFR3.12・NFR4.7・NFR8.62・NFR9.25・NFR9.26）

### F. 規則の機械的な守り・時間・ビルド

- [ ] **Step 14: 禁止の規則と時間のテスト**。ESLint の Node API で、メモリ上の文字列を検査するテスト（`tests/u7/server/lintRules.test.ts`）: `src/server/report/**` で `Number(...)`・`parseFloat`・`parseInt`・単項の `+`・`.toNumber()` が失敗すること、`src/web/report/**` で `dangerouslySetInnerHTML` が失敗すること、SQL の文字列に値を連結するコードが失敗すること。時間のテスト（`tests/u7/timing/performance.test.ts`。直列・カバレッジなし）: **NFR9.20** 36 伝票・66 バッチ・536 明細で `GET /api/reports/unit-weighing` を 20 回、サーバーの中の時間が平均 1 秒以内・最大 2 秒以内で、全 36 伝票・全ページが返ること。**NFR9.21** 500 伝票・バッチ 2000 件（1 伝票 4 バッチ）と 20 伝票 × 99 バッチで 5 回の平均が 8 秒以内、伝票 501 件が 1 秒以内・バッチ 2001 件が 2 秒以内・伝票 5 万件の全範囲が 1 秒以内に invalid_input になること、全ページ 1000・1001 ページの境界、データベースなしの組み立てが 4 バッチの伝票 500 件で 1 伝票あたり平均 10 ミリ秒以内。**NFR9.23** 納入書を 50 回、平均 100 ミリ秒以内、同じ予定に伝票 200 件が成功して 300 ミリ秒以内・201 件が invalid_input で 300 ミリ秒以内。**NFR9.24** 応答の大きさが、サンプルの規模で 1 MB 以内・上限いっぱい（と 20 × 99）で 16 MB 以内。（NFR9.20〜NFR9.24・NFR8.61）
- [ ] **Step 15: 確認を通す**。`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。u1〜u6 のテストが、前提の 1 件の期待の更新のほかは、変わらず通ること。画面のファイルの大きさのテスト（u1 NFR3.5）と `bundleSize`（遅延読み込み）が通ること。`npm audit` で高い重大度の指摘がないこと（接続できなければ、飛ばしたことを記録）。時間のテストを `npx vitest run --project timing tests/u7/timing` でも確かめ、u2 の時間のテストが失敗する場合は、CPU を使い続けている別のプロセスがないかを確かめて報告する（目標を下げない）。実測が見込み（1 伝票 4 ミリ秒 ＋ 1 バッチ 1 ミリ秒）を大きく超えるときは、各目標・上限を下げず、`performance-design.md` §1 の手当ての順序（桁 0〜4 の丸めを u7 の丸めに寄せる案）とともに、足りない点を報告する。印刷の手の確認（`unit-test-instructions.md`）は、Build and Test で行う。（NFR6.8）

### G. 文書と追跡

- [ ] **Step 16: 文書と追跡**。`code-summary.md`（作ったもの・テストの数・規則とテストの対応表・u1 などへの追加の一覧・既存テストの期待の更新 1 件・設計からの変更・実行していないもの〔印刷の手の確認・サンプル全件の突き合わせ〕）、`traceability.json`（AC・BR・NFR との対応。**対応先は、実在する単一のファイル 1 つだけを書く**。設定・文書は対応先にしない。自動のテストで確かめられない項目〔NFR3.11 の印刷のページ数・NFR3.12 の位置の近似・NFR6.8 の行カバレッジの下限など〕は `N/A` に理由を書く）、`source-manifest.json`（`src/server/report/`・`src/web/report/`・`src/shared/report.ts`・`tests/u7/` と、変更した u1・u5 のファイルと設定）。

### H. 修正: テストの追加（Loop-back 2）

Build and Test の再実行で、AC2.4.2（管理者が会社名を変更して登録すると、納入書と単位量計量印字記録に、変更後の会社名が印字される）と AC2.4.4（会社名か工場名の片方が空なら、もう一方だけが印字される。両方空なら空欄）を確かめるテストが、どのユニットにもなく、Unverified（テスト不足）になった。実装は `src/server/report/deliveryNote.ts` の `joinNames`（`companyFactoryName` に、会社名と工場名を、空でないものだけ全角の空白でつなぐ）にある。u3 は「会社名・工場名の印字は u7」とし、u7 は、この 2 つの AC を、計画の追跡に入れていなかった。**足すのはテストだけで、実装・既存テストの期待・目標は変えない。** テストが失敗したときは、実装を直さず、印字の不具合として報告する（依頼者が、直し方を決める）。コードの変更（テストの追加）は、Step 18 の 1 回の作業として行い、Write/Edit だけで書く。

- [x] **Step 17: 期待の確認と書き出し**（担当: developer）。`inception/user-stories/stories.md`（AC2.4.1〜AC2.4.4）と `inception/requirements-analysis/requirements.md`、u7 の `functional-design/rules.md`・`functional-spec.md`（納入書の「会社名・工場名」の項目と、単位量計量印字記録の会社名の扱い）を読み、AC2.4.2・AC2.4.4 の期待を、テストにそのまま写せる形で書き出す（会社名・工場名の組ごとの印字の文字を表にする）。既存の実装（`deliveryNote.ts` の `joinNames`、単位量計量印字記録の見出しの会社名〔`header.ts`・`sources.ts` の読み出し〕）と、期待が合うかを読んで確かめる。**納入書だけでなく、単位量計量印字記録の会社名の印字も、AC2.4.2 の対象**なので、確かめる。期待と実装がすでに食い違う箇所が見つかれば、直さずに、Step 18 のテストを書く前に報告する。
- [x] **Step 18: テストの追加**（担当: developer）。`tests/u7/server/` に、納入書と単位量計量印字記録の会社名・工場名の印字のテストを足す（新しいファイルでも、既存のファイルへの追加でもよい。既存の期待は変えない。`tests/u7/support/` の `seedReportData`・`harness` を使う）。値は、すべて架空（`テスト会社`・`テスト工場` など。実在の取引先名・会社名は使わない）。AC2.4.2: 会社名・工場名を設定の口で変更して（管理者の登録。u3 の口）から、納入書の `companyFactoryName` と、単位量計量印字記録の見出しの会社名が、変更後の値になる（変更前の値が出ない）。AC2.4.4: 会社名だけ・工場名だけ・両方ある・両方空の 4 つの組で、納入書の `companyFactoryName` が、「片方だけ」「全角の空白でつないだ両方」「空の文字」になる。端も、既存の仕様の範囲で確かめる: 長い名前（設定の口が許す最大の長さ）・前後の空白・全角の文字・記号を含む名前が、そのまま（加工されず）出る。複数の伝票を作ったとき、すべての伝票に同じ会社名が印字される。値は、帳票の応答の文字として確かめる（`dangerouslySetInnerHTML` を使わない画面側は、既存のテストが見ている）。期待の文字は、テストに直接書く（実装の関数の結果を正解にしない）。**実装（`src/`）は変えない。** テストが失敗したら、実装を直さず、失敗した入力・期待・実測を、印字の不具合として報告する。
- [x] **Step 19: 確認を通す**（担当: developer）。`npx vitest run tests/u7`（既存の 218 件と、足したテスト）、`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ。行 80% 以上。`src/server/report/` の行カバレッジが下がらないこと）。u1〜u6・u8 のテストが、変わらず通ること。足したテストの件数を記録する。時間のテストは、足したテストの影響を受けないこと（`npx vitest run --project timing tests/u7/timing`）。
- [x] **Step 20: 文書と追跡**（担当: architect）。(1) `code-summary.md` に「テストの追加（Loop-back 2）」の節を足す（経緯・足したテストの一覧と件数・AC2.4.2・AC2.4.4 の対応・実装を変えていないこと・実行結果）。(2) `code-summary.md` の「実行していないテスト・未確認のこと」の、「遅い帳票（5 秒超）の warn 記録（NFR8.66）を起こす専用のテストは作っていない」を、実際（レビュー 1 回目のあとに、`tests/u7/server/unitWeighing.test.ts` の「遅い帳票の記録（NFR8.66）」で足した）に合わせて直す。(3) `traceability.json` に AC2.4.2・AC2.4.4 の対応を足す（対応先は、足したテストの単一のファイル 1 つ）。(4) `source-manifest.json` に、新規のテストファイルを足す。(5) センサー（traceability・required-sections・upstream-coverage）を再実行する。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC6.1.1（条件・プレビュー・0 件・ページ分け） | Step 3・4・5・7・8・9・10・11・13 |
| AC6.1.2（列の割り当て・警告） | Step 5・6・7・8・13 |
| AC6.1.3（順算の行） | Step 5・6・7・8 |
| AC6.1.4（判定の行・不合格の示し方） | Step 5・6・7・8・11・13 |
| AC6.1.5（逆算の行） | Step 5・6・7・8 |
| AC6.1.6（基準の保存・印字する） | Step 5・7・9・11・13 |
| AC6.1.7（10 秒以内・ページ分け・印刷） | Step 3・4・7・11・13・14 |
| AC6.2.1（納入書の表示） | Step 7・8・9・10・12・13 |
| AC6.2.2・AC6.2.3（累計・200 件の上限） | Step 7・8・14 |
| AC6.2.4（配合表・各比） | Step 7・8・12・13 |
| AC6.2.5（納入書の印刷） | Step 11・12・13 |

正確な対応は、Step 16 の `traceability.json` で、`functional-design/traceability.json` と同じ表にする。対応先は、単一のファイル 1 つだけを書く（複数のファイルを並べない）。

## 品質の目標（要件の値。下げない）

プロジェクト全体で行 80% 以上（`npm run check`）。u7 のコード（`src/server/report/**`・`src/web/report/**`）にも行 80% 以上。時間（いずれもサーバーの中の時間）: サンプル 36 伝票が平均 1 秒以内・最大 2 秒以内（NFR9.20。ブラウザで先頭ページが表示されるまでの 10 秒は手の確認）、上限（500 伝票・バッチ 2000 件）が平均 8 秒以内（NFR9.21）、上限超えの判定が 1 秒・2 秒以内、納入書が平均 100 ミリ秒以内・同じ予定 200 件で 300 ミリ秒以内（NFR9.23）、応答の大きさがサンプルで 1 MB・上限で 16 MB 以内（NFR9.24）。読み出しの回数は、単位量計量印字記録が 11 回以内・納入書が 7 回以内で、伝票の件数によらない（NFR9.22）。ページ分けの結果は、整数の比べ方と旧システムの float32 の再現で一致すること（NFR7.48）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`・`traceability.json`、`nfr-requirements/*.md`（`performance-requirements.md`・`tech-stack-decisions.md` ほか）、`nfr-design/*.md`（`logical-components.md`・`reliability-design.md`・`performance-design.md`・`security-design.md` ほか）、`inception/contract-design/contract-summary.md`（C2〜C6・C8・C10）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- u6・u5 の `code-generation/code-generation-plan.md`・`unit-test-instructions.md`・`code-summary.md`（手本。実装まで通った最終版）。u5・u6 の実装（`src/server/{slip,batch}/**`・`src/web/{slip,batch}/**`・`tests/u5/**`・`tests/u6/**`）。
- 既存の実際のファイル: `src/server/main.ts`・`src/web/App.tsx`・`src/web/screens/menuItems.ts`・`src/web/slip/deliveryNote.ts`・`tests/u5/web/slips.test.tsx`・`tests/u1/web/authFlow.test.tsx`・`tests/u2/**`（u2 の手計算の例）。
- `team.md`（develop ブランチ、test-after、80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- ファイルの分け方・名前は目安で、実装のときに、依存の向き（`logical-components.md` §2）と行数（800 行以内）を保つ範囲で調整してよい。`u2Gateway.ts`・`decimal.ts`・`readTransaction.ts` の 3 つの「唯一の入口」は崩さない。
- **旧アプリのサンプルとの突き合わせ**（`legacy-shukka` のサンプルデータ・`DbInitSample` など）は、u8 で行う（FR9.3）。u7 のテストは、旧アプリのサンプルの値を使わず、手で計算した架空の小さい例（1 伝票・2 バッチ）と、サンプルと同じ規模の架空のデータ（形・件数・ページ数の確認）で確かめる。u2 のテスト（`tests/u2/**`）は、調査メモの架空の例を手計算した期待で、数値の正しさを受け持つので、u7 は、その数値を再計算して重ねて確かめず、u2 の出力を行・列のどこに置くか、桁をどう揃えるかを確かめる。この計画を書くときに、`legacy-shukka` 側のサンプルデータは開いていない（読み取りのみの決まり）。
- `layout.fit: 'legacy-float32'` の期待の値（旧システムの計算の再現）は、旧コード（`Report/TanniryoLayout.cs`）の手順を、テストの中に `Math.fround` で書いて求める。サンプル全件のページ数の最終的な一致は、u8 の突き合わせで確かめる。割れたときは、既定を `legacy-float32` に切り替える手段がある。
- `src/shared/report.ts` は、u1 が持つ領域への新規ファイルの追加で、既存ファイルは変えない。
- `tests/u5/web/slips.test.tsx` の更新は、u5 のテストへの変更なので、依頼者に承認の依頼で示す（期待の値だけの最小の変更）。S-5a の根の `data-testid` の名前（仮に `delivery-note-screen`）は、Step 12 で決める。
- 画面で、u1〜u6 の共通の部品（入力欄・ボタン・状態の表示・`onEnterMoveKeyDown`・`useSubmitGuard`）が使えるかは、実際の作りで確かめる（使えなければ、u7 で小さく足す）。
- 出荷No の形の正規表現の細部（枝番の桁数）は、`rules.md` の BR61.1 の例（`001-01-02`）と旧システムの文で確かめて決める（`security-design.md` の前提）。
- 印刷のページ数が `pageCount` と一致すること（NFR3.11）・位置の近似（NFR3.12）・1000 ページの印刷の準備・描画の時間は、自動のテストで確かめられない。Build and Test の手の確認（`unit-test-instructions.md`）で、Chrome と Edge の印刷のプレビューで確かめて記録する。
- 組み立ての見込み（1 伝票 4 ミリ秒 ＋ 1 バッチ 1 ミリ秒）は、実測していない。実測で大きく超えるときの手当て（桁 0〜4 の丸めを u7 の丸めに寄せる）は、NFR の見直しになるので、依頼者に相談する。

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "team",
  "ordering": "各テスト対象の層を先に実装し、そのあとで、その層のテストを書いて実行する。",
  "scope": "mvp",
  "test_strategy": "standard",
  "project_type": "greenfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: test-after\n- **Ordering**: 各テスト対象の層を先に実装し、そのあとで、その層のテストを書いて実行する。\n- **Methodology evidence**: 本人がインタビューで「先に実装し、あとからテストを書く」を選んだ（Q3）。\n- 旧アプリのサンプルとの突き合わせ（同じ入力から同じ数値が出ること）が最も重要な確認である。これは方法論を変えるものではなく、test-after のままとする。\n- 行カバレッジの下限は 80% を守る。\n- テストは手元で実行する。自動の実行（CI）は使わない。"
    }
  ],
  "obligations": {
    "strategy": "standard",
    "strategy_volume": [
      "Five to eight tests per component.",
      "Unit tests plus integration tests for key boundaries.",
      "Add E2E, performance, or security tests when requirements demand them."
    ],
    "scope_floor": [
      "Meet an 80% line-coverage floor.",
      "Run the selected tests in CI before merge."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:b72b6353ce6502591628f87e108b82451ac865230f78553a1d551b5419e82995",
  "contract_sha256": "sha256:ff0972cba4e3b81ed29a5b95dfcf995d5563ba7061e59385fc90dea1c5b90c3a"
}
```

u7 は、データの層（表・索引）を持たない（該当なし）。手順は、契約の層の順に、読み出し（リポジトリ／データ取得の層に当たる。口を呼ぶ `readTransaction`・`sources`）→ 業務の規則（純粋な部品と組み立て）→ API → 画面と並べ、実装とテストを交互に置いた（Step 3〜13）。純粋な部品（10 進・ページ分け・行の組み立て）は、読み出しより先に、データベースなしで作って確かめる（Step 3〜6）。設定は Step 1・2・14・15、文書は Step 16。
