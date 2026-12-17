# 拡張性の設計 — u6-dynamic-load

元になった資料: `nfr-requirements/scalability-requirements.md`（NFR7.34・NFR2.11〜NFR2.14）、`functional-design/rules.md`（BR50.3・BR51.1〜BR51.4・BR52.1・BR52.5・BR53.1）、`entities.md`、u1・u3・u4・u5 の `scalability-design.md`、u5 の実装（`slip/slipTransaction.ts`）と `tests/u5/server/concurrency.test.ts`。

## 1. 量と索引（NFR7.34）

| 表 | 主キー・制約 | 補足の索引 | 引く用途 |
|---|---|---|---|
| batches（バッチ） | 主キー (ship_date, ship_no, branch_no, slip_no, batch_no)。一意 (ship_date, daily_batch_count)。外部キー (ship_date, ship_no, branch_no, slip_no) → slips（RESTRICT） | なし | 1 日の一覧（主キーの先頭の列）・1 件の引き当て（主キーの 5 列）・伝票ごとのバッチ数の重複・最大（主キーの先頭 4 列）・当日累計バッチ数の重複・最大（一意の制約の索引）・伝票の見張りの数え（主キーの先頭 4 列）・C6（主キーの先頭 4 列）・外部キーの確認（子の主キーの先頭 4 列が親への引き当てになる） |
| batch_lines（明細） | 主キー (ship_date, ship_no, branch_no, slip_no, batch_no, bin_number)。外部キー (先頭 5 列) → batches（`ON DELETE CASCADE`）、bin_number → bins（RESTRICT） | `idx_batch_lines_bin_number`（bin_number） | バッチごとの明細（主キーの先頭 5 列。並べ替えも主キーの順）・C6 の明細（主キーの先頭 4 列）・ビンの見張りの数え（ビン番号の索引）・ビンの削除のときの子の行の確認（同じ索引）・バッチの削除の `CASCADE`（主キーの先頭 5 列） |

追加の索引は、`idx_batch_lines_bin_number` の 1 つだけ（T41）。主キーでは最後の列（ビン番号）でしか引けないため、これだけが要る。実行計画の確認のテスト（`EXPLAIN QUERY PLAN`）の基準:
- 一覧・1 件・明細・重複の検査 2 つ・最大の 2 つ・ビンの見張りの数え・伝票の見張りの数え・C6 のバッチと明細: 表そのものの全件の走査（`SCAN batches`・`SCAN batch_lines` に `USING ... INDEX` がないもの）がない。`SEARCH` か、`SCAN ... USING COVERING INDEX` は許す。`VALUES` の並びの走査は、渡したキー自身で、表の走査ではない。1 日の一覧の並べ替え（`USE TEMP B-TREE FOR ORDER BY`）は許す。
- 件数は、バッチ 20 万件・明細 200 万行（伝票 5 万件を先に入れる。ビンは 13 に散らす。すべて架空）。ファイルの大きさは、Build and Test で記録する（目標にしない）。
- 規模のデータは、`seedBulkBatches`（`tests/u6/support/seedBulk.ts`）が、アプリを通さずに、準備した文で、1 つの取引でまとめて入れる（T46）。

## 2. 同時の登録（NFR2.11）

