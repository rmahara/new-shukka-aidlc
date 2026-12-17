# 信頼性の設計 — u6-dynamic-load

元になった資料: `nfr-requirements/reliability-requirements.md`（NFR7.35〜NFR7.41・NFR1.11・NFR6.7）、`functional-design/rules.md`（BR50.3・BR51.1〜BR51.4・BR52.3・BR52.5・BR53.1〜BR53.3・BR55.1）、`entities.md`（保存先の決まり）、`tech-stack-decisions.md`（T41〜T43）、u3・u4・u5 の `reliability-design.md`（書き込みの型・起動の確認）、u5 の実装（`src/server/main.ts`・`slip/index.ts`・`slip/portCheck.ts`・`master/guardCheck.ts`）。

## 1. 書き込みの型（NFR7.35〜NFR7.37・NFR7.40）

すべての書き込みは、u3・u4・u5 と同じ型で行う: 入力の検査のうち、データベースを読まないもの（型・必須・桁・形式・行数・行の対）は、取引の外（失敗したときは取引を開かない）→ 取引（`batchWriteTransaction`。scalability-design §3）の中: 存在の確認・データベースを読む検査（ビンの区分・小数桁・宛先の既存の明細）・重複の検査・保存 → 結果。業務の失敗は、取引の中で `Result` を返す（保存の前なので、何も変わらずに取引が終わる）。想定外の失敗は `StoreError` で包み、unexpected（500）。

| 操作 | 取引の中で行うこと（この順） |
|---|---|
| 登録 | ①伝票の存在（u5 の C5 `getSlip`。なければ conflict。BR50.3）②使用中のビン（u3 の C3 `listBins(true)`）で、明細の検査を完了する（invalid_input。BR52.1〜BR52.4）③バッチ数の重複（主キーの引き当て。重なれば duplicate・field `batchNo`）④当日累計バッチ数の重複（一意の制約の索引の引き当て。重なれば duplicate・field `dailyBatchCount`）⑤バッチの挿入 ⑥明細の挿入（設定値が入っている行だけ） |
| 修正 | ①宛先のバッチの存在（なければ not_found）②宛先の既存の明細・使用中のビン（`listBins(true)`）・登録済みのビン（`getBins`）で、明細の検査を完了する（invalid_input。「保存済みの値と同じ値」の比べもここ）③当日累計バッチ数を変えたときだけ、重複の検査（自分は数えない。duplicate・field `dailyBatchCount`）④バッチ単位の値（当日累計バッチ数・計量時刻・練量）の `UPDATE`（`INSERT OR REPLACE`・`ON CONFLICT ... REPLACE` を使わない）⑤既存の明細をすべて消す ⑥設定値が入っている行だけを入れ直す |
| 削除 | ①宛先のバッチの存在 ②バッチを消す（明細は `ON DELETE CASCADE` で一緒に消える。条件はない。BR53.1）。残りの番号は振り直さない（BR51.3） |

- 検査の誤り（invalid_input）を先に返し、重複の検査はそのあとに行う（T42 の順。誤りと重複が同時にあるときは、先に誤りを直してもらう）。③④は、どちらかが重なればそこで終わる。両方が重なっていても、返すのは先に当たった 1 つだけ（バッチ数が先。`batchNo`。T42 の順。scalability-design §2 も同じ）。重複の文の「次の番号」は、この経路でだけ、最大を索引で求める（performance-design §5）。次の番号が上限（バッチ数 99・当日累計バッチ数 999）を超えるとき（最大がすでに上限）は、文の「ほかの番号（次の番号は M）」の部分を出さず、「使っていない番号を入力してください」の趣旨にする（M を作らない）。画面の初期値も、上限を超えるときは空にして、利用者の入力に任せる（`rules.md` の初期値の規則どおり。performance-design §1）。確かめ方: 最大のバッチ数が 99 の伝票で、99 を登録して duplicate になり、文に「次の番号」が出ないこと。
- 明細が 1 行も入らないバッチは残らない（NFR7.35）。明細が 1 行もない入力は、②の検査で invalid_input（BR52.2）になり、保存に進まない。登録・修正の保存（⑤⑥）の途中の失敗は、例外なので、取引が取り消され、バッチも明細も、登録なら増えず、修正なら元のバッチ単位の値と元の明細がそのまま残る。
- 修正は、バッチの行を置き換えない（`UPDATE` で同じ行のまま更新する）。置き換えると、外部キーの `CASCADE` が働き、明細が意図せず消える（NFR7.36）。確かめ方: 修正の前後で、バッチの行の `rowid` が変わらないこと。6 行あった明細を 3 行に直して 3 行だけが残ること（空欄にした行が消える）。
- 番号は、利用者が決める（採番の表を持たない）。番号が「消費される」ことはなく、削除・失敗で番号が動かない。最大のバッチ数・最大の当日累計バッチ数を消すと、次の初期値は、同じ番号になる（最大 + 1。NFR7.37）。

