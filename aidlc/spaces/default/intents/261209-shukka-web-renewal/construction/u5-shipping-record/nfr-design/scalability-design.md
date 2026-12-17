# 拡張性の設計 — u5-shipping-record

元になった資料: `nfr-requirements/scalability-requirements.md`（NFR7.27・NFR2.7〜NFR2.10）、`functional-design/rules.md`（BR40.3・BR41.1〜BR41.4・BR42.1・BR43.1）、`entities.md`、u1・u3・u4 の `scalability-design.md`。

## 1. 量と索引（NFR7.27）

| 表 | 主キー・制約 | 補足の索引 | 引く用途 |
|---|---|---|---|
| slips（伝票） | 主キー (ship_date, ship_no, branch_no, slip_no)。一意 (ship_date, daily_slip_count)。外部キー (ship_date, ship_no, branch_no) → plans（RESTRICT） | なし | 1 日の一覧（主キーの先頭の列）・予定ごとの伝票No の `MAX`（主キーの先頭 3 列）・出荷日ごとの当日伝票累計台数の `MAX`（一意の制約の索引）・見張りの数え（主キーの先頭 3 列）・予定ごとの一覧（主キーの先頭 3 列）・日の候補（覆い索引の全エントリの走査）・外部キーの確認（子の主キーの先頭 3 列が親への引き当てになる） |

追加の索引は持たない（T34）。実行計画の確認のテスト（`EXPLAIN QUERY PLAN`）の基準:
- 採番の 2 つの `MAX`・一覧・見張りの `countUsages`・`countMany` の行値 `IN`・予定ごとの一覧: 表そのものの全件の走査（`SCAN slips` に `USING ... INDEX` がないもの）がない。`SEARCH` か、`SCAN ... USING COVERING INDEX` は許す。`VALUES` の並びの走査は、渡したキー自身で、表の走査ではない。
- 日の候補と、日付を絞らない `findSlips`: 覆い索引の走査を許し、実行計画ではなく、50 ミリ秒（NFR9.10）で確かめる。逃げ道（日の一覧の表）は、実測のあとに判断する。
- 件数は 5 万件を入れたデータで（予定 1 万件を先に入れる）。

## 2. 同時の登録（NFR2.7・NFR2.10）

- 予定の確認・伝票No の採番・当日伝票累計台数の採番・挿入を、`runWriteTransaction`（u1。`BEGIN IMMEDIATE`）の中で行う。1 つのプロセスの 1 つの接続（better-sqlite3 は同期）では、書き込みの取引は、コードの作りとして必ず直列に動く。この前提（NFR2.10）のもとでは、2 つのタブからの登録は、取引がなくても重ならない。取引（`BEGIN IMMEDIATE`）が実際に効くのは、同じデータベースのファイルを、別の接続（取り込みの道具 u8 や、別のプロセス）が書くときである。
- 取引の中で、確認（予定がある）を行い、そのあとに 2 つの採番をし、挿入する。`BEGIN IMMEDIATE` が書き込みの権利を取っている間は、別の接続は書けないため、確認から挿入までの間に、別の接続の書き込みは割り込めない。取引の中で番号の衝突が起きることはなく、主キー違反のやり直しの手順は持たない。
- テストは 3 段にする（u4 と同じ形。`tests/u4/server/concurrency.test.ts` が手本）。①同じプロセスで、並列の呼び出し 20 件（同じ出荷日の別の予定と同じ予定）が、すべて別の番号で成功すること（直列の前提の確認。取引の効果の証明ではない）。②**同じファイルを開く第 2 の接続**（テスト用の一時ファイルのデータベース。`:memory:` は共有できない。`busy_timeout = 0`。アプリの接続の既定の待ち時間 5000 ミリ秒とは別に、テストで開く）で、取引の効果を確かめる。登録の取引の途中（確認のあと・採番のあと・挿入の前。`createSlipModule` の最後の引数 `hooks`〔テスト用の差し込み。`afterChecks`・`beforeInsert`〕）で、第 2 の接続が `BEGIN IMMEDIATE` を始めようとして SQLITE_BUSY になること。取引が終わったあとは、第 2 の接続が書けること（対照）。同時に、取引の中のテスト用の見張りで、`db.inTransaction` が真であること。`afterChecks` の中から、同じ接続で入れ子の登録を 1 件呼ぶ（NFR2.7 の「確認から保存の間の割り込み」）。内側の登録が先に採番・保存し、外側は内側のあとで採番するので、外側と内側が別の伝票No・当日伝票累計台数で成功すること。`beforeInsert`（採番のあと・挿入の前）で入れ子にした場合は、外側の挿入が内側の番号と衝突し、外側が conflict（採番の失敗）になって何も変わらないこと（NFR2.8 のテスト）。`busy_timeout` を 0 にしない第 2 の接続は、同じプロセスでは 5 秒待ってから失敗するので使わない。別のプロセスから同時に書く試験は行わない。③取引を使わない書き込みへの裏付け: 第 2 の接続で、同じ出荷日の当日伝票累計台数の行を、アプリの登録の前に直接挿入しておくと、アプリの登録は、その最大の次の番号で成功する（番号が重ならない）。同じ主キー・同じ (出荷日・当日伝票累計台数) を直接挿入して、制約が拒否すること（制約そのものの確認。表に対する直接の SQL）。

