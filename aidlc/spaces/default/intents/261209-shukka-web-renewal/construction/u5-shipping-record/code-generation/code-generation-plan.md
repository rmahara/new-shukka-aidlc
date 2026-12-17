# コード生成の計画 — u5-shipping-record

## Summary

- Builds: 出荷実績（伝票）の、保存・検査・採番（伝票No・当日伝票累計台数）・削除の拒否（バッチがあるとき）・下流への参照（C5）・u4 の口への見張りの登録・u5 自身の口（`SlipUsagePort`）と起動の確認、画面 S-3 出荷実績
- Touches: 新規は `src/server/slip/`、`src/web/slip/`、`tests/u5/`。u1・u3・u4 への追加は、`src/server/db/schema.ts`（表の追加）、`src/server/app.ts`・`src/server/main.ts`（組み立て・起動の確認・`SLIP_UNIT`）、`src/server/logger.ts`（伏せる項目）、`src/server/plan/index.ts`（既存の関数・型の再公開。export の追加だけ）、`src/web/App.tsx`（経路 `/slips`。メニューの項目は最初からある）、`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`tsconfig.web.json`、u1 の既存テスト 1 件の期待（`tests/u1/server/database.test.ts` の表の一覧）
- Tests: 約 110 件（表・保存の層・規則・API・画面・禁止の規則・時間。Vitest）。全体で行 80% 以上を `npm run check` で確かめる

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u5`（`unit-test-instructions.md`）。

## 前提と、この計画が変えるもの

- 使う技術・書き方の規則は、`nfr-requirements/tech-stack-decisions.md`（T34〜T40）、`nfr-design/` の 5 つの設計と `logical-components.md` のとおり。依存の向きは `logical-components.md` §2 の図（逆向きなし）。u4 の作り（`createPlanModule`・`withOperationLog`・`PlanUsagePort`・`verifyPlanPortRegistrations`・`KeyTupleQuery`・`reference.ts`・`routes.ts`）を手本にし、使えるものは使う。
- u1・u3・u4 の設定・コードへの追加は、次の 9 点だけ（u1・u2・u3・u4 のテストは、下の 1 件の期待を除き、変えずに通ること）:
  1. `ensureSchema` に、u5 の表（slips）を、予定の表（plans）のあとに足す（`CREATE TABLE IF NOT EXISTS`。冪等。追加の索引は持たない。`reliability-design.md` §3）。
  2. `decimalCodec.ts` は**変えない**。製造量の検査・正規化・桁そろえ・上限は、既存の `normalizeDecimalText`・`decimalShape`・`decimalCompare`・`isPositiveDecimal`・`toFixedDecimalText`（u4 までに足したもの）と、u3 の入口の `checkDecimal` を使う。u3 の `isAtMost`・`isPositive` は入口に出ていないので使わない（`reliability-design.md` §2）。
  3. `REDACT_PATHS`（`logger.ts`）の名前の一覧に、`vehicleNumber`・`quantity`・`departureTime` を足す（`flatMap` で直下と `*.` の形）。契約コード・配合番号は、u4 が足した名前が効く。
  4. `app.ts` の `AppDeps` に `slip?: SlipModule` を足し、渡されたときだけ u5 の操作を登録する。`main.ts` で、`createSlipModule`・`registerSlipGuards`・`verifySlipPortRegistrations` を、`reliability-design.md` §4 の順に呼ぶ（見張りの登録は u4 の確認より前。`options.builtInUnits` が渡されていないときだけ登録）。`reasonOf` の名前の一覧に `SlipPortCheckError` を足す。
  5. `main.ts` の組み込みの一覧を `[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT]` にする（`SLIP_UNIT = 'u5'` は `src/server/slip/index.ts` が公開する）。**u3 の `BUILT_IN_UNITS` は変えない**: u3・u4 のテスト（`tests/u3/server/guard.test.ts`・`tests/u4/server/guard.test.ts`）が `toEqual([])` で縛っている（u4 の実装で分かった事実。u5 でも同じ問題が起きるので、u4 の前例のとおり）。u3 の `EXPECTED_REGISTRANTS` も変えない。
  6. u4 の入口（`src/server/plan/index.ts`）に、既存の関数・型の再公開を足す（export の追加だけ。挙動は変えない）: `localToday`・`Today`・`digitsToInt`・`isValidShipDate`・`formatNumbers`・`mergeCounts`。奥のファイルを直接読み込まない。u3 の入口は変えない。
  7. ESLint（`eslint.config.js`）の変更は 4 種類: ①10 進の禁止の区画（`Number`・`parseFloat`・単項 `+`・`.toNumber()`）に `src/server/slip/**/*.ts`、②`dangerouslySetInnerHTML` の禁止の区画に `src/web/slip/**/*.{ts,tsx}`、③テストの node の区画（`languageOptions.globals`）に `tests/u5/server/**`・`tests/u5/support/**`・`tests/u5/timing/**`、④テストの browser の区画に `tests/u5/web/**/*.{ts,tsx}`。u3・u4 の区画の規則を、すべて含める。
  8. `vitest.config.ts` の変更は 3 か所: ①`coverage.thresholds` に `src/server/slip/**`・`src/web/slip/**` の行 80% を 2 行、②`TIMING_SENSITIVE` に `tests/u5/timing/**/*.test.ts`（`timing` project の include は `TIMING_SENSITIVE` を使うので、別に足さない）、③`server` project の include に `tests/u5/server/**/*.test.ts`、`web` project の include に `tests/u5/web/**/*.test.{ts,tsx}`。
  9. `src/web/App.tsx` に、経路 `/slips`（`React.lazy`。`SlipsScreen`）を、`*`（見つからない）の前に足す。メニューの項目（`id: 'slips'`・`/slips`）は `src/web/screens/menuItems.ts` に最初からあるので、変更しない。