**テスト用の差し込み（`hooks`）**: `createBatchModule` の最後の引数 `BatchModuleHooks`。`afterChecks`（登録・修正の取引の中、検査・重複の検査のあと・保存の前）・`afterBatchWrite`（バッチの挿入・`UPDATE` のあと・明細の保存の前）・`beforeLineWrite(index)`（明細の 1 行の挿入の前。`index` は 0 から）。本番は渡さない。`today`（「今日」の差し替え。u4 の `Today`。T44）も同じ引数に入れる。失敗のテスト: 登録で `beforeLineWrite` の 2 行目に例外を差し込み、バッチも明細も残らず、次の登録が同じ番号で成功すること（NFR7.35・NFR7.40）。修正で `beforeLineWrite` の 2 行目（入れ直しの途中）に例外を差し込み、元のバッチ単位の値と元の明細がすべて残ること（NFR7.36）。重複・伝票がない・検査の誤りのときに、バッチも明細も増えないこと。削除で、バッチの明細が 1 行も残らず（明細の表を直接数える）、ほかのバッチの明細が残ること（NFR7.37）。バッチ数 2 を消して 3 が残り、次の初期値が 4 になること。存在しないバッチの削除が 404 で、データが変わらないこと。

## 2. 10 進の値（NFR1.11）

- 練量: 検査（`checkDecimal`・`isPositiveDecimal`）→ 小数 2 桁にそろえた文字（`2` → `2.00`。`toFixedDecimalText`。u1 の `db/decimalCodec.ts`。decimal.js。`Number` を使わない）で保存・返却。0 より大きく、整数 2 桁・小数 2 桁まで（`0`・`0.00` は誤り。100 以上は桁の誤り）。
- 設定値・計量値・表面水率: 入力された 10 進の文字を、先頭の不要な 0 だけ直して（`007` → `7`）、そのまま保存し、保存した文字のまま返す（桁をそろえない・丸めない・末尾の 0 を落とさない。`1.50` は `1.50`）。ビンの小数桁にそろえた表示は、画面の仕事（`padDecimal`。文字の操作だけ）。保存して読み直しても、桁・末尾の 0 が変わらない。
- 保存済みの値と同じ値（BR52.3）は、`decimalEquals`（10 進の数として比べる）。保存する文字は、送られたまま（先頭の 0 だけ直す）。
- 保存先の CHECK も、文字のまま比べる（§3）。取り込み（u8）は、練量を小数 2 桁にそろえた文字で入れる（T41 の影響）。

## 3. 保存先の準備（NFR7.38）

`ensureSchema`（u1・u3・u4・u5 の続き。`src/server/db/schema.ts`）に、`batches`・`batch_lines` の `CREATE TABLE IF NOT EXISTS` と、`idx_batch_lines_bin_number` の `CREATE INDEX IF NOT EXISTS` を、伝票の表（`slips`。外部キーの参照先）と計量ビンの表（u3。同）のあとに足す（`STATEMENTS` の並びの最後）。追加の索引は、この 1 つだけ（T41）。

