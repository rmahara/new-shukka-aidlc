# 性能の設計 — u5-shipping-record

元になった資料: `nfr-requirements/performance-requirements.md`（NFR9.10〜NFR9.13・NFR3.8・NFR4.5）、`scalability-requirements.md`（NFR7.27）、`functional-design/rules.md`（BR41.1・BR41.2・BR43.1・BR43.2・BR44.1・BR46.1）、`contract-summary.md`（C3・C4・C5・C7）、u3・u4 の `performance-design.md`・`reference.ts`（`getMixesAndContracts` の 3 回の問い合わせ）。

## 1. 読み出し（NFR9.10）

- 一覧は、`WHERE ship_date = ? ORDER BY departure_time, ship_no, branch_no, slip_no`。主キー (出荷日, 出荷No, 枝番, 伝票No) の先頭の列（出荷日）で絞れる。発時刻は `HH:mm` の 0 埋めの文字なので、文字の昇順が時刻の順（BR44.1）。出荷No・枝番・伝票No は整数の列なので、数値の順に並ぶ。並べ替えは、その日の伝票だけ。
- 日の候補（`listSlipDates`）は、`SELECT DISTINCT ship_date FROM slips ORDER BY ship_date DESC`。実行計画は、主キーの索引の覆い索引の走査（`SCAN slips USING COVERING INDEX ...`）。SQLite は、統計なしでは索引の先頭の列だけを飛ばし読みしないので、索引の全エントリ（5 万件）を読む。数ミリ秒の見込みで、NFR9.10 の 50 ミリ秒で確かめる。候補が遅いときの逃げ道（日の一覧の表を持つなど）は、今は足さず、実測のあとに判断する。
- `findSlips`（C5）は、出荷日の範囲（`ship_date BETWEEN ? AND ?`）と、出荷No の範囲（出荷No・枝番・伝票No の組の比較）で絞る。日付の範囲があれば、主キーの先頭の列で絞れる（`SEARCH`）。日付を絞らないとき（出荷No の範囲だけ）は、覆い索引でなく表の走査になりうるが、範囲の端を満たす行だけを返し、50 ミリ秒の目標（NFR9.10）で確かめる。確かめる幅は、日付を絞る場合は 1 日と 1 か月（年単位の範囲は対象外。NFR9.10）。日付を絞らない場合は、1 つの出荷No（返る行が数十〜数百件）で測り、出荷No の範囲が広く全件に近い行を返すものは、年単位と同じく対象外（返す行数に比例して伸びる）。
- 準備した文（prepared statement）を、ストアの作成のときに 1 回だけ作って使い回す（u3・u4 と同じ）。

## 2. 読む回数（NFR9.11）

| 呼び出し | 問い合わせ | 回数 |
|---|---|---|
| `listSlipsByDate(shipDate)`（C5） | 伝票 | 1 |
| `listSlipDates()`（C5） | 伝票（候補） | 1 |
| `listSlipsOfPlan(planKey)`（C5） | 伝票 | 1 |
| `findSlips(range)`（C5） | 伝票 | 1 |
| `getSlip(key)`（C5） | 伝票 | 1 |
| 画面の一覧（S-3）の `GET /api/slips`（出荷日を指定） | 伝票 1 + u3 の `getMixesAndContracts`（3 回以内）で、施工者名・現場名・配合番号を足す | 4 以内 |
| 同（出荷日を省略。画面を開いたとき。u4 の `listForScreen` と同じ作り） | 既定の日を決める 1（`listSlipDates` の先頭。伝票が 1 件もなければ、問い合わせなしで `Today` の日）+ 伝票 1 + `getMixesAndContracts`（3 回以内。伝票が 0 件のときは 0 回） | 5 以内 |
| 画面の予定の選択肢（`listPlansByDate`。u4 の C4） | 予定 1（u4 の読み出し。画面の起動のとき 1 回） | 1 |

伝票の行は、契約コード・配合番号を持つ（登録のときに写す。BR40.3）ので、予定を引かずに読める。名前を足すのは、契約と配合を `getMixesAndContracts` でまとめて読む 1 回だけ。伝票 1 件ごとの問い合わせ（N+1）を作らない。NFR9.11 のテストは、出荷日を指定した経路（4 回以内）と、省略した経路（伝票がある場合と、1 件もない場合。5 回以内）の 2 経路で書く。`getMixesAndContracts` の 3 回は、配合（`listManyWithLines`）と契約（`getMany`）の読み出し（u3 の実装）。

## 3. 見張りの数え（NFR9.12）

u4 の口へ登録する見張り（u5。`registrant: 'u5'`）の問い合わせ:

