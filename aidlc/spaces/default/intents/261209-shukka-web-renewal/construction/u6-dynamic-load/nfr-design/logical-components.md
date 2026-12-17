# 論理的な部品の一覧 — u6-dynamic-load

元になった資料: 同じ `nfr-design/` の 5 つの設計（`security-design.md`・`performance-design.md`・`scalability-design.md`・`reliability-design.md`・`observability-design.md`）、`tech-stack-decisions.md`（T41〜T46）、`contract-summary.md`（C3・C5・C6・C7・C8・C9・C10）、u5 の `logical-components.md` と実装（`src/server/slip/**`・`src/server/main.ts`・`src/server/app.ts`）。

NFR の設計が、どの部品のどこに効くかの一覧。コードの置き場所（サーバー側 `src/server/batch/`、画面 `src/web/batch/`、テスト `tests/u6/`）は、コード生成の計画の元になる。クラウドの部品は使わない。

## 1. 部品の一覧

| 部品 | 置き場所 | 役割 | 効く設計 | 失敗の範囲 |
|---|---|---|---|---|
| batchRoutes | サーバー `batch/routes.ts` | 5 つの操作（C8 `/api/batches`）を、u1 の `RouteDef`（`auth: 'required'`・本文のスキーマ・`bodyLimit`）で登録する。`BATCH_OPERATIONS`（操作の一覧）。書き込みを `withOperationLog` で包み、キーを結果から決める | 安全 §1・§2、観測 §1 | 1 つの要求 |
| schemas | サーバー `batch/schemas.ts` | 本文・宛先のスキーマ（Zod。形だけ）と、応答の値のスキーマ。行数・文字数の上限は書かない | 安全 §2 | 1 つの要求 |
| validateBatchInput | サーバー `batch/validateBatchInput.ts` | バッチ単位の業務の検査（当日累計バッチ数・バッチ数・計量時刻・練量。BR50.2）をすべて集める。10 進は `checkDecimal`。データベースを読まない検査と、読む検査（`validateBatchLines` を呼ぶ）の入口 | 安全 §2、信頼性 §1・§2 | 1 つの要求 |
| validateBatchLines | サーバー `batch/validateBatchLines.ts` | 明細の行ごとの検査（BR52.1〜BR52.4）。行数の上限・文字数の上限が先。ビンの区分・小数桁（C3）と宛先の既存の明細を受け取って、「保存済みの値と同じ値」まで判定する。文に入力の値を入れない | 安全 §2 | 1 つの要求 |
| batchTarget | サーバー `batch/batchTarget.ts` | 宛先（出荷日・出荷No・枝番・伝票No・バッチ数）の形の検査。桁ごとの整数化（`digitsToInt`） | 安全 §2 | 1 つの要求 |
| batchKey | サーバー `batch/batchKey.ts` | 記録・知らせに出すバッチのキーの表記（`batchKeyText`）と、宛先がないときの文 | 観測 §1 | なし（純粋な関数） |
| batchService | サーバー `batch/batchService.ts` | 登録・修正・削除（BR50〜BR53）。書き込みの型（reliability §1）。`hooks`（`afterChecks`・`afterBatchWrite`・`beforeLineWrite`） | 信頼性 §1 | 1 つの要求（取引は取り消される） |
| batchTransaction | サーバー `batch/batchTransaction.ts` | `batchWriteTransaction`。u3 の `writeTransaction` を呼び、一意・主キーの違反（戻り値の `duplicate`、field なし）はそのまま返し、外部キーの違反（`sqliteCode`）だけを conflict にする小さな包み | 拡張性 §3 | 1 つの要求 |
| batchStore | サーバー `batch/batchStore.ts` | batches の SQL（固定の文・プレースホルダー。準備した文の使い回し）。一覧・1 件・重複の検査 2 つ・最大の 2 つ・挿入・`UPDATE`・削除・見張りの数え | 安全 §3、性能 §1・§4・§5 | 1 つの要求 |
| lineStore | サーバー `batch/lineStore.ts` | batch_lines の SQL。バッチごとの明細・挿入（1 行ずつ）・バッチごとに消す・ビンごとの数え | 安全 §3、性能 §1・§4 | 1 つの要求 |
| keyTupleQuery | サーバー `batch/keyTupleQuery.ts` | 行値の `IN (VALUES ...)` の文を、4 列のキーの件数別に作って使い回す入れ物（u5 の同名の入れ物〔3 列〕と同じ作り。u5 は変えない）。バッチ用と明細用の 2 つの文の頭と尾を受け取る | 性能 §3 | 1 つの要求 |
| BatchReference（C6） | サーバー `batch/reference.ts` | `listBatchesOfSlips`（重複を除き、並べ、500 件ずつ。バッチ 1 回・明細 1 回。読むだけ。読めないキーは捨てる）。u7 が使う | 性能 §3、安全 §6 | 呼ぶ側の要求 |
| BatchScreenReader | サーバー `batch/screenReader.ts` | 画面の読み出し（`listForScreen`・`getBatch`）。u5 の C5（`listSlipDates`・`listSlipsByDate`）と u3 の C3（`listBins`・`getBins`・`getMixesAndContracts`）で材料を足し、初期値をメモリの上で求める。問い合わせは 7 回以内・4 回以内 | 性能 §1・§2 | 1 つの要求 |
| batchGuards | サーバー `batch/guards.ts` | u3 の口に登録するビンの見張り `createBinGuard`（`DeletionGuard`）と、u5 の口に登録する伝票の見張り `createSlipUsageGuard`（`SlipUsageGuard`）。読めないキーは問い合わせをせず 0 件 | 性能 §4、信頼性 §4 | 1 つの要求 |
| operationLog | サーバー `batch/operationLog.ts` | 書き込みの記録（`batch.write`。操作・キー・結果・時間） | 観測 §1・§2 | 記録が出ないだけ。操作は続く |
| limits | サーバー `batch/limits.ts` | `BATCH_BODY_LIMIT_BYTES`（64KB）・`MAX_BATCH_LINES`（13）・`MAX_NUMBER_TEXT_LENGTH`（32） | 安全 §2 | なし |
| types | サーバー `batch/types.ts` | バッチ・明細・一覧・入力・C6 の結果の型 | 各設計 | なし |
| module / index | サーバー `batch/module.ts`・`batch/index.ts` | `createBatchModule(db, master, slip, hooks?)`（`BatchModule` = `{ batches, reference, screen, binGuard, slipGuard }`）・`registerBatchGuards`・`DYNAMIC_LOAD_UNIT`・公開の入口 | 信頼性 §4 | 起動 |
| schema（拡張） | サーバー `db/schema.ts`（u1・u3・u4・u5 の拡張） | batches・batch_lines の表・制約・ビン番号の索引（冪等。伝票の表・ビンの表のあと） | 信頼性 §3、拡張性 §1 | 起動（失敗で止める） |
| 組み立ての変更 | サーバー `main.ts`・`app.ts`・`logger.ts`、`eslint.config.js`、`vitest.config.ts`、`tsconfig.server.json`・`tsconfig.web.json`、画面 `App.tsx` | §3 | 信頼性 §4・§6、安全 §3・§5 | 起動 |
| バッチの画面 | 画面 `web/batch/` | S-4（`BatchesScreen.tsx`）。`api.ts`・`types.ts`・`batchChecks.ts`（行ごとの検査 `checkLine`）・`batchLines.ts`（`padDecimal`・行の状態）・`BatchFields.tsx`（バッチ単位の欄）・`BatchLinesTable.tsx`（明細の表。行ごとに `React.memo`）・`BatchList.tsx`（表とカード）・`useBatchData.ts`（読み出し）・`useBatchEditor.ts`（登録・修正・削除の流れ）・`batch.css`。u1 の共通の枠・`onEnterMoveKeyDown`・`useRowSelection`・`ConfirmDialog`・`useSubmitGuard` と、u3・u4・u5 の共通の部品を、使えるものは使う。`React.lazy` で分ける | 性能 §6 | 画面（API は別） |
| テスト | `tests/u6/server`・`tests/u6/web`・`tests/u6/timing`・`tests/u6/support` | §4 | 各設計 | なし |