| 表 | 制約 |
|---|---|
| batches | 主キー (ship_date, ship_no, branch_no, slip_no, batch_no)。一意 (ship_date, daily_batch_count)。CHECK: 出荷No 1〜999・枝番 1〜99・伝票No 1〜999・バッチ数 1〜99・当日累計バッチ数 1〜999・計量時刻の形と範囲（`GLOB '[0-2][0-9]:[0-5][0-9]' AND weigh_time <= '23:59'`。形だけでは `29:00` が通るため、上限を併記する。空を許さない）・練量の形（`GLOB '[0-9].[0-9][0-9]'` か `'[0-9][0-9].[0-9][0-9]'`）と 0 でないこと（`NOT IN ('0.00', '00.00')`。`CAST AS REAL` を使わない）。外部キー (ship_date, ship_no, branch_no, slip_no) → slips（`RESTRICT`） |
| batch_lines | 主キー (バッチの 5 列, bin_number)。外部キー (バッチの 5 列) → batches（`ON DELETE CASCADE`）、bin_number → 計量ビンの表（`RESTRICT`）。CHECK: ビン番号 1〜13・設定値と計量値の書式（TEXT。整数 1〜5 桁・小数 0〜4 桁。文字のまま比べる。下の注）・表面水率は NULL か書式（整数 1〜2 桁・小数 0〜1 桁） |
| idx_batch_lines_bin_number | batch_lines の bin_number |

- 設定値・計量値・表面水率の書式の CHECK は、`GLOB`・`length`・`instr` の組み合わせ（数字と `.` だけ・`.` は 0 または 1 つ・先頭と末尾は数字・整数部の長さ〔`instr` で `.` の位置を求める〕・小数部の長さ）で書く。`GLOB` だけでは繰り返しの個数を書けないため、書けない部分は、アプリの検査だけに任せ、保存先の CHECK は、書けた範囲に留める（T41 の前提。コード生成で確かめる）。
- 起動のたびに実行しても壊れない（`IF NOT EXISTS` だけ）。空のデータベースと、すでに表があるデータベースの両方で起動できること。アプリを通さない書き込み（重複・範囲外・存在しない伝票・存在しないビン・存在しないバッチへの明細・計量時刻が空・当日累計バッチ数の重複）を制約が拒否すること。バッチがある伝票・明細があるビンを直接消そうとして外部キーが拒否すること。範囲外の時刻（`24:00`・`29:00`）・練量 `0.00` を直接入れて CHECK が拒否すること。取り込みと同じ形（架空の 66 バッチ・536 行相当）を直接入れて、すべて制約に合うこと。をテストする。表の準備が失敗したら、起動を止め、理由を標準エラーに出す（u1 NFR7.5）。
- 取り込み（u8）が直接入れる行の順序（伝票を先に・バッチを先に・明細を後に）が要る。u8 の設計で確かめる。u6 の制約は、取り込みのために緩めない。

バックアップ（NFR7.41）: データベースのファイルは、アプリを止めてからファイルごとコピーする。README（u3 で書いた 1 行）が、u6 の表も含めて、そのまま当てはまる。u6 は README を変えない（確かめ方は、README にその 1 行があること）。

## 4. 見張りの登録と起動の確認（NFR7.39）

- u6 は、u3 の口 `DeletionGuardPort`（`Bin`）に、ビンの見張り（`registrant: 'u6'`・`usedByCategories: [{ usedBy: USED_BY.dynamicLoad, priority: USED_BY_PRIORITY[USED_BY.dynamicLoad] }]`・`countUsages(binKey)`）を、u5 の口 `SlipUsagePort` に、伝票の見張り `SlipUsageGuard`（`registrant: 'u6'`・`countUsages(slipKey)`）を登録する（`registerBatchGuards(guardPort, slipPort, batch)`。`src/server/batch/index.ts`）。どちらも同期の関数で、同じ接続を使い、読むだけ。`Contract`・`Mix` には登録しない。u6 は、自分の口と、起動の確認の部品を持たない（下流に、見張りを登録する相手がない。バッチの削除に条件がない。BR53.1）。そのため、新しい例外の種類も作らず、`reasonOf` の対象の例外の一覧に足すものがない。
- `BatchModule` は `{ batches, reference, screen, binGuard, slipGuard }`（`batches`: BatchService、`reference`: BatchReference〔C6〕、`screen`: BatchScreenReader〔画面の読み出し〕、`binGuard`: u3 の口に登録する `DeletionGuard`、`slipGuard`: u5 の口に登録する `SlipUsageGuard`）。`createBatchModule(db, master, slip, hooks?)`（`src/server/batch/module.ts`）が、ストア・サービス・参照・見張りを組み立てる。`slip` は u5 の `SlipModule`（`slip.reference` で伝票を読む）。