## 3. 制約の違反の扱い（NFR2.8）

アプリの取引の中では、確認と採番が先に働くので、制約には当たらない。当たるのは、取引を使わない書き込み（アプリを通さない書き込み）が、確認と保存の間に割り込めた場合だけ。そのときの変換は、`slipWriteTransaction`（`src/server/slip/slipTransaction.ts`。u5 の小さな包み）が行う。

- 実装の事実（`src/server/master/storeError.ts`）: `writeTransaction` は、`SQLITE_CONSTRAINT_UNIQUE`・`SQLITE_CONSTRAINT_PRIMARYKEY` を、例外ではなく戻り値の `fail('duplicate')` で返す。それ以外の制約の違反は `StoreError('constraint', sqliteCode)` を投げる。外部キーの違反は `sqliteCode: 'SQLITE_CONSTRAINT_FOREIGNKEY'`、CHECK・NOT NULL の違反は同じ `constraint` で `sqliteCode` が別。
- u5 は、`runWriteTransaction` を直接呼び、投げられた例外を `mapStoreError` に通す（`writeTransaction` を使わない。使うと、duplicate が戻り値になり、取引の外の分岐が 2 つになるため）。変換:

| 受けたもの | 結果 |
|---|---|
| `StoreError` の `code` が `duplicate`（一意・主キー） | conflict（採番の失敗。BR41.4 の文）。何も変わらない |
| `StoreError` の `sqliteCode` が `SQLITE_CONSTRAINT_FOREIGNKEY` | conflict（予定がない。BR40.3 の文）。何も変わらない |
| それ以外の `constraint`（CHECK・NOT NULL）・`unknown` | 変換せず投げ直す（unexpected。500） |

- 外部キーの違反を conflict にするのは、NFR の決定で、BR41.4 は変えない。`code` だけで見ると CHECK の違反まで conflict になるので、`sqliteCode` で見分ける。
- 取引の中の `work` が返す失敗（予定がない・番号の上限）は、戻り値の `fail('conflict', ...)`。保存の前なので、何も変わらずに取引が終わる。

## 4. 更新・削除で対象がなくなっていたとき（NFR2.9）

修正・削除は、取引の中で、伝票の存在を確かめる。なければ not_found で、何も変えない。削除は、取引の中で、伝票の存在と、バッチの件数（u5 の口の `usage`。u6 が見張りを登録する）を数える（取引の外で数えた結果は使わない。画面が先に確かめた結果は、確認の目安にすぎない）。テストは、見張り（テスト用。u6 の代わり）を差し替えて、確認のあとにバッチが足されたことにする（取引の中の数えが効く）。見張りの中で `db.inTransaction` が真であること。登録の予定が、確認のあと・保存の前に消えることは、同じ取引の中では起きない。取引を使わない書き込みで予定が消えたときは、外部キーの違反が conflict になる（§3）。テスト: `afterChecks` の中で、同じ接続の直接の SQL で予定を消し（外部キーの順序を守る）、登録が conflict（予定がない）になって何も変わらないこと。

## Sources

- `scalability-requirements.md`。u3・u4 の `scalability-design.md`。`src/server/master/storeError.ts`・`src/server/db/database.ts`・`tests/u4/server/concurrency.test.ts`。

## Assumptions & Open Questions

- 行値の `IN` と実行計画は、SQLite の版で確かめる。[assumption]
- `slipWriteTransaction` の名前と置き場所は、コード生成の計画で確かめる。[assumption]