- **既存テストの期待を事前に確かめる**（u4 の実装の途中で、u1 の 2 件の期待を直す必要が出たため）: 
  - 直す必要があるもの 1 件: `tests/u1/server/database.test.ts` の表の一覧に、`slips` を足す（名前順で `report_criteria` と `users` の間）。コメントの表の数も合わせる。
  - 事前に確かめて、変わらない見込みのもの: `tests/u1/web/authFlow.test.tsx`（u4 では `/plans` が実際の画面になって期待を直した。`/slips` を未定義の経路として使うテストは、`tests/` の検索で見つからない。Step 1 で、`/slips`・`menu-item-slips` を `tests/u1`・`tests/u3`・`tests/u4` で検索して、改めて確かめる）、`tests/u1/server/api.test.ts`（`/plans` を SPA の応答の例に使う。`/slips` は使わない）、`tests/u3/server/guard.test.ts`・`tests/u4/server/guard.test.ts`（`BUILT_IN_UNITS` を変えないので変わらない。u4 の確認のテストは `builtInUnits` を明示して渡す）、u1 の起動のテスト（既定の一覧で起動する。u5 の見張りが登録され、u5 の確認が通ること）。操作の一覧（C8）と実装の突き合わせのテスト（u1 の NFR8.20）に u5 が入ること。Step 15 の `npm run check` で、全体を通して確かめる。
- 設計のレビューで出た、次の決定を、実装に反映する（`nfr-requirements/`・`nfr-design/` の文書に書いた）:
  - 同時の登録は、取引（`BEGIN IMMEDIATE`）の中で、予定の確認 → 伝票No → 当日伝票累計台数 → 挿入。単一接続では取引がなくても直列で、取引が効くのは第 2 の接続。制約は取引を使わない書き込みへの最後の裏付け。
  - 制約の違反の変換（`slipWriteTransaction`）: `writeTransaction` は一意・主キー違反を戻り値の `duplicate` で返し、外部キー違反を `StoreError('constraint')`（`sqliteCode` が `SQLITE_CONSTRAINT_FOREIGNKEY`）で投げる。u5 は `runWriteTransaction` と `mapStoreError` を直接使い、`duplicate` と外部キー違反だけを conflict にする。CHECK・NOT NULL の違反は unexpected のまま。
  - 見張りは別々の 3 つの型: u3 の `DeletionGuard`（u4 が作る）、u4 の `PlanUsageGuard`（u5 が作って u4 の口に登録する）、u5 の `SlipUsageGuard`（u6 が作って u5 の口に登録する）。
  - `createSlipModule(db, master, plan, slipPort, hooks?)` の `hooks`（`afterChecks`・`beforeInsert`・`today`）は、テスト用の差し込み。本番は渡さない。
  - 起動の確認の失敗は `SlipPortCheckError`（`missing` を持つ）。起動の確認の記録の event は `slip-port-check`（`registrants`・`missing`）。書き込みの記録の event は `slip.write`（操作は `slip.create`・`slip.update`・`slip.delete`）。
  - `countMany` に渡すキーは一意（呼ぶ側が重複を除く）。行値 `IN` の入れ物は、u4 の `KeyTupleQuery` を `src/server/slip/keyTupleQuery.ts` に小さく複製する（u4 は変えない）。
  - `GET /api/slips` の問い合わせ回数は、出荷日を指定したとき 4 回以内、省略したとき 5 回以内。
  - 発時刻の CHECK は `GLOB '[0-2][0-9]:[0-5][0-9]' AND departure_time <= '23:59'`。製造量の CHECK は `CAST` を使わず、文字のまま比べる。
