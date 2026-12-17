# コード生成の計画 — u6-dynamic-load

## Summary

- Builds: 動荷重（バッチ・バッチのビン別の明細）の、保存・検査（バッチ単位・明細の行）・当日累計バッチ数とバッチ数の重複の防止・明細の入れ替え・削除・下流への参照（C6 `listBatchesOfSlips`）・u3 のビンの口と u5 の伝票の口への見張りの登録、画面 S-4 動荷重
- Touches: 新規は `src/server/batch/`、`src/web/batch/`、`tests/u6/`。u1・u3・u4・u5 への追加は、`src/server/db/schema.ts`（表 2 つと索引 1 つ）、`src/server/app.ts`・`src/server/main.ts`（組み立て・見張りの登録・`DYNAMIC_LOAD_UNIT`）、`src/server/logger.ts`（伏せる項目）、`src/web/App.tsx`（経路 `/batches`。メニューの項目は最初からある）、`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`tsconfig.web.json`、既存テスト 3 件の期待の値（`tests/u1/server/database.test.ts`・`tests/u4/server/guard.test.ts`・`tests/u5/server/guard.test.ts`）
- Tests: 約 145 件（表・保存の層・規則・API・起動・記録・画面・禁止の規則・時間。Vitest）。全体で行 80% 以上を `npm run check` で確かめる

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u6`（`unit-test-instructions.md`）。

## 前提と、この計画が変えるもの

- 使う技術・書き方の規則は、`nfr-requirements/tech-stack-decisions.md`（T41〜T46）、`nfr-design/` の 5 つの設計と `logical-components.md` のとおり。依存の向きは `logical-components.md` §2 の図（逆向きなし）。u5 の作り（`createSlipModule`・`withOperationLog`・`keyTupleQuery`・`reference.ts`・`routes.ts`・`slipTransaction.ts`・`guards.ts`・`src/web/slip/`）を手本にし、使えるものは使う。u2（`src/calc`）は使わない（u6 は計算しない）。
- **データの要素（名前を挙げる。要件・規則が求めるもの）**:
  - 表 `batches`: 列は出荷日・出荷No・枝番・伝票No・バッチ数（主キー。伝票のキー + バッチ数。BR51.4）、当日累計バッチ数（(出荷日, 当日累計バッチ数) の一意。BR51.2・BR51.4）、計量時刻（`HH:mm`。BR50.2）、練量（小数 2 桁の文字。BR50.2）。伝票の表への外部キー（RESTRICT。BR53.3 の保存先の裏付け）。範囲の CHECK（バッチ数 1〜99・当日累計バッチ数 1〜999・出荷No 1〜999・枝番 1〜99・伝票No 1〜999・計量時刻の形と範囲・練量の形と 0 でないこと）。
  - 表 `batch_lines`: 列はバッチの 5 列とビン番号（主キー）、設定値・計量値（10 進の文字。BR52.2・BR52.3）、表面水率（10 進の文字か NULL。BR52.4）。バッチへの外部キー（CASCADE。BR53.1・BR52.5）、計量ビンの表への外部キー（RESTRICT。BR53.2 の保存先の裏付け）。ビン番号 1〜13 と、値の書式の CHECK。
  - 索引 `idx_batch_lines_bin_number`（ビン番号）: ビンの見張りが明細の行数を 1 回の問い合わせで数えるため（BR53.2・NFR9.17）。これだけを足す。
  - 上流の文書（`entities.md`・`tech-stack-decisions.md` T41）が求めるものだけで、計画が足す要素はない（このため `Adds:` の行も `## Assumptions` の節も置かない。下の「Assumptions & Open Questions」は、確かめる点の一覧）。