### 起動の組み立て（u6 の部品を、アプリに組み込む）

u5 の `createSlipModule` と同じ作りで、起動の手順（`main.ts`）を次のとおり変える。
1. u5 の `slip` を作ったあと、`const batch = createBatchModule(db, master, slip)` を作る。
2. u6 の見張りを、u3 の口と u5 の口に登録する: `registerBatchGuards(guardPort, slip.port, batch)`。u4・u5 と同じく、`options.builtInUnits` が渡されていないときだけ登録する（テストが一覧を決めたときは、登録もそのテストが決める）。
3. `buildApp` に `batch: batch` を渡す（`app.ts` の `AppDeps` に `batch?: BatchModule` を足す。渡されたときだけ `registerBatchRoutes` で操作を登録する）。
4. 起動の確認の呼び出し（`verifyGuardRegistrations`・`verifyPlanPortRegistrations`・`verifySlipPortRegistrations`）は、そのまま（この順）。足すのは、組み込みの一覧だけ: `[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT, DYNAMIC_LOAD_UNIT]`。見張りの登録（2）は、確認より前。一覧に `u6` が入ると、u3 の確認は `Bin` の登録者 `u6` を、u5 の確認は伝票の口の登録者 `u6`（`SLIP_PORT_EXPECTED` がすでに持つ）を、期待する。登録がなければ、足りない名前を記録に出して起動を止める。
5. `DYNAMIC_LOAD_UNIT = 'u6'` は `src/server/batch/index.ts` が公開する（u5 の `SLIP_UNIT` と同じ形）。

### `BUILT_IN_UNITS` に足さない理由（u4・u5 の前例と同じ）

`src/server/master/guardCheck.ts` の `BUILT_IN_UNITS` は `[]` のままにする。u3・u4・u5 のテストが `expect(BUILT_IN_UNITS).toEqual([])` で縛っており、足すとその 3 つを書き換えることになる。u3 の `EXPECTED_REGISTRANTS`（`Bin: ['u4', 'u6']`）と u5 の `SLIP_PORT_EXPECTED`（`['u6']`）は、すでに `u6` を持つので、u3・u5 のコードは変えない。確認が `u6` を求めるのは、`main.ts` が一覧を明示して渡すとき（本番の起動は、`main.ts` の一覧に `DYNAMIC_LOAD_UNIT` があるので、求める）。

### 起動のテスト

- 一覧に `u6` だけを入れ（`builtInUnits: ['u6']`）、見張りを登録しない起動: u3 の `verifyGuardRegistrations` が先に動き、`GuardCheckError`（`u6:Bin`）で止まる。記録の `guard-check` の `missing` に `u6:Bin` がある。
- u5 の確認に届かせるには、`registerGuards`（`StartOptions`）で `u6` の `Bin` の見張りを先に登録する。その上で、u5 の口に `u6` の登録がなければ、`SlipPortCheckError` で止まる。記録の `slip-port-check` の `missing` に `u6` がある。
- 成功側の対照: 一覧を渡さない起動（既定）で、起動が成功し、記録の `guard-check` の `kinds.Bin` に `u6` が含まれ `missing` が空であること、`slip-port-check` の `registrants` に `u6` が含まれ `missing` が空であること（NFR8.58）。
- 足し忘れの検出: 一覧を渡さない起動（既定）で、バッチを持つ伝票の削除が in_use（409）になり、動荷重の明細を持つビンの削除が in_use になること。足し忘れても、外部キー（`RESTRICT`）が保存先で削除を止めるが、応答は in_use ではなく unexpected になるので、このテストで検出する。
- `BUILT_IN_UNITS` が空のままであること（u3・u4・u5 の `toEqual([])` のテストが通る）。u6 を起動に組み込むと、起動を通す既存のテスト 3 つの期待の値だけが変わる（u1 の表の一覧・u4 の `guard-check` の `Bin` の登録者・u5 の `slip-port-check` の `registrants`。logical-components §3）。この最小の変更は、コード生成の計画に入れ、変更後に既存のテストがすべて通ること。