## 2. 依存の向きと公開する関数

```mermaid
flowchart LR
  routes[batchRoutes] --> svc[batchService]
  routes --> oplog[operationLog]
  routes --> screen[BatchScreenReader]
  svc --> val[validateBatchInput / validateBatchLines]
  svc --> tx[batchTransaction]
  svc --> bstore[batchStore]
  svc --> lstore[lineStore]
  svc --> sref[u5: SlipReference C5]
  svc --> mref[u3: MasterReference C3]
  screen --> bstore
  screen --> sref
  screen --> mref
  ref[BatchReference C6] --> bstore
  ref --> lstore
  bstore --> ktq[keyTupleQuery]
  lstore --> ktq
  guards[batchGuards] --> bstore
  guards --> lstore
  guards -.登録.-> u3port[u3: DeletionGuardPort Bin]
  guards -.登録.-> u5port[u5: SlipUsagePort]
  bstore --> db[(SQLite: 1 つの接続)]
  lstore --> db
```

- サービスは、権限を確認しない（操作の定義の `auth` だけが確認する）。
- u6 が `src/server/batch/index.ts` から公開するもの: `registerBatchRoutes`・`BATCH_OPERATIONS`・`createBatchModule`・`BatchModule`・`BatchModuleHooks`・`BatchReference`（C6。u7 が使う）・`registerBatchGuards`・`DYNAMIC_LOAD_UNIT`・型。`batchStore`・`lineStore`・`keyTupleQuery`・`validate*` は公開しない（u6 の中だけ）。
- 主な関数（形）:
  - `listBatchesOfSlips(slipKeys: readonly SlipKey[]): Result<BatchWithLines[]>`（C6。入力は契約どおりの `SlipKey` の配列で、文字のキーではない。形が正しくないキーは捨てる。重複を除いた伝票のキー順・バッチ数順。明細はビン番号順）
  - `createBatchModule(db, master, slip, hooks = {}): BatchModule`
  - `registerBatchGuards(guardPort: DeletionGuardPort, slipPort: SlipUsagePort, batch: BatchModule): void`
  - `batchWriteTransaction<T>(db, work: () => Result<T>): Result<T>`
  - `createBinGuard(lineStore): DeletionGuard` ／ `createSlipUsageGuard(batchStore): SlipUsageGuard`