- u1・u3・u4・u5 の設定・コードへの追加は、次の 8 点だけ（u1〜u5 のテストは、下の 3 件の期待の値を除き、変えずに通ること）:
  1. **`src/server/db/schema.ts`**: `STATEMENTS` の最後（伝票の表・計量ビンの表のあと）に、`batches`・`batch_lines` の `CREATE TABLE IF NOT EXISTS` と `idx_batch_lines_bin_number` の `CREATE INDEX IF NOT EXISTS` を足す（冪等）。Step 3。
  2. **`REDACT_PATHS`（`logger.ts`）**: 名前の一覧に `settingValue`・`measuredValue`・`surfaceWaterRate`・`batchVolume`・`weighTime`・`lines` を足す（`flatMap` で直下と `*.` の形）。Step 8。
  3. **`AppDeps.batch`（`app.ts`）**: `batch?: BatchModule` を足し、渡されたときだけ `registerBatchRoutes` を呼ぶ。Step 10。
  4. **`main.ts`**: `createBatchModule(db, master, slip)` を作り、`registerBatchGuards(guardPort, slip.port, batch)` を、`options.builtInUnits === undefined` のときだけ、u5 の登録のあと・確認（`verifyGuardRegistrations`）の前に呼ぶ。`buildApp` に `batch` を渡す。組み込みの一覧を `[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT, DYNAMIC_LOAD_UNIT]` にする。**`BUILT_IN_UNITS` は空のまま**（u3・u4 のテストが `toEqual([])` で縛っている）。`reasonOf` と `StartOptions` は変えない（新しい例外の種類がない）。Step 10。
  5. **`eslint.config.js`** は 4 種類: ①10 進の禁止の区画（`Number`・`parseFloat`・単項 `+`・`.toNumber()`）に `src/server/batch/**/*.ts`、②`dangerouslySetInnerHTML` の禁止の区画に `src/web/batch/**/*.{ts,tsx}`、③テストの node の区画に `tests/u6/server/**`・`tests/u6/support/**`・`tests/u6/timing/**`、④テストの browser の区画に `tests/u6/web/**/*.{ts,tsx}`。u3〜u5 の区画の規則を、すべて含める。Step 2・14。
  6. **`vitest.config.ts`** は 3 か所: ①`coverage.thresholds` に `src/server/batch/**`・`src/web/batch/**` の行 80% を 2 行、②`TIMING_SENSITIVE` に `tests/u6/timing/**/*.test.ts`（`timing` の include は `TIMING_SENSITIVE` を使うので、別に足さない）、③`server` の include に `tests/u6/server/**/*.test.ts`、`web` の include に `tests/u6/web/**/*.test.{ts,tsx}`。Step 2。
  7. **`tsconfig.server.json`・`tsconfig.web.json`** の `include`: サーバー側に `src/server/batch`・`tests/u6/server`・`tests/u6/support`・`tests/u6/timing`、画面側に `src/web/batch`・`tests/u6/web`。Step 1。
  8. **`src/web/App.tsx`**: `BatchesScreen` を `React.lazy` で読み込み、経路 `/batches` を、`*`（見つからない）の前に足す。**`src/web/screens/menuItems.ts` は変えない**: 確かめたところ、`{ id: 'batches', label: '動荷重（表面水含む）', path: '/batches' }` が最初からある（33 行目）。Step 12。
- u3・u4・u5 の公開の入口（`src/server/master/index.ts`・`src/server/plan/index.ts`・`src/server/slip/index.ts`）は変えない（u6 が使うものは、どれもすでに出ている）。`src/server/master/guardCheck.ts`（`BUILT_IN_UNITS = []`・`EXPECTED_REGISTRANTS.Bin = ['u4','u6']`）、`src/server/slip/**`（`SLIP_PORT_EXPECTED = ['u6']`）、`src/server/plan/**` も変えない。`decimalCodec.ts` も変えない。
- **既存テストの期待の値の更新は、ちょうど 3 件**（実際のテストを読んで確かめた。`logical-components.md` §3 のとおり）:
  1. `tests/u1/server/database.test.ts` の表の一覧（`toEqual` の配列。26〜47 行目あたり）: `batch_lines`・`batches` を、`bins` の前に足す（名前順。`batch_` の `_` が `batche` の `e` より前なので、`batch_lines` が先）。計 12 表になるので、30 行目のコメントの表の数（「10 表」）も直す。
  2. `tests/u4/server/guard.test.ts` の、起動を通すテスト「既定で起動でき、u4 の見張りが登録され、guard-check と plan-port-check の行が出る」（254 行目〜）の `kinds`（261 行目）: `Bin: ['u4']` を `Bin: ['u4', 'u6']` にする（配列は完全一致で比べられるため）。`Contract: ['u4']`・`Mix: ['u4']` は変わらない。同じファイルの 36 行目の、ハーネスで作った口の `registrants()` の期待（`Bin: ['u4']`）は、ハーネスが u6 を登録しないので変えない。
  3. `tests/u5/server/guard.test.ts` の、起動を通すテスト「既定で起動でき、slip-port-check の行が出て、plan-port-check の registrants に u5 が含まれる」（204 行目〜）の `slip-port-check` の `registrants: []`（211 行目）を `['u6']` にする。同じファイルの 143 行目（直接呼ぶテスト）の `registrants: []` は変えない。