- 伝票の確認・重複の検査 2 つ・バッチの保存・明細の保存を、`runWriteTransaction`（u1。`BEGIN IMMEDIATE`）の中で行う。修正は、宛先の確認・当日累計バッチ数の重複の検査（自分は数えない）・更新・明細の入れ替え。1 つのプロセスの 1 つの接続（better-sqlite3 は同期）では、書き込みの取引は、コードの作りとして必ず直列に動く（NFR2.14）。取引が実際に効くのは、同じデータベースのファイルを、別の接続（取り込みの道具 u8 や、別のプロセス）が書くときである。
- `BEGIN IMMEDIATE` が書き込みの権利を取っている間は、別の接続は書けないため、確認から保存までの間に、別の接続の書き込みは割り込めない。取引の中で、アプリの重複の検査が先に働くので、通常は、保存先の制約に当たらない。同じバッチ数・同じ当日累計バッチ数を 2 回登録したとき、後の方が field つきの duplicate で止まる。バッチ数と当日累計バッチ数の両方が重なっていても、返すのは先に当たった 1 つだけ（バッチ数が先。`batchNo`。reliability-design §1 と同じ）。当日累計バッチ数だけが重なれば `dailyBatchCount`。
- テストは 3 段にする（u5 の `tests/u5/server/concurrency.test.ts` が手本）。①同じプロセスで、同じ出荷日の別の伝票・同じ伝票のバッチ 20 件を並列に呼び（それぞれ別のバッチ数・当日累計バッチ数）、すべて保存されること。同じバッチ数・同じ当日累計バッチ数を 2 回並列に登録して、片方だけが保存され、もう片方が duplicate になること（直列の前提の確認。取引の効果の証明ではない）。②**同じファイルを開く第 2 の接続**（テスト用の一時ファイルのデータベース。`:memory:` は共有できない。`busy_timeout = 0`。アプリの接続の既定の待ち時間とは別に、テストで開く）で、取引の効果を確かめる。登録の取引の途中（検査のあと・保存の前の `afterChecks`。バッチの保存のあとの `afterBatchWrite`。明細の保存の途中の `beforeLineWrite`。`createBatchModule` の最後の引数 `hooks`〔テスト用の差し込み〕）で、第 2 の接続が `BEGIN IMMEDIATE` を始めようとして `SQLITE_BUSY` になること。取引が終わったあとは、第 2 の接続が書けること（対照）。同時に、取引の中のテスト用の見張りで、`db.inTransaction` が真であること。`afterChecks` の中から、同じ接続で入れ子の登録（同じ番号）を 1 件呼ぶ（確認から保存の間の割り込み）と、外側の保存が重複で止まり、外側の分のバッチも明細も残らないこと（重複が保存されない）。`busy_timeout` を 0 にしない第 2 の接続は、同じプロセスでは 5 秒待ってから失敗するので使わない。別のプロセスから同時に書く試験は行わない。③取引を使わない書き込みへの裏付け: 第 2 の接続で、同じ (出荷日, 当日累計バッチ数) の行を、アプリの登録の前に直接挿入しておくと、アプリの登録は、その番号なら duplicate（field は `dailyBatchCount`）になり、別の番号なら成功する。同じ主キー・同じ (出荷日, 当日累計バッチ数) を直接挿入して、制約が拒否すること（制約そのものの確認。表に対する直接の SQL）。

## 3. 制約の違反の扱い（NFR2.12）

アプリの取引の中では、検査が先に働くので、制約には当たらない。当たるのは、取引を使わない書き込み（アプリを通さない書き込み）が、検査と保存の間に割り込めた場合だけ。そのときの変換は、`batchWriteTransaction`（`src/server/batch/batchTransaction.ts`。u6 の小さな包み）が行う。

- 実装の事実（`src/server/master/storeError.ts`）: `writeTransaction` は、`SQLITE_CONSTRAINT_UNIQUE`・`SQLITE_CONSTRAINT_PRIMARYKEY` を、例外ではなく戻り値の `fail('duplicate', 決まった文)` で返す（field は付かない）。それ以外の制約の違反は `StoreError('constraint', sqliteCode)` を投げる。外部キーの違反は `sqliteCode: 'SQLITE_CONSTRAINT_FOREIGNKEY'`、CHECK・NOT NULL の違反は同じ `constraint` で `sqliteCode` が別。
- u6 は、`writeTransaction` を呼び（u5 の `slipWriteTransaction` と違い、一意・主キーの違反を conflict にしない。BR51.4 の duplicate のまま返すため）、投げられた `StoreError` だけを包みの中で受ける。変換:

| 受けたもの | 結果 |
|---|---|
| 戻り値の `duplicate`（一意・主キー。`writeTransaction` が返す） | そのまま duplicate（決まった文。field なし）。何も変わらない |
| `StoreError` の `sqliteCode` が `SQLITE_CONSTRAINT_FOREIGNKEY` | conflict（伝票がない。BR50.3 の文）。何も変わらない |
| それ以外の `constraint`（CHECK・NOT NULL）・`unknown` | 変換せず投げ直す（unexpected。500） |