- u6 は、u3 の公開の入口（`src/server/master/index.ts`。`MasterReference`・`USED_BY`・`USED_BY_PRIORITY`・`DeletionGuard`・`DeletionGuardPort`・`IN_CHUNK_SIZE`・`Statement`・`runStatement`・`writeTransaction`・`StoreError`・`mapStoreError`・`checkDecimal`・`checkText`・`maxLengthMessage`・`invalidInput`・`safeError`）と、u4 の公開の入口（`src/server/plan/index.ts`。`digitsToInt`・`isValidShipDate`・`formatNumbers`・`localToday`・`Today`・`mergeCounts`）と、u5 の公開の入口（`src/server/slip/index.ts`。`SlipModule`・`SlipReference`・`SlipUsageGuard`・`SlipUsagePort`・`parseSlipKey`・`formatSlipKey`）と、u1 の `db/*`（`runWriteTransaction`・`decimalCodec` の `decimalEquals`・`toFixedDecimalText`・`isPositiveDecimal`）だけを使う。奥のファイルを直接読み込まない。u3・u4・u5 の入口は変えない（再公開の追加も要らない。どれも、すでに出ている）。u3・u4・u5 から u6 へは依存しない（C7。上流が口を持ち、下流が登録する）。u7 から u6 へは、C6 の参照だけ。
- u2（`src/calc`）は使わない（u6 は計算しない）。

## 3. 組み立ての変更（u3・u4・u5 の既存のファイルへの変更点）