- **ほかの既存テストへの影響の確かめ**: Step 1 で、`tests/` 全体を、`/batches`・`menu-item-batches`・`u6`・`DYNAMIC_LOAD`・`batches`・`batch_lines`・`slip-port-check`・`guard-check` で、もう一度検索し、上の 3 件のほかに影響がないことを確かめて `code-summary.md` に書く。この計画を書くときの検索（`tests/u1`〜`tests/u4` で `/batches`・`menu-item-batches`・`DYNAMIC_LOAD`・`u6`）では、見つからなかった。`tests/u5` で見つかった `u6` は、いずれもテスト用の見張りか、`SLIP_PORT_EXPECTED` の期待で、変わらない。u1 の `/api` の操作の一覧と実装の突き合わせのテスト（NFR8.20）には、u6 の 5 操作が入るので、Step 11 と 15 で通ることを確かめる。`tests/u1/web/authFlow.test.tsx` が未定義の経路として `/batches` を使っていないことも、この検索で確かめる。
- 設計のレビューで出た、次の決定を、実装に反映する（`nfr-requirements/`・`nfr-design/` の文書に書いた）:
  - 登録・修正・削除は、`runWriteTransaction`（`BEGIN IMMEDIATE`）の中で、検査 → 保存の順。単一接続では取引がなくても直列で、取引が効くのは第 2 の接続（`busy_timeout = 0`）。制約は取引を使わない書き込みへの最後の裏付け。
  - 制約の違反の変換（`batchWriteTransaction`）: u3 の `writeTransaction` は一意・主キー違反を戻り値の `duplicate`（field なし）で返し、外部キー違反を `StoreError('constraint')`（`sqliteCode` が `SQLITE_CONSTRAINT_FOREIGNKEY`）で投げる。u6 は一意・主キー違反を **duplicate のまま返し**（u5 の `slipWriteTransaction` と違い conflict にしない。BR51.4）、外部キー違反だけを conflict にする。CHECK・NOT NULL の違反は unexpected のまま。field のない duplicate は、画面で全体の誤りとして出す。
  - バッチの更新は `UPDATE`。`INSERT OR REPLACE`・`ON CONFLICT ... REPLACE` を使わない（明細が `CASCADE` で消えるのを避ける）。
  - 見張りは別々の 2 つの型: u3 の `DeletionGuard`（ビン。件数は明細の行数）と、u5 の `SlipUsageGuard`（伝票。件数はバッチの数）。どちらも読むだけで、読めないキーは問い合わせをせず 0 件。
  - `createBatchModule(db, master, slip, hooks?)` の `hooks`（`afterChecks`・`afterBatchWrite`・`beforeLineWrite`）は、テスト用の差し込み。本番は渡さない。u6 に自分の口・起動の確認の部品はない。
  - 書き込みの記録の event は `batch.write`（操作は `batch.create`・`batch.update`・`batch.delete`）。操作・キー・結果・時間だけを出す。
  - `listBatchesOfSlips`（C6）は、伝票のキーを重複を除いて 500 件ずつに分け、行値 `IN` で、バッチ 1 回・明細 1 回。入力は `SlipKey` の配列。形が正しくないキーは読まない。行値 `IN` の入れ物は、u5 の `KeyTupleQuery`（3 列）と同じ作りを、4 列にして `src/server/batch/keyTupleQuery.ts` に置く（u4・u5 は変えない）。
  - 画面の読み出しの問い合わせ回数は、一覧が 7 回以内（出荷日を指定しても省略しても）、バッチ 1 件が 4 回以内。
  - 明細の書式の CHECK が SQLite の文字の関数で書けない部分は、アプリの検査だけに任せ、書けた範囲に留める（Step 3 で確かめ、結果を `code-summary.md` に書く）。
- **u5 の実装で分かったことの反映**（画面と記録）:
  - **表示する出荷日は、自由に打てる日付の入力欄**を持つ（候補の選択だけにしない。BR54.1）。入力途中の文字（日付として成り立たない間）では読み出さず、実在する日付（年 2000〜2099）になったときだけ読み出す。入力途中の値を、そのまま記録・応答に出さない。
  - **移り先のユニットがまだない経路の扱い**: S-4 には、ほかのユニットの画面への移動はない（u5 の「納入書」にあたるものはない）。伝票がない日の案内（「先に「出荷実績」の画面で…」）は、文だけで、リンクにしない（`/slips` は u5 で作られているので、移動を足すかは依頼者の判断。足さない）。u7 への移動もない。移り先のない経路を作らないことを、画面のテストで確かめる。
  - **選択が消えたときの扱い**: 表示日を変えたとき・一覧を読み直したとき・削除したとき・ほかの利用者が削除していた（`not_found`）とき、選んでいたバッチが一覧になければ、選択を外し、その日の先頭のバッチを表示する（なければ空・見るだけ。BR54.3）。選んだ行に結びついた入力欄の内容を、残さない。
  - **入力の誤りの文字をログに出さない**: 検査の文・記録に、入力の値（設定値・計量値・表面水率・練量・計量時刻・車番・伝票のキーの文字）を入れない。`REDACT_PATHS` の追加と、「想定外の失敗」の記録でも値が出ないことのテストで確かめる。
  - **S-4 での伝票の選び方（機能設計の確認）**: 機能設計（`functional-spec.md` W2・W3・BR54.2）は、伝票を、**表示している出荷日の伝票の選択肢**（その日の伝票。画面の読み出しが 1 回で返す）から選ぶ形にしている。別の日の伝票を選ぶには、**表示する出荷日を変える**（候補から選ぶか、日付を入力する）。日付の入力で切り替えられる（W2。「候補から選ぶか、日付を入力して」）。したがって、伝票を選ぶ専用の検索・別の日の伝票を直接引く操作は作らない（機能設計にない）。修正のときの伝票・バッチ数は読み取りだけ（BR52.5）。
