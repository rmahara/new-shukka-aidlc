# 性能の設計 — u4-shipping-plan

元になった資料: `nfr-requirements/performance-requirements.md`（NFR9.6〜NFR9.9・NFR3.7・NFR4.4）、`scalability-requirements.md`（NFR7.20）、`functional-design/rules.md`（BR34.2・BR34.3・BR35.1・BR36.1）、u3 の `performance-design.md`・`reference.ts`（`getMixesAndContracts` の 3 回の問い合わせ）。

## 1. 読み出し（NFR9.6）

- 一覧は、`WHERE ship_date = ? ORDER BY ship_date, ship_no, branch_no`。主キー (出荷日, 出荷No, 枝番) の先頭の列で引ける。出荷No・枝番は整数の列なので、数値の順に並ぶ。
- 日の候補は、`SELECT DISTINCT ship_date ... ORDER BY ship_date DESC`（主キーの先頭の列の走査で足りる）。
- 準備した文（prepared statement）を、ストアの作成のときに 1 回だけ作って使い回す（u3 と同じ）。

## 2. 読む回数（NFR9.7）

| 呼び出し | 問い合わせ | 回数 |
|---|---|---|
| `listPlansByDate(shipDate)`（C4） | 予定 | 1 |
| `getPlans(keys)`（C4） | 予定（主キーの組の `IN`。500 件ずつ）・指示値（同じキーの組。500 件ずつ） | 2（キーが 500 件以下のとき） |
| 画面の一覧（S-2）の `GET /api/plans` | 予定 1 + u3 の `getMixesAndContracts`（3 回以内）で、施工者名・現場名・呼び方を足す | 4 以内 |

キーの組の `IN` は、行値の比較（`WHERE (ship_date, ship_no, branch_no) IN (VALUES (?,?,?),(?,?,?),...)`）で書く。SQLite 3.54.1（better-sqlite3 に同梱。確認済み）で使える。文の形は、キーの件数（500 件と、その余りの 2 種類まで）ごとに 1 回だけ組み立てて準備し、使い回す（準備した文の入れ物。件数ごと）。組み立てるのは「?」の並びだけで、値は埋め込まない。500 件ずつに分けるのは、SQLite のパラメーターの上限（既定 32,766）に余裕をもたせるため。予定 1 件ごとの問い合わせを作らない。

## 3. 見張りの数え（NFR9.8）

契約・配合の見張り（BR34.2）の問い合わせ:

1. 予定の件数: `SELECT COUNT(*) FROM plans WHERE contract_code = ?`（配合は `mix_number`）。補足の索引を使う。
2. 予定のキーの集め: `SELECT ship_date, ship_no, branch_no FROM plans WHERE contract_code = ?`。
3. 伝票の件数: u4 の口の `countMany(planKeys)`（u5 の見張りが、キーを 500 件ずつに分けて 1 回〔500 件ごと〕で数える）。

予定が 500 件以下なら 3 回、501 件なら 4 回（⌈予定数 ÷ 500⌉ + 2）。ビンの見張りは、`SELECT COUNT(*) FROM instruction_values WHERE bin_number = ?` の 1 回（索引）。

## 4. 書き込み（NFR9.9）

登録は、1 つの取引（`BEGIN IMMEDIATE`）で、重複の確認（1）・契約と配合の確認（u3 の `getContract`・`getMix`。2）・採番（`MIN`・`MAX`。1〜2）・挿入（1）。約 6 回の問い合わせで、200 ミリ秒の目標に十分入る。削除は、伝票の件数（口の `usage`）・指示値の削除・予定の削除。

## 5. 画面（NFR3.7・NFR4.4）

- `React.lazy` で、S-2 の画面を分ける（最初の読み込みを軽く保つ。u3 と同じ）。
- 一覧は、幅 1024px 以上は表、360px 以上 1024px 未満はカード（u1 の決まり）。切り替えは CSS のコンテナ・メディアの規則で行い、画面の部品のテストで、`matchMedia` の差し替えで 2 つの表示を確かめる。
- キーボード: 一覧の行は、矢印キーで選び（`role="grid"` ではなく、u1 の行選択の部品 `useRowSelection` を使う）、Enter で入力欄に出す。フォーカスの順は、DOM の順（出荷日・契約・配合・予定数量・開始時刻・備考・ボタン）と同じ。状態は、文字とアイコンで示す。

## Sources

- `performance-requirements.md`。u3 の `performance-design.md`。

## Assumptions & Open Questions

- 行値の `IN` は 3.54.1 で使える（確認済み）。SQLite を更新したあとも、問い合わせの回数のテスト（NFR9.7）で、回数が変わらないことを確かめる。[assumption]