| ファイル | 変更 |
|---|---|
| `src/server/main.ts` | `createBatchModule(db, master, slip)` を作る。`registerBatchGuards(guardPort, slip.port, batch)` を、`options.builtInUnits === undefined` のときだけ呼ぶ（u5 の登録のあと・確認の前）。`buildApp` に `batch` を渡す。組み込みの一覧を `[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT, DYNAMIC_LOAD_UNIT]` にする。`reasonOf` は変えない（新しい例外の種類がない）。`StartOptions` は変えない |
| `src/server/app.ts` | `AppDeps` に `batch?: BatchModule` を足す。渡されたときだけ `registerBatchRoutes` を呼ぶ |
| `src/server/logger.ts` | `REDACT_PATHS` の名前の一覧に、`settingValue`・`measuredValue`・`surfaceWaterRate`・`batchVolume`・`weighTime`・`lines` を足す（直下と `*.` つき） |
| `src/server/db/schema.ts` | `batches`・`batch_lines`・`idx_batch_lines_bin_number` の文を、`STATEMENTS` の最後（伝票の表・ビンの表のあと）に足す |
| 既存のテスト（期待の値だけの最小の変更。コード生成の計画に入れる） | u6 を組み込むと、次の 3 つの期待が実態と合わなくなる。①`tests/u1/server/database.test.ts`（「users テーブルを作り…」の表の一覧の `toEqual`。コメントの「10 表」も直す）: 表の名前の並び（`ORDER BY name`）に `batch_lines`・`batches` を足す（並びは `batch_lines`・`batches`・`bins`・…の順で、`bins` の前に入る。計 12 表）。②`tests/u4/server/guard.test.ts`（起動を通すテスト。`guard-check` の行の `toMatchObject` の `kinds`）: `Bin: ['u4']` を `Bin: ['u4', 'u6']` にする（配列は完全一致で比べられるため）。`Contract: ['u4']`・`Mix: ['u4']` は変わらない。同じファイルの、ハーネスで作った口の `registrants()` の期待（`Bin: ['u4']`）は、u6 を登録しないので変えない。③`tests/u5/server/guard.test.ts`（起動を通すテスト「既定で起動でき、slip-port-check の行が…」）: `slip-port-check` の `registrants: []` を `['u6']` にする。同じファイルの、直接呼ぶテストの `registrants: []` は変えない。ほかの既存のテストは、ハーネスが u6 を登録しないため、変わらない（実際のテストを読んで確かめた）。 |
| `src/server/master/guardCheck.ts` | 変えない（`BUILT_IN_UNITS` は `[]` のまま。`EXPECTED_REGISTRANTS` は `u6` を持つ） |
| `src/server/slip/**`・`src/server/plan/**` | 変えない（`SLIP_PORT_EXPECTED` は `u6` を持つ） |
| `eslint.config.js` | 4 種類（security-design §3）: 10 進の禁止の区画に `src/server/batch/**/*.ts`、画面の区画に `src/web/batch/**/*.{ts,tsx}`、テストの node の区画に `tests/u6/server/**`・`tests/u6/support/**`・`tests/u6/timing/**`、テストの browser の区画に `tests/u6/web/**/*.{ts,tsx}` |
| `vitest.config.ts` | 3 か所（reliability-design §6）: カバレッジの下限 2 行・`TIMING_SENSITIVE`・`server`/`web` の include |
| `tsconfig.server.json`・`tsconfig.web.json` | `include` に `src/server/batch`・`tests/u6/server`・`tests/u6/support`・`tests/u6/timing`（サーバー側）と `tests/u6/web`（画面側）を足す |
| `src/web/App.tsx` | `BatchesScreen` を `React.lazy` で読み込み、経路 `/batches` に置く（メニューの項目〔`menuItems.ts`〕は、すでに `/batches` を指している） |

## 4. テストの置き方