- 追加のライブラリは入れない。
- コードに、実在の取引先名・単価・車両の番号を書かない（project.md）。テストの値は、架空のもの（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` の車番、設定値・計量値は手で決めた数）だけ（NFR5.5）。
- 1 つのファイルは 800 行以内、1 つの関数は 50 行以内、入れ子は 4 段以内（チームの決まり）。特に `validateBatchLines`・`BatchesScreen`・`useBatchEditor` は、行数を見て分ける。経路の登録の関数が 50 行を超えるときは、宣言の表を分ける。

## 実装の手順

### A. 準備（構成の骨組みとテストの実行環境）

- [x] **Step 1: 構成の骨組み**。`src/server/batch/`・`src/web/batch/`・`tests/u6/{server,web,timing,support}/` を作り、`tsconfig.server.json`・`tsconfig.web.json` の include に足す（前提 7）。既存テストの事前の確認（前提の「ほかの既存テストへの影響の確かめ」。`tests/` 全体の検索）をして、結果を `code-summary.md` に書く。
- [x] **Step 2: テストの実行環境**。前提の 5（ESLint のテストの区画。③④）と 6（vitest.config の 3 か所）を入れる。`npx vitest run tests/u6` が実行できることを確かめる（最初のテストの前に）。テストの共通の部品（`tests/u6/support/`）に、`harness.ts`（本物の SQLite に u3・u4・u5・u6 の部品一式を作る `setupBatch`。管理者・一般・なしの Session。架空のバッチの入力の作り手。本物の u6 の見張りを `registerBatchGuards` で登録する）、第 2 の接続を開く道具（一時ファイルのデータベース。`busy_timeout = 0`）、`seedBulk.ts`（`seedBulkBatches`。伝票 5 万件・バッチ 20 万件・明細 200 万行。架空の値。アプリを通さず、準備した文で、1 つの取引で入れる）を置く。実行計画の確認（`explain.ts`）と問い合わせの回数を数える道具（`queryCounter.ts`）は、`tests/u4/support/` のものを import して使い、複製しない（`logical-components.md` §4 の「そのまま使えるなら、複製しない」）。

### B. データの層（表）

- [x] **Step 3: 表を実装**。`src/server/db/schema.ts` に、前提の「データの要素」のとおり、`batches`・`batch_lines`・`idx_batch_lines_bin_number` を足す。練量・設定値・計量値・表面水率の CHECK は、`CAST` を使わず、文字のまま比べる。書けた範囲と書けなかった範囲（`GLOB`・`length`・`instr` で書けない部分）を記録する。`tests/u1/server/database.test.ts` の表の一覧に `batch_lines`・`batches` を足し、コメントの数を直す（既存テスト 1 件目）。（NFR1.11・NFR2.12・NFR7.34・NFR7.36〜NFR7.38・BR51.4・BR52.x）
- [x] **Step 4: データの層のテスト**（実装のあとに実行）。表の作成が冪等であること（2 回実行）、主キー・一意（(出荷日, 当日累計バッチ数)）・CHECK（バッチ数・当日累計バッチ数・出荷No・枝番・伝票No の範囲外、計量時刻〔`24:00`・形の誤り・空〕、練量〔`0.00`・`100.00`・形の誤り〕、設定値・計量値の桁、表面水率の桁、ビン番号 0 と 14）、伝票への外部キー（存在しない伝票への挿入の拒否・バッチがある伝票の削除の拒否）、ビンへの外部キー（明細があるビンの削除の拒否）、バッチの削除で明細が一緒に消えること（CASCADE）、索引 `idx_batch_lines_bin_number` があること、伝票の表がなければバッチの表を作れない順序の確認。（NFR1.11・NFR7.34・NFR7.36）

### C. リポジトリ（保存と読み出し）

- [x] **Step 5: ストア・キー・変換の包みを実装**。`batch/batchStore.ts`（固定の SQL・準備した文の使い回し。一覧〔出荷日で絞り、計量時刻・当日累計バッチ数・出荷No・枝番・伝票No・バッチ数の順〕・1 件・バッチ数の重複の検査・当日累計バッチ数の重複の検査・伝票ごとの最大・出荷日ごとの最大・挿入・`UPDATE`・削除・見張りの数え〔伝票ごとのバッチの件数〕・C6 用の行値 `IN`）、`batch/lineStore.ts`（バッチごとの明細・挿入〔1 行ずつ〕・バッチごとに消す・ビンごとの数え・C6 用の行値 `IN`）、`batch/keyTupleQuery.ts`（4 列の入れ物。500 件ずつ）、`batchKey.ts`（`batchKeyText`）、`batchTransaction.ts`（`batchWriteTransaction`）、`limits.ts`、`types.ts`。（NFR9.14〜NFR9.18・NFR2.12）
- [x] **Step 6: ストアのテスト**。保存・読み出し・`UPDATE`・削除、一覧の並び（計量時刻・当日累計バッチ数・出荷No が 10 以上のとき数値の順）、重複の検査 2 つ・最大の 2 つ、明細の挿入・バッチごとに消す・ビンごとの数え、行値 `IN` の 500 件の分割（0・1・500・501 件）、実行計画（一覧・重複の検査・最大・見張りの数え・C6 の文に、`SCAN batches`・`SCAN batch_lines` で `INDEX` がないものがないこと。覆い索引の走査・並べ替えの一時の B 木は許す）、`batchWriteTransaction` の変換（一意・主キー違反が duplicate〔field なし〕のまま、外部キー違反が conflict、CHECK 違反が unexpected）。（NFR9.15〜NFR9.18・NFR2.12）

### D. 業務の規則（サービス・見張り・参照・記録）

- [x] **Step 7: 検査・サービスを実装**。`validateBatchInput.ts`（BR50.2。バッチ単位の誤りを欄ごとにすべて集める。旧システムの文。練量は `checkDecimal`・`isPositiveDecimal`・`toFixedDecimalText`）、`validateBatchLines.ts`（BR52.1〜BR52.4。行数・文字数の上限が先。ビンの区分・小数桁〔u3〕と宛先の既存の明細を受け取り、「保存済みの値と同じ値」を 10 進の比べ方で判定する。文に入力の値を入れない）、`batchTarget.ts`（宛先の形の検査。`digitsToInt`・`isValidShipDate`）、`batchService.ts`（登録・修正・削除。書き込みの型 = 1 つの取引の中で、伝票の確認〔u5 の `getSlip`。なければ conflict。BR50.3〕→ 明細のビンの確認 → バッチ数の重複 → 当日累計バッチ数の重複 → 保存 → 明細〔設定値が入っている行だけ。BR52.5〕。重複の文の「次の番号」は、重複で失敗する経路でだけ求める。`hooks`）。サービスは権限を確認しない。（AC5.1.x・AC5.2.3・BR50〜BR53.1）
- [x] **Step 8: 参照・見張り・記録・入口を実装**。`reference.ts`（C6 `listBatchesOfSlips`。重複を除く・伝票のキー順・バッチ数順・明細はビン番号順・形が正しくないキーを捨てる・空なら問い合わせなし。BR55.1）、`screenReader.ts`（画面の読み出し `listForScreen`・`getBatch`。u5 の `listSlipDates`・`listSlipsByDate` と u3 の `listBins`・`getBins`・`getMixesAndContracts` で材料を足し、バッチ数・当日累計バッチ数の初期値を、読み出したバッチから求める。上限を超えるときは空。BR51.1・BR51.2・BR54.1・BR54.2）、`guards.ts`（`createBinGuard`・`createSlipUsageGuard`・`registerBatchGuards`。BR53.2・BR53.3）、`operationLog.ts`（`withOperationLog`。`batch.write`）、`module.ts`（`createBatchModule`・`BatchModule` = `{ batches, reference, screen, binGuard, slipGuard }`）、`index.ts`（公開の入口: `registerBatchRoutes`・`BATCH_OPERATIONS`・`createBatchModule`・`BatchModule`・`BatchModuleHooks`・`BatchReference`・`registerBatchGuards`・`DYNAMIC_LOAD_UNIT`〔値 `'u6'`〕・型。ストア・検査・入れ物は公開しない）、`logger.ts` の伏せる項目の追加（前提 2）。（BR53.2・BR53.3・BR54.x・BR55.1・NFR8.52・NFR7.37・NFR7.38）
- [x] **Step 9: 業務の規則のテスト**。サービス・参照・見張りで 40 件以上、BR50〜BR55 の各規則に少なくとも 1 件（規則とテストの対応表を、`code-summary.md` に作る）。バッチ単位の検査（欄ごとの誤りの集め・練量の範囲・計量時刻・上限）、伝票がないとき conflict・本文の伝票のキーを使わず宛先だけを使うこと、バッチ数の重複・当日累計バッチ数の重複（field つきの duplicate。修正では自分を数えない）、欠番を詰めないこと（最大を削除すると初期値が同じ番号）、初期値が上限を超えると空、明細の行（使用中 + 登録済みのビン。ビンがマスタにない・使用しないビン・同じビンが 2 回、が invalid_input）、設定値と計量値の対・1 ビン以上・桁（整数 5 桁・ビンの小数桁。登録済みの値と同じ値〔「1.50」と「1.5」〕なら小数桁が多くても通る）、表面水率は骨材だけ（骨材でない行の誤りは 1 件だけで、対の誤りを重ねない）、明細の入れ替え（空欄に直した行が消える）、削除（制限なし・明細も消える・なければ not_found）、途中の失敗で何も残らないこと（`beforeLineWrite` から投げる）、ビンの見張り（明細の行数・読めないキーは 0 件・本物の登録で u3 のビンの削除が in_use になる）、伝票の見張り（バッチの件数・本物の登録で u5 の伝票の削除が in_use になる）、C6 の境界（キー 0・1・500・501・同じキー 600 件・形が正しくないキーだけ、で問い合わせの回数が 0・2・2・4・2・0 回）・並び・保存した 10 進の文字のままであること、画面の読み出しの回数（一覧 7 回以内で、バッチが 10 件の日と 100 件の日で同じ。バッチ 1 件が 4 回以内）、記録に入力の値が出ないこと（想定外の失敗を含む）。（AC5.1.x・AC5.2.x・BR50〜BR55）

### E. API（経路・本文の検査・組み立て）

- [x] **Step 10: 経路と組み立てを実装**。`schemas.ts`（本文・宛先のスキーマ。形だけ）、`routes.ts`（C8 の 5 操作 `BATCH_OPERATIONS`。すべて `auth: 'required'`。`bodyLimit` 64KB。`GET /api/batches` は `shipDate` を省略できる）。`app.ts`・`main.ts` の組み立て（前提 3・4）。`main.ts` の変更後、`registerBatchGuards` を呼ぶ位置が、u5 の登録のあと・確認の前であることを、読んで確かめる。（AC1.2.x・C8・NFR8.43〜NFR8.46・NFR8.52）
- [x] **Step 11: API・起動・記録のテスト**。Fastify の `inject` で、5 操作それぞれの成功と主な失敗の状態（400・401・404・409）。**一般の Session で登録・修正・削除が成功すること**（BR50.1）。ログインなしで 401。形の誤った宛先が 400、存在しないバッチが 404、存在しない伝票への登録が 409（conflict）、重複が 409（duplicate・field つき）。JSON でない本文・大きすぎる本文・13 行を超える明細が 400 でデータが変わらないこと。応答に内部の情報が出ないこと。同時の登録のテスト（第 2 の接続〔`busy_timeout = 0`〕で `SQLITE_BUSY`・`afterChecks` からの入れ子の登録で同じ番号の外側が duplicate・取引なしの直接の書き込みで制約が働くこと。`scalability-design.md` の 3 段）。**起動のテスト**: 一覧を渡さない既定の起動で、`guard-check` の `kinds` に `Bin: ['u4','u6']` が出て、`slip-port-check` の `registrants` が `['u6']` で、`missing` が空であること。既定の一覧で、バッチがある伝票の削除が in_use になり、明細があるビンの削除が in_use になること（`DYNAMIC_LOAD_UNIT` の足し忘れの検出）。失敗側の確認は、`builtInUnits` を明示し、`registerGuards` で u4 と u6 の `Bin`（と u4 の `Contract`・`Mix`）を先に登録して u3 の確認を通したうえで、u5 の口に u6 がないと `SlipPortCheckError` で止まること（`registerGuards` には u5 の口が渡らないため、止まる側だけを確かめる）。成功側の対照は、`createSlipModule` に本物の `registerBatchGuards` で登録して `verifySlipPortRegistrations` が通ることで確かめる。操作の一覧（C8）と実装の突き合わせのテストに u6 が入ること。記録のテスト（`batch.write` の項目・値が出ないこと）。（NFR2.12・NFR7.37・NFR7.38・NFR8.52）

### F. 画面

- [x] **Step 12: 画面 S-4 を実装**。`src/web/batch/`: `types.ts`・`api.ts`（API の呼び出しを集める）・`batchChecks.ts`（行ごとの検査 `checkLine`。1 つの欄の入力で、その行だけを調べる）・`batchLines.ts`（`padDecimal`〔ビンの小数桁まで 0 を足す。保存した桁が多いときはその桁。文字の操作だけで `Number` を使わない〕・行の状態・Enter の移動〔右の欄へ・行末で次の行の先頭へ・表面水率が入力できない行を飛ばす〕）、`BatchFields.tsx`（伝票の選択・当日累計バッチ数・バッチ数・計量時刻・練量）、`BatchLinesTable.tsx`（明細の表。行ごとに `React.memo`。横にスクロールできる枠に入れる）、`BatchList.tsx`（幅に応じて表とカード）、`useBatchData.ts`（読み出し。**表示する出荷日は、候補の選択と、自由に打てる日付の入力の両方**）、`useBatchEditor.ts`（登録・修正・削除の流れ・確認・メッセージ・選択）、`BatchesScreen.tsx`、`batch.css`。u1 の共通の枠・`onEnterMoveKeyDown`・`useRowSelection`・`ConfirmDialog`・`useSubmitGuard` と、u3〜u5 の共通の部品（`useMasterEditor` など）で、使えるものは使う（使えなければ u6 で小さく足す）。経路は `React.lazy` で分ける。10 進の入力は文字のまま扱う。`data-testid` を操作できる要素に付ける。`App.tsx` に経路を足す（前提 8）。上の「u5 の実装で分かったことの反映」（日付の自由入力・移り先のない経路・選択の外れ・入力の値をログに出さない）を、この Step で入れる。（US5.1・US5.2・S-4・NFR3.9・NFR4.6・NFR9.19・BR54.x）
- [x] **Step 13: 画面のテスト**（Testing Library）。一覧の状態（読み込み中・0 件・その日に伝票がない文と新規入力できないこと・失敗と再読み込み）、日付の入力（入力途中は読み出さない・実在する日付で読み出す・年 2000〜2099 の外は読み出さない）、行の選択で伝票・バッチ数が読み取りだけになり「新規入力に戻す」で戻ること、選んでいたバッチが一覧から消えたとき（表示日の変更・削除・`not_found`）に選択が外れて先頭のバッチが表示される（なければ空・見るだけ）こと、登録・修正の確認（既定は「はい」）・削除の確認（既定は「いいえ」）、行ごと・欄ごとの誤りと入力済みの内容が消えないこと、field のない duplicate が全体の誤りになること、登録のあとに表示日がその日になり行が選ばれること、明細の表（ビンの小数桁にそろえた表示・表面水率が骨材でない行で読み取り専用・Enter の移動で表面水率を飛ばす・13 行のうち 1 つの欄の入力で行の検査が 1 行分だけ呼ばれること）、バッチ 100 件の一覧、幅に応じた表とカード、明細の表が横にスクロールできる枠に入っていること、ほかのユニットの画面への移動がないこと、キーボード（Tab・Enter・矢印）と文字とアイコンの状態の表示、入力の値が記録・応答に出ないこと。（NFR3.9・NFR4.6・NFR9.19）

### G. 規則の機械的な守り・時間・ビルド

- [x] **Step 14: 禁止の規則と時間のテスト**。ESLint の Node API で、メモリ上の文字列を検査するテスト（`tests/u6/server/lintRules.test.ts`）: `src/server/batch/**` で `Number(...)`・`parseFloat`・単項の `+` が失敗すること、`src/web/batch/**` で `dangerouslySetInnerHTML` が失敗すること、SQL の文字列に値を連結するコードが失敗すること。時間のテスト（`tests/u6/timing/performance.test.ts`。直列・カバレッジなし。`seedBulkBatches` の規模〔伝票 5 万件・バッチ 20 万件・明細 200 万行〕）: **NFR9.14** 画面の読み出し 3 通り（出荷日を指定した一覧・省略した一覧・バッチ 1 件）を、それぞれ 200 回、平均 50 ミリ秒以内（呼ぶ日・バッチは散らす）。**NFR9.15** C6 を、1 日分の伝票で 50 ミリ秒以内、500 件で 200 ミリ秒以内、1000 件で 400 ミリ秒以内（それぞれ 50 回の平均）。**NFR9.17** ビンの見張りを 200 回（ビン 1 つを 15 万行ほどが使う）・伝票の見張りを 200 回、平均 50 ミリ秒以内で、問い合わせが 1 回。**NFR9.18** 登録 100 回・修正 100 回・削除 100 回、平均 200 ミリ秒以内（重複で失敗するまでの時間も同じ目標）。重複の検査・最大を求める文・見張りの数えの実行計画に、表そのものの全件の走査がないこと。（NFR9.14〜NFR9.18・NFR7.27）
- [x] **Step 15: 確認を通す**。`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。u1〜u5 のテストが、前提の 3 件の期待の値のほかは、変わらず通ること。画面のファイルの大きさのテスト（u1 NFR3.5）が通ること。`npm audit` で高い重大度の指摘がないこと（接続できなければ、飛ばしたことを記録）。時間のテストを `npx vitest run --project timing` でも確かめ、u2 の時間のテストが失敗する場合は、CPU を使い続けている別のプロセスがないかを確かめて報告する（目標を下げない）。（NFR6.7）

### H. 文書と追跡

- [ ] **Step 16: 文書と追跡**。`code-summary.md`（作ったもの・テストの数・規則とテストの対応表・u1・u3・u4・u5 への追加の一覧・既存テストの期待の更新 3 件・設計からの変更・CHECK で書けなかった範囲）、`traceability.json`（AC・BR・NFR との対応。**対応先は 1 つのファイルだけを書く**。設定・文書は対応先にしない。対応先のないものは `N/A` に理由を書く）、`source-manifest.json`（`src/server/batch/`・`src/web/batch/`・`tests/u6/` と、変更した u1・u4・u5 のファイルと設定）。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC5.1.1（登録・バッチ単位の検査・重複） | Step 3・5・7・9・10・11・12・13 |
| AC5.1.2（明細の行・設定値と計量値・桁） | Step 7・9・11・12・13 |
| AC5.1.3（表面水率は骨材だけ） | Step 7・9・12・13 |
| AC5.1.4（修正・明細の入れ替え） | Step 5・7・9・11・12・13 |
| AC5.1.5（同時の登録で重複が保存されない） | Step 3・5・7・9・11 |
| AC5.2.1（一覧・表示日） | Step 5・8・9・12・13 |
| AC5.2.2（伝票がない日の案内） | Step 8・12・13 |
| AC5.2.3（削除・欠番） | Step 5・7・9・11・12・13 |
| AC5.2.4（バッチがない日は空・見るだけ） | Step 8・12・13 |
| 見張りの登録（ビンの削除・伝票の削除の拒否の裏付け） | Step 8・9・10・11 |
| 下流への参照（C6。u7 が使う） | Step 5・8・9・14 |

正確な対応は、Step 16 の `traceability.json` で、`functional-design/traceability.json` と同じ表にする。対応先は、単一のファイル 1 つだけを書く（複数のファイルを並べない）。

## 品質の目標（要件の値。下げない）

プロジェクト全体で行 80% 以上（`npm run check`）。u6 のコード（`src/server/batch/**`・`src/web/batch/**`）にも行 80% 以上。画面の読み出し 50 ミリ秒（NFR9.14）・C6 は 1 日分 50 ミリ秒・500 件 200 ミリ秒・1000 件 400 ミリ秒（NFR9.15）・見張りの数え 50 ミリ秒（NFR9.17）・書き込み 200 ミリ秒（NFR9.18）（いずれも平均）。画面の問い合わせの回数は、一覧 7 回以内・バッチ 1 件 4 回以内（NFR9.16）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`・`traceability.json`、`nfr-requirements/*.md`（`performance-requirements.md`・`tech-stack-decisions.md` ほか）、`nfr-design/*.md`（`logical-components.md` ほか）、`inception/contract-design/contract-summary.md`（C0・C1・C3・C5・C6・C7・C8・C9・C10）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- u5 の `code-generation/code-generation-plan.md`・`unit-test-instructions.md`・`code-summary.md`（実装まで通った最終版。手本と、実装の途中で分かった事実）。u5 の実装（`src/server/slip/**`・`src/web/slip/**`・`tests/u5/**`）。
- 既存テストの実際の行（`tests/u1/server/database.test.ts`・`tests/u4/server/guard.test.ts`・`tests/u5/server/guard.test.ts`）、`src/web/screens/menuItems.ts`。
- `team.md`（develop ブランチ、test-after、80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- ファイルの分け方・名前は目安で、実装のときに、依存の向き（`logical-components.md` §2）と行数（800 行以内）を保つ範囲で調整してよい。`batchStore` と `lineStore` を 1 つにまとめたほうが単純なら、統合してよい。
- 行値 `IN` の入れ物（`keyTupleQuery.ts`）が u4・u5・u6 の 3 か所に同じ作りで並ぶ。共通の場所へ集める整理は、挙動を変えない作業で u4・u5 を触るため、この計画では行わない（依頼者の判断に任せる）。
- 明細の書式の CHECK（整数 1〜5 桁・小数 0〜4 桁など）が SQLite の文字の関数で書けることは、Step 3 で確かめる。書けない部分はアプリの検査だけに任せる。
- u3〜u5 の画面の共通の部品が、S-4（選んだ行の読み取りだけの欄・明細の表）に使えるかは、実際の作りで確かめる。
- 伝票がない日の案内に、u5 の画面（`/slips`）への移動を足すかは、機能設計にないので足さない。足す場合は依頼者の判断。
- この計画を書いたときの既存テストの確認は、`tests/u1`〜`tests/u5` の検索と、3 つのテストの該当行を読んだ範囲。Step 1 の検索で、ほかに影響が出たときは、計画を直してから進める。
- 旧アプリの数値との突き合わせ・旧システムの動荷重 536 行（66 バッチ）の取り込みは、u8 で行う。帳票（u7）での表示・順算・逆算は u7 の仕事で、u6 は保存して読み出すだけ。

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

u6 は、データの層・リポジトリ・業務の規則・API・画面のすべての層を持つ。手順は、契約の層の順（データの層 → リポジトリ → 業務の規則 → API → 画面）に、実装とテストを並べた（Step 3〜13）。設定は Step 1・2・14・15、文書は Step 16。