- 外部キーの違反を conflict にするのは、NFR の決定で、BR50.3 は変えない。`code` だけで見ると CHECK の違反まで変換することになるので、`sqliteCode` で見分ける。明細のビンへの外部キー（ビンがない）の違反も、同じ `sqliteCode` なので conflict になる（アプリを通さない書き込みが、ビンを消したときだけ）。文は 1 つ（伝票がない。NFR2.12 の決め）。
- 取引の中の `work` が返す失敗（伝票がない・検査の誤り・重複〔field つき〕）は、戻り値の `fail(...)`。保存の前なので、何も変わらずに取引が終わる。
- 画面: field のない duplicate は、欄の誤りにならず、全体の誤りとして「すでに登録されています。表示を読み直してください。」を出し、一覧を読み直す。入力済みの内容は消さない（performance-design §6 の画面の部品のテストで確かめる）。

テスト（NFR2.12）: 取引なしで同じ (出荷日, 当日累計バッチ数) の行を差し込み、そのあとの登録が duplicate になること。同じ接続の差し込み（`afterChecks`）で、取引の中から制約に当たる行（同じバッチのキー）を入れて、登録が duplicate（field なし）になり、何も変わらないこと。伝票を取引なしで消して（外部キーの順序を守る）から保存まで進め（`afterChecks`）、外部キーの違反が conflict になること。範囲外の練量（`0.00`）を取引なしで入れて、CHECK の違反が duplicate・conflict にならず unexpected になること。応答に制約・表の名前が出ないこと。

## 4. 修正・削除で対象がなくなっていたとき（NFR2.13）

修正・削除は、取引の中で、宛先のバッチの存在を確かめる。なければ not_found で、何も変えない。修正で当日累計バッチ数を変えていないとき（自分と同じ番号）は、重複にしない（重複の検査で、見つけた行のキーが自分のキーと同じなら数えない。SQL の `<>` ではなく、アプリの比較で行う）。変えたとき、同じ出荷日のほかのバッチが使っていれば duplicate（field は `dailyBatchCount`）。登録の、検査のあと・保存の前に伝票が消えることは、同じ取引の中では起きない。取引を使わない書き込みで消えたときは、外部キーの違反が conflict になる（§3）。テスト: 対象を消してから修正・削除を呼んで 404 になること。自分と同じ当日累計バッチ数で修正して成功すること。別のバッチの当日累計バッチ数に変えて duplicate になること。`afterChecks` の中で、同じ接続の直接の SQL で伝票を消し（バッチがない伝票なので、外部キーに当たらない）、登録が conflict（伝票がない）になって何も変わらないこと。同じバッチを 2 つのタブで同時に修正したときは、あとから保存した方が残る（楽観ロックは設けない）。

## 5. 1 つのプロセス（NFR2.14）

複数のプロセスに分ける構成は、対象外（u1 NFR7.2 と同じ）。確認から保存までを同じ接続で行うのは、この前提による。取り込み（u8）は、アプリを止めて行う使い方を前提にしてよい。構成の説明は、`tech-stack-decisions.md`。確かめ方は、その説明があること（テストはない）。

## Sources

- `scalability-requirements.md`。u3・u4・u5 の `scalability-design.md`。`src/server/master/storeError.ts`・`src/server/db/database.ts`・`src/server/slip/slipTransaction.ts`・`tests/u5/server/concurrency.test.ts`。

## Assumptions & Open Questions

- 行値の `IN` と実行計画は、SQLite の版で確かめる。[assumption]
- `batchWriteTransaction` の名前と置き場所は、コード生成の計画で確かめる。[assumption]
- 入れ子の登録（`afterChecks` の中から同じ接続で呼ぶ）が、外側の取引と一緒に取り消される（better-sqlite3 の入れ子の取引は、外側の取引の中の savepoint になる）かどうかは、u5 の `concurrency.test.ts` と同じ作りで書いて確かめ、確かめた結果の期待の値（内側の分が残るか）に合わせてテストを直す。「重複が保存されない」ことは、どちらの結果でも成り立つ。[assumption]
- 取り込み（u8）が書く第 2 の接続の待ち時間（`busy_timeout`）の既定の値で足りるかは、実測で確かめる（u1 の接続の設定に従う）。[assumption]