| 置き場所 | 内容 | 効く設計 |
|---|---|---|
| `tests/u6/support/harness.ts` | 本物の SQLite に、u3・u4・u5・u6 の部品一式を作る（`setupBatch`。u5 の `tests/u5/support/harness.ts` と同じ作り。データベースはモックにしない）。ログインの Session（管理者・一般・なし）。バッチの入力の部品（架空の値）。本物の u6 の見張りを登録する（`registerBatchGuards`） | 全体 |
| `tests/u6/support/explain.ts`・`queryCounter.ts` | 実行計画の確認と、問い合わせの回数の計測（u4 の同名の部品と同じ作り。そのまま使えるなら、複製しない） | 性能 §2・§3、拡張性 §1 |
| `tests/u6/support/seedBulk.ts` | `seedBulkBatches`（伝票 5 万件・バッチ 20 万件・明細 200 万行。架空の値。アプリを通さず、準備した文で、1 つの取引で入れる） | 性能 §5、拡張性 §1 |
| `tests/u6/server/*.test.ts` | `api`（5 つの操作・権限・本文の種類・応答の形）・`batchService`（登録・修正・削除・重複・明細の入れ替え・取引の途中の失敗）・`validation`（バッチ単位・明細の行・桁・同じ値・長さ・行数）・`stores`（SQL）・`reference`（C6 の境界の回数・並び・読めないキー）・`guard`（ビンの見張り・伝票の見張り・本物の登録で u3・u5 の削除が in_use）・`concurrency`（3 段）・`schema`（起動・制約・直接の書き込み・取り込みの形）・`logging`（記録の項目・値が出ない）・`startup`（一覧と登録の確認・記録）・`lintRules` | 各設計 |
| `tests/u6/timing/performance.test.ts` | 時間の目標（NFR9.14〜NFR9.18）。直列の `timing` の実行（カバレッジの計測なし） | 性能 §1〜§5 |
| `tests/u6/web/*.test.tsx` | `batches.test.tsx`（画面の状態・表とカードの切り替え・明細の表・Enter の移動〔表面水率を飛ばす〕・行ごとの検査の回数・field のない duplicate の全体の誤り・確認の既定）・`support.tsx` | 性能 §6 |

テストの値は、架空のものだけ（実在の取引先名・配合の実績・車両の番号を書かない。`project.md` の決まり）。

## 5. 失敗の範囲と影響（blast radius）

- 失敗の単位は 2 つ: ①1 つの要求（業務上の失敗は Result、想定外は unexpected。取引は取り消され、何も変わらない）、②プロセス全体（起動の失敗: 表の準備・見張りの確認）。
- u6 の失敗が影響する先: u3（ビンの見張りが例外になると、ビンの削除・小数桁を減らす警告・使用状況の読み出しが unexpected になる。何も削除されない。安全側）、u5（伝票の見張りが例外になると、伝票の削除が unexpected になり、何も削除されない。安全側）、u7（C6 が失敗すると、帳票の対象が読めない。読み出しの失敗として、呼ぶ側の画面で扱う）。
- u3・u4・u5 の失敗で、u6 の登録・修正は、伝票・ビンが読めずに失敗する（読み出しの失敗。保存は起きない）。

## 6. 外部への依存

なし（クラウドの部品・外部のサービス・新しい依存は使わない。T41〜T46）。

## Sources

- 同じ `nfr-design/` の 5 つの設計。`tech-stack-decisions.md`。u5 の `logical-components.md`。`src/server/main.ts`・`src/server/app.ts`・`src/server/logger.ts`・`src/server/slip/index.ts`・`src/server/plan/index.ts`・`src/server/master/index.ts`。

## Assumptions & Open Questions

- ファイルの分け方・名前は、コード生成の計画で、行数（800 行以内）を見て調整する（特に `validateBatchLines`・`BatchesScreen`・`useBatchEditor`）。[assumption]
- 行値の `IN` の部品（`keyTupleQuery.ts`）が、u4・u5・u6 の 3 か所に同じ作りで並ぶ。`db/` の共通の場所へ集める整理は、挙動を変えない作業で、u4・u5 を触るため、この NFR Design では決めない（依頼者の判断に任せる）。[assumption]
- `batchStore` と `lineStore` を分ける（1 つの `BatchStore` にまとめない）のは、ファイルの行数と、C6・見張りが片方だけを使うため。まとめたほうが単純になるなら、コード生成で統合してよい。[assumption]