- 追加のライブラリは入れない。
- コードに、実在の取引先名・単価・車両の番号を書かない（project.md）。テストの値は、架空のもの（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` の車番）だけ（NFR5.5）。
- 1 つのファイルは 800 行以内、1 つの関数は 50 行以内、入れ子は 4 段以内（チームの決まり）。経路の登録の関数が 50 行を超えるときは、宣言の表を分ける。

## 実装の手順

### A. 準備（構成の骨組みとテストの実行環境）

- [x] **Step 1: 構成の骨組み**。`src/server/slip/`・`src/web/slip/`・`tests/u5/{server,web,timing,support}/` を作り、`tsconfig.server.json`・`tsconfig.web.json` の include に `src/server/slip`・`src/web/slip`・`tests/u5/...` を足す。既存テストの事前の確認（前提の「既存テストの期待を事前に確かめる」。`/slips`・`menu-item-slips` の検索）をして、結果を `code-summary.md` に書く。
- [x] **Step 2: テストの実行環境**。前提の 7（ESLint のテストの区画。③④）と 8（vitest.config の 3 か所）を入れる。`npx vitest run tests/u5` が実行できることを確かめる（最初のテストの前に）。テストの共通の部品（`tests/u5/support/`）に、伝票の作り手（架空のデータ）・インメモリのデータベースと u3・u4・u5 の部品一式・一般／管理者の利用者の Session つきでアプリを組み立てる道具（`tests/u4/support/harness.ts` と u3 の道具を再利用）・第 2 の接続を開く道具（一時ファイルのデータベース。`busy_timeout = 0`）・テスト用の見張り（u6 の代わり。`db.inTransaction` を記録できる）を置く。実行計画の確認（`explain.ts`）と問い合わせの回数を数える道具（`queryCounter.ts`）は、`tests/u4/support/` のものを import して使い、複製しない。

### B. データの層（表）

- [x] **Step 3: 表を実装**。`src/server/db/schema.ts` に、slips（主キー (出荷日, 出荷No, 枝番, 伝票No)・一意 (出荷日, 当日伝票累計台数)・CHECK〔出荷No 1〜999・枝番 1〜99・伝票No 1〜999・当日伝票累計台数 1〜9999・車番 1〜10 文字・製造量の形と 0 でないこと〔`CAST` を使わない〕・発時刻の形と範囲〕・予定への外部キー〔RESTRICT〕・契約コードと配合番号の `COLLATE NOCASE`。契約・配合の外部キーなし）。追加の索引なし。`tests/u1/server/database.test.ts` の表の一覧の期待に `slips` を足す。（NFR1.10・NFR7.30・NFR7.27）
- [x] **Step 4: データの層のテスト**（実装のあとに実行）。表の作成が冪等であること（2 回実行）、主キー・一意（当日伝票累計台数）・CHECK（出荷No・枝番・伝票No・当日伝票累計台数・車番の長さ・製造量〔`0.00`・`00.00`・`100.00`・形の誤り〕・発時刻〔`24:00`・`29:00`・形の誤り〕の範囲外）、予定への外部キー（存在しない予定への挿入の拒否・伝票がある予定の削除の拒否）、予定の表がなければ伝票の表を作れない順序の確認。（NFR1.10・NFR7.30）

### C. リポジトリ（保存と読み出し）

- [x] **Step 5: ストア・伝票のキー・口・変換の包みを実装**。`slip/slipStore.ts`（固定の SQL・準備した文の使い回し。1 件・1 日の一覧〔発時刻・出荷No・枝番・伝票No の順〕・日の候補・予定ごとの一覧・範囲の検索・採番の 2 つの `MAX`・挿入・更新・削除・見張りの数え〔`countUsages`・`countMany` の行値 `IN`。500 件ずつ〕）、`slip/keyTupleQuery.ts`（u4 から複製した小さな入れ物）、`slipKey.ts`（`formatSlipKey`・`parseSlipKey`。数字の変換は u4 の `digitsToInt`）、`usagePort.ts`（`SlipUsagePort`: register・usage・registrants。件数の足し合わせは u4 の `mergeCounts`）、`slipTransaction.ts`（`slipWriteTransaction`）。u4 の入口への再公開（前提 6）。（NFR9.10〜NFR9.12・NFR8.45・NFR2.8）
- [x] **Step 6: ストアのテスト**。保存・読み出し・更新・削除、一覧の並び順（発時刻・出荷No・枝番・伝票No。出荷No が 10 以上のとき数値の順）、`countMany` の 500 件の分割（50・500・501 件で 1 回・1 回・2 回）、一覧と C5 の問い合わせの回数、実行計画（採番・一覧・見張りに、表そのものの全件の走査がないこと。日の候補は覆い索引の走査を許す）、`slipKey` の往復と解析できない文字（null）、口の足し合わせ、`slipWriteTransaction` の変換（一意違反・外部キー違反が conflict、CHECK 違反が unexpected）。（NFR7.27・NFR9.11・NFR9.12・NFR2.8）

### D. 業務の規則（サービス・見張り・参照・記録）

- [x] **Step 7: 検査・採番・サービスを実装**。`validateSlipInput.ts`（BR40.2 の検査。誤りは欄ごとにすべて集める。旧システムの文を使う。製造量は `checkDecimal`・`decimalCompare`・`isPositiveDecimal`・`toFixedDecimalText`）、`slipTarget.ts`（宛先の形の検査。伝票No を含む）、`numbering.ts`（BR41.1・BR41.2。上限 999・9999 で conflict）、`slipService.ts`（書き込みの型 = 1 つの取引の中で、予定の確認〔u4 の `getPlan`。なければ conflict〕→ 契約・配合を写す → 伝票No → 当日伝票累計台数 → 保存。BR40.3・BR41.4・BR42.1・BR43.1。サービスは権限を確認しない。`hooks`）。（AC4.1.x・AC4.2.2・AC4.2.3・AC4.2.4）
- [x] **Step 8: 参照・見張り・記録・起動の確認を実装**。`reference.ts`（C5: getSlip・listSlipsByDate・listSlipDates・findSlips・listSlipsOfPlan。画面の一覧の施工者名・現場名・配合番号は u3 の `getMixesAndContracts`。出荷日の省略時の既定の日は `Today`）、`guards.ts`（u4 の口への見張り `PlanUsageGuard`・`registerSlipGuards`）、`portCheck.ts`（`verifySlipPortRegistrations`・`SlipPortCheckError`・`SLIP_PORT_EXPECTED = ['u6']`）、`operationLog.ts`（`withOperationLog`。`slip.write`。操作・キー・結果・時間だけ）、`limits.ts`、`module.ts`（`createSlipModule`・`SlipModule`）、`index.ts`（公開の入口: `registerSlipRoutes`・`registerSlipGuards`・`createSlipUsagePort`・C5 の参照・`formatSlipKey`・`parseSlipKey`・`SlipUsageGuard` の型・`SLIP_UNIT`・起動の確認）、`logger.ts` の伏せる項目の追加。（BR42.1・BR43.2・BR43.3・BR44.1・BR46.1・NFR8.47・NFR8.49・NFR8.50・NFR7.31）
- [x] **Step 9: 業務の規則のテスト**。サービスと参照で 28 件以上、BR40〜BR46 の各規則に少なくとも 1 件（規則とテストの対応表を、`code-summary.md` に作る）。採番（同じ予定で伝票No が増える・予定をまたいで当日伝票累計台数が通しで増える・欠番を埋めない・最大を削除すると再利用・999 と 9999 の上限で conflict）、予定がないとき conflict・契約と配合が予定から写ること・本文の契約・配合を受けないこと、修正できる項目だけ（予定・番号を送っても変わらない）、バッチがあっても修正できること、削除（バッチがあれば in_use・件数つき。なければ削除）、削除の取引の中でバッチの件数を数え直すこと（`db.inTransaction` が真。確認のあとにバッチが足されたことにする）、途中の失敗で何も残らないこと・番号が使われないこと、u4 の口への見張りの数え（予定の削除が in_use になる・契約と配合の使用状況に「出荷実績」の件数が出る）、表示日の既定（伝票がある最新の日・なければ今日・今日の伝票がなければ空。`Today` を差し替える）、`findSlips` の範囲（出荷日・出荷No・枝番・伝票No の端）、起動の確認（u4 の口に `u5` がなければ止まる。u5 の口に `u6` がなければ止まる。`registerGuards` で `u6` の Bin を先に登録する手順。成功側の対照は `createSlipModule` に直接 `u6` の代わりの見張りを登録して確かめる）、記録に入力の値が出ないこと（想定外の失敗を含む）。（AC4.1.x・AC4.2.x・BR40〜BR46）

### E. API（経路・本文の検査・組み立て）

- [x] **Step 10: 経路と組み立てを実装**。`schemas.ts`（本文・宛先のスキーマ）、`routes.ts`（C8 の 5 操作 `SLIP_OPERATIONS`。すべて `auth: 'required'`。`bodyLimit` 64KB）。`app.ts`・`main.ts` の組み立て（前提 4・5）。（AC1.2.x・C8・NFR8.43〜NFR8.46・NFR8.48）
- [x] **Step 11: API のテスト**。Fastify の `inject` で、5 操作それぞれの成功と主な失敗の状態（400・401・404・409）。**一般の Session で登録・修正・削除が成功すること**（NFR8.43）。ログインなしで 401。形の誤った宛先が 400、存在しない伝票が 404、存在しない予定への登録が 409。JSON でない本文・大きすぎる本文が 400 でデータが変わらないこと。応答に内部の情報が出ないこと。口・見張り・C5 が OpenAPI に出ないこと（NFR8.48）。同時の登録のテスト（`scalability-design.md` §2 の 3 段。第 2 の接続〔`busy_timeout = 0`〕・`afterChecks` からの入れ子の登録・`beforeInsert` からの入れ子の登録で外側が conflict）。起動のテスト（既定の一覧で起動して、伝票を持つ予定の削除が in_use になる〔`SLIP_UNIT` の足し忘れの検出〕。`slip-port-check` の記録）。操作の一覧（C8）と実装の突き合わせのテストに u5 が入ること。（NFR2.7〜NFR2.9・NFR7.31・NFR8.50）

### F. 画面

- [x] **Step 12: 画面 S-3 を実装**。`src/web/slip/`: 表示する出荷日の選択、予定の選択（その日の予定。なければ促す文）、入力欄（予定・車番・製造量・発時刻。選択した伝票では予定・番号を読み取りだけ）、一覧（幅に応じて表とカード。列は発時刻・出荷No・伝票No・車番・施工者・現場・配合・製造量・当日伝票累計台数）、登録・新規入力に戻す・削除・納入書（移り先の画面〔u7〕がないあいだは移らない）、登録・修正・削除のあとの動き（BR44.2）。u1 の共通の枠と、u3・u4 の共通の部品（`useMasterEditor`・`useRowSelection` など）で使えるものは使う（使えなければ u5 で小さく足す）。経路は `React.lazy` で分ける。10 進の入力は文字のまま扱う。API の呼び出しは `src/web/slip/api.ts` に集める。`App.tsx` に経路を足す（前提 9）。（US4.1・US4.2・S-3・NFR3.8・NFR4.5）
- [x] **Step 13: 画面のテスト**（Testing Library）。一覧の状態（読み込み中・0 件の文・その日に予定がない文と登録できないこと・失敗と再読み込み）、行の選択で予定・番号が読み取りだけになり「新規入力に戻す」で戻ること、登録（確認の文に番号を出さないこと）・削除（既定は「いいえ」）の確認、欄ごとの誤りと入力済みの内容が消えないこと、登録のあとに、表示日がその日になり行が選ばれ、番号が知らせに出ること、バッチがあるときの削除の拒否の文、表示日の切り替えで新規入力に戻ること、「納入書」で伝票を選んでいないときの文、キーボード（Tab・Enter・矢印）と文字とアイコンの状態の表示、幅に応じた表とカード。（NFR3.8・NFR4.5）

### G. 規則の機械的な守り・時間・ビルド

- [x] **Step 14: 禁止の規則と時間のテスト**。ESLint の Node API で、メモリ上の文字列を検査するテスト（`tests/u5/server/lintRules.test.ts`）: `src/server/slip/**` で `Number(...)`・`parseFloat`・単項の `+` が失敗すること、`src/web/slip/**` で `dangerouslySetInnerHTML` が失敗すること、SQL の文字列に値を連結するコードが失敗すること。時間のテスト（`tests/u5/timing/`。直列・カバレッジなし）: 伝票 5 万件（予定 1 万件）の規模で、読み出し 200 回の平均 50 ミリ秒以内（`findSlips` は 1 日と 1 か月と、日付を絞らない 1 つの出荷No。表示日の候補を含む）、書き込み 100 回の平均 200 ミリ秒以内、採番・一覧・見張りの数えの実行計画に表そのものの全件の走査がないこと。（NFR9.10・NFR9.12・NFR9.13・NFR7.27）
- [x] **Step 15: 確認を通す**。`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。u1・u2・u3・u4 のテストが、前提の 1 件の期待の更新のほかは、変わらず通ること。画面のファイルの大きさのテスト（u1 NFR3.5）が通ること。`npm audit` で高い重大度の指摘がないこと（接続できなければ、飛ばしたことを記録）。時間のテストを `npx vitest run --project timing` でも確かめ、u2 の時間のテストが失敗する場合は、CPU を使い続けている別のプロセスがないかを確かめて報告する（目標を下げない）。（NFR6.6）

### H. 文書と追跡

- [ ] **Step 16: 文書と追跡**。`code-summary.md`（作ったもの・テストの数・規則とテストの対応表・u1・u3・u4 への追加の一覧・既存テストの期待の更新・設計からの変更）、`traceability.json`（AC・BR との対応。対応先は 1 つのファイルだけを書く）、`source-manifest.json`（`src/server/slip/`・`src/web/slip/`・`tests/u5/` と、変更した u1・u4 のファイルと設定）。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC4.1.1・AC4.1.3（登録・桁の検査） | Step 5・7・9・10・11・12・13 |
| AC4.1.2（予定がない日の案内・予定から選ぶ） | Step 8・12・13 |
| AC4.1.4（同時の登録で番号が重ならない） | Step 5・7・9・11 |
| AC4.2.1（一覧・表示日） | Step 5・8・9・12・13 |
| AC4.2.2（修正） | Step 7・9・11・12・13 |
| AC4.2.3（バッチがあるときの削除の拒否） | Step 7・8・9・11・12・13 |
| AC4.2.4（欠番・最大の再利用） | Step 5・7・9 |
| AC4.2.5（納入書ボタン） | Step 12・13 |

正確な対応は、Step 16 の `traceability.json` で、`functional-design/traceability.json` と同じ表にする。対応先は、単一のファイル 1 つだけを書く（複数のファイルを並べない）。

## 品質の目標（要件の値。下げない）

プロジェクト全体で行 80% 以上（`npm run check`）。u5 のコード（`src/server/slip/**`・`src/web/slip/**`）にも行 80% 以上。読み出し 50 ミリ秒・書き込み 200 ミリ秒（平均。NFR9.10・NFR9.13）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`・`traceability.json`、`nfr-requirements/*.md`、`nfr-design/*.md`、`inception/contract-design/contract-summary.md`（C0・C1・C3・C4・C5・C7・C8・C9）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- u4 の `code-generation/code-generation-plan.md`・`code-summary.md`（実装まで通った最終版。手本と、実装の途中で分かった事実）。
- `team.md`（develop ブランチ、test-after、80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- ファイルの分け方・名前は目安で、実装のときに、依存の向き（`logical-components.md` §2）を保つ範囲で調整してよい。
- u3・u4 の共通の部品（`useMasterEditor`・`useRowSelection` など）が、伝票の画面（選んだ行の読み取りだけの欄・予定の選択）に使えるかは、実際の作りで確かめる。
- 行値の `IN` が、導入した SQLite（3.54.1）で使えることは確認済み（u4）。
- 旧システムの文（BR40.2 など）は、`rules.md` に書いた文を使う。
- 旧アプリの数値との突き合わせ・伝票 36 件の取り込みは、u8 で行う。
- 「納入書」ボタンの移り先（u7 の S-5a）がないあいだは、移らない。u6 が組み込まれるまで、伝票の使用状況の口に登録者がなく、バッチの件数は常に 0。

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

u5 は、データの層・リポジトリ・業務の規則・API・画面のすべての層を持つ。手順は、契約の層の順（データの層 → リポジトリ → 業務の規則 → API → 画面）に、実装とテストを並べた（Step 3〜13）。設定は Step 1・2・14・15、文書は Step 16。