### 見張りの 3 つの形

u3 の `DeletionGuard`（u3 の口。u4・u6 が作る）、u4 の `PlanUsageGuard`（u4 の口。u5 が作る）、u5 の `SlipUsageGuard`（u5 の口。u6 が作る）は、別の型・別の口で、互いを拡張しない。u6 は、u3 の `DeletionGuard`（`Bin`）と u5 の `SlipUsageGuard` の 2 つを作って登録する。u6 の口は持たない。

## 5. 失敗の範囲

失敗の単位は 2 つ: ①1 つの要求（取引が取り消され、何も変わらない。同じ操作をやり直せる。NFR7.40）、②プロセス全体（起動の失敗: 表の準備・見張りの確認）。u6 の失敗は、u3 のマスタ・u4 の予定・u5 の伝票の保存に影響しない（読むだけの参照と、登録された見張りの呼び出しだけで結ばれる）。u6 の見張りが例外になったとき、u3 のビンの削除・u5 の伝票の削除は unexpected になり、何も削除されない（安全側に倒れる）。

## 6. 品質の下限（NFR6.7）

- `vitest.config.ts` の変更は 3 か所: ①`coverage.thresholds` に、`src/server/batch/**`・`src/web/batch/**` の行 80% の下限を 2 行足す。②`TIMING_SENSITIVE` に `tests/u6/timing/**/*.test.ts` を足す（`timing` project の include は `TIMING_SENSITIVE` を使うため、別に足さない）。③`server` project の include に `tests/u6/server/**/*.test.ts`、`web` project の include に `tests/u6/web/**/*.test.{ts,tsx}` を足す。時間の目標のテストは、カバレッジの計測中は飛ばし、直列の `timing` の実行（`npx vitest run --project timing tests/u6/timing`）で測る。
- 型の検査の対象（u5 の前例どおり、足し忘れると型の検査の外になる）: `tsconfig.server.json` の `include` に `src/server/batch`・`tests/u6/server`・`tests/u6/support`・`tests/u6/timing` を、`tsconfig.web.json` の `include` に `tests/u6/web` を足す（`src/web` は、すでに全体が入っている）。
- ESLint の変更は、security-design §3 のとおり。

## Sources

- `reliability-requirements.md`。u3・u4・u5 の `reliability-design.md`。`src/server/main.ts`・`src/server/slip/index.ts`・`src/server/slip/portCheck.ts`・`src/server/master/guardCheck.ts`・`src/server/master/deletionGuard.ts`・`tsconfig.server.json`・`tsconfig.web.json`。

## Assumptions & Open Questions

- `BatchModule`・`createBatchModule`・`registerBatchGuards`・`BatchModuleHooks` などの名前・関数の形は、コード生成の計画で確かめる。[assumption]
- 明細の書式の CHECK が、SQLite の文字の関数で書けるかは、コード生成で確かめる（書けない部分は、アプリの検査だけに任せる）。[assumption]
- 取り込み（u8）が、バッチと明細を直接入れるときの順序（伝票 → バッチ → 明細）と、旧データの形が制約に合わないバッチの扱いは、u8 の設計で確かめる。[assumption]
- 重複の検査の順序（バッチ数が先。両方が重なっても、返すのは先に当たった 1 つ）は、`functional-spec.md` に明記がないため、T42 の順に合わせた。両方を同時に返す形にするかは、コード生成で、画面の誤りの出し方と合わせて決める。[assumption]