1. `countUsages(planKey)`: `SELECT COUNT(*) FROM slips WHERE ship_date = ? AND ship_no = ? AND branch_no = ?`。主キーの先頭 3 列で引く（`SEARCH`）。1 回。キーは u4 の `parsePlanKey` で読み、読めなければ 0 件（問い合わせをしない）。
2. `countMany(planKeys)`: `SELECT COUNT(*) FROM slips WHERE (ship_date, ship_no, branch_no) IN (VALUES (?,?,?),...)`。500 件ずつに分けて 1 回ずつ（u4 の `KeyTupleQuery`〔`planStore.ts` の非公開のクラスで使い回せないため、`slip/` に小さく複製する。u4 は変えない〕と同じ作り。行値の比較は SQLite 3.54.1 で使える。確認済み〔u4〕）。文の形は、キーの件数（500 件と、その余りの 2 種類まで）ごとに 1 回だけ組み立てて準備し、使い回す。組み立てるのは「?」の並びだけで、値は埋め込まない。予定ごとに数えない。渡すキーは一意であることを前提にする（同じキーが 2 つの分割に入ると二重に数える。u4 の呼び出しは、予定のキーの集めがそのまま一意。呼ぶ側が重複を除く。口の中では除かない）。
3. 呼ぶ側（u4 の契約・配合の見張り）の合計: 予定の件数 1 + 予定のキーの集め 1 + `countMany` を ⌈予定数 ÷ 500⌉ 回（u4 の NFR9.8）。u5 の分は、その 3 つ目だけ。

実行計画の基準（NFR9.12）: 数える文に、表そのものの全件の走査（`SCAN slips` に `USING ... INDEX` がないもの）がない。`VALUES` の並び（渡したキー自身）の走査は、表の走査ではない。

u5 自身の口（u6 が登録する見張りを呼ぶ）の数えは、`usage(slipKey)` の 1 回の呼び出しで、見張りの数。削除の取引の中で 1 回だけ呼ぶ（BR43.1）。

## 4. 書き込み（NFR9.13）

登録は、1 つの取引（`BEGIN IMMEDIATE`）で、予定の確認（u4 の `getPlan`。1〜2 回）・伝票No の `MAX`（主キーの先頭 3 列。1）・当日伝票累計台数の `MAX`（一意の制約の索引。1）・挿入（1）。約 5 回の問い合わせで、200 ミリ秒の目標に十分入る。`MAX(daily_slip_count) WHERE ship_date = ?` は、一意の制約 (出荷日, 当日伝票累計台数) の索引で引ける（`SEARCH ... USING COVERING INDEX`）。修正は、伝票の確認と更新（2）。削除は、伝票の確認・バッチの件数（口の `usage`）・削除。

採番の文・一覧の文の実行計画に、表そのものの全件の走査がないこと（伝票 5 万件で確かめる。`tests/u5/support/explain.ts`。u4 の `tests/u4/support/explain.ts` と同じ作りで、`SCAN ... USING (COVERING) INDEX` と `VALUES` の並びを許す）。日の候補と、日付を絞らない範囲検索は、覆い索引の走査を許し、50 ミリ秒で確かめる。

## 5. 画面（NFR3.8・NFR4.5）

- `React.lazy` で、S-3 の画面を分ける（最初の読み込みを軽く保つ。u3・u4 と同じ）。
- 一覧は、幅 1024px 以上は表、360px 以上 1024px 未満はカード（u1 の決まり）。切り替えは CSS のコンテナ・メディアの規則で行い、画面の部品のテストで、`matchMedia` の差し替えで 2 つの表示を確かめる。
- キーボード: 一覧の行は、矢印キーで選び（u1 の行選択の部品 `useRowSelection` を使う）、Enter で入力欄に出す。フォーカスの順は、DOM の順（表示日・予定・車番・製造量・発時刻・ボタン）と同じ。状態は、文字とアイコンで示す。読み込み中・0 件・予定がない日・失敗は別の表示。選んだ行は色と枠の両方。削除の確認の既定は「いいえ」。

## Sources

- `performance-requirements.md`。u3・u4 の `performance-design.md`。`src/server/plan/planStore.ts`（`KeyTupleQuery`）・`src/server/master/reference.ts`。

## Assumptions & Open Questions

- 行値の `IN` は 3.54.1 で使える（u4 で確認済み）。SQLite を更新したあとも、問い合わせの回数のテスト（NFR9.11・NFR9.12）で、回数が変わらないことを確かめる。[assumption]
- 日付を絞らない `findSlips` の実行計画は、データの量・SQLite の版で変わりうる。時間（50 ミリ秒）で確かめ、実行計画の形には依存しない。[assumption]
