# 拡張性の設計 — u4-shipping-plan

元になった資料: `nfr-requirements/scalability-requirements.md`（NFR7.20・NFR2.4〜NFR2.6）、`functional-design/rules.md`（BR31.1〜BR31.3・BR32.1・BR33.1・BR34.1）、u1・u3 の `scalability-design.md`。

## 1. 量と索引（NFR7.20）

| 表 | 主キー・制約 | 補足の索引 | 引く用途 |
|---|---|---|---|
| plans（予定） | 主キー (ship_date, ship_no, branch_no)。一意 (ship_date, contract_code, mix_number) | (contract_code)・(mix_number) | 1 日の一覧・日の候補・採番の `MIN`/`MAX`（主キーの先頭 2 列。契約ごとの `MIN` は一意の制約の先頭 2 列）・重複の確認（一意の制約）・見張りの数え（補足の索引） |
| instruction_values（指示値） | 主キー (ship_date, ship_no, branch_no, bin_number) | (bin_number) | `getPlans` の指示値（主キーの先頭 3 列）・ビンの見張り（補足の索引）・予定の削除（主キーの先頭 3 列） |

実行計画の確認のテスト（`EXPLAIN QUERY PLAN`）で、一覧・日の候補・採番・見張りの文・`getPlans` の行値 `IN` の文（予定・指示値）に、全件の走査（`SCAN`）がないこと（`SEARCH` か、日の候補の `SCAN USING COVERING INDEX`）を確かめる。件数は 1 万件を入れたデータで。

## 2. 同時の登録（NFR2.4・NFR2.6）

- 重複の確認・採番・挿入を、`runWriteTransaction`（u1。`BEGIN IMMEDIATE`）の中で行う。1 つのプロセスの 1 つの接続（better-sqlite3 は同期）では、書き込みの取引は、コードの作りとして必ず直列に動く。この前提（NFR2.6）のもとでは、2 つのタブからの登録は、取引がなくても重ならない。取引（`BEGIN IMMEDIATE`）が実際に効くのは、同じデータベースのファイルを、別の接続（取り込みの道具 u8 や、別のプロセス）が書くときである。
- 取引の中で、確認（重複・存在）を行い、そのあとに採番し、挿入する。`BEGIN IMMEDIATE` が書き込みの権利を取っている間は、別の接続は書けないため、確認から挿入までの間に、別の接続の書き込みは割り込めない。したがって、取引の中で、出荷No の衝突や重複が起きることはなく、主キー違反のやり直しの手順は持たない。
- 保存先の制約（主キー・(出荷日・契約・配合) の一意）は、取引を使わない書き込み（取引の外の直接の書き込み）への最後の裏付け。u3 の `writeTransaction`（`StoreError` の `sqliteCode`）は、主キー違反も一意の制約の違反も、区別せずに duplicate に直す。u4 も同じ扱いにする（列名の見分けは行わない。`StoreError` は message と cause を持たないため）。登録が duplicate になったとき、既存の番号を知らせるため、取引の外で、(出荷日・契約・配合) の予定を引き直す。見つからなければ、番号なしの duplicate の文にする。
- テストは 3 段にする。①同じプロセスで、並列の呼び出し 20 件が、すべて別の番号で成功すること（直列の前提の確認。取引の効果の証明ではない）。②**同じファイルを開く第 2 の接続**（テスト用の一時ファイルのデータベース。`busy_timeout = 0`。アプリの接続の既定の待ち時間 5000 ミリ秒とは別に、テストで開く）で、取引の効果を確かめる。登録の取引の途中（確認のあと・挿入の前。`createPlanModule` の最後の引数 `hooks`〔テスト用の差し込み。`afterChecks`・`beforeInsert`〕）で、第 2 の接続が書き込みを始めようとして SQLITE_BUSY になること。取引が終わったあとは、第 2 の接続が書けること。③取引を使わない書き込みへの裏付け: 第 2 の接続で、(出荷日・契約・配合) が同じ予定（別の出荷No）を、アプリの登録の前に直接挿入しておくと、アプリの登録は、事前の重複の確認で duplicate（既存の番号つき）になる。同じ出荷日・出荷No・枝番を直接挿入して、制約が拒否すること（制約そのものの確認。表に対する直接の SQL）。

## 3. 更新・削除で対象がなくなっていたとき（NFR2.5）

修正・削除は、取引の中で、予定の存在を確かめる。なければ not_found で、何も変えない。削除は、取引の中で、予定の存在と伝票の件数（口の `usage`）を、取引の先頭で数える（取引の外で数えた結果は使わない。画面が先に確かめた結果は、確認の目安にすぎない）。テストは、見張りを差し替えて、確認のあとに伝票を足す（取引の中の数えが効く）。

## Sources

- `scalability-requirements.md`。u3 の `scalability-design.md`。

## Assumptions & Open Questions

- 行値の `IN` と実行計画は、SQLite の版で確かめる。[assumption]
