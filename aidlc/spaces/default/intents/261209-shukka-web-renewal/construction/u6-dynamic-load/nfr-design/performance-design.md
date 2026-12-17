# 性能の設計 — u6-dynamic-load

元になった資料: `nfr-requirements/performance-requirements.md`（NFR9.14〜NFR9.19・NFR3.9・NFR4.6）、`scalability-requirements.md`（NFR7.34）、`functional-design/rules.md`（BR51.1・BR51.2・BR51.4・BR52.5・BR53.1〜BR53.3・BR54.1・BR54.4・BR55.1）、`contract-summary.md`（C3・C5・C6・C7）、u3・u4・u5 の `performance-design.md`、u5 の実装（`slip/reference.ts`・`slip/keyTupleQuery.ts`・`slip/slipStore.ts`）。

## 1. 読み出し（NFR9.14）

- バッチの一覧は、`WHERE ship_date = ? ORDER BY weigh_time, daily_batch_count, ship_no, branch_no, slip_no, batch_no`。主キー（出荷日, 出荷No, 枝番, 伝票No, バッチ数）の先頭の列（出荷日）で絞れる（`SEARCH batches USING ... INDEX`）。並べ替えは、その日のバッチ（百件前後）だけを一時的に並べ替える（`USE TEMP B-TREE FOR ORDER BY` を許す。NFR7.34）。計量時刻は `HH:mm` の 0 埋めの文字なので、文字の昇順が時刻の順（BR54.1）。数の列は整数なので、数値の順に並ぶ。ページ分けはしない。
- バッチ 1 件は、主キーの 5 列の引き当て 1 回（`SEARCH batches USING ... INDEX`）と、明細を主キーの先頭 5 列で引く 1 回（`SELECT ... FROM batch_lines WHERE (5 列) ORDER BY bin_number`。主キーの最後の列がビン番号なので、並べ替えも要らない）。明細は最大 13 行。
- 表示する出荷日の候補と、省略時の既定の日は、u5 の `listSlipDates`（C5。覆い索引の走査。50 ミリ秒の確かめは u5 の要件）をそのまま使う。u6 は、これに問い合わせを足さない。候補がなければ「今日」（u4 の `Today`。問い合わせなし）。
- バッチ数・当日累計バッチ数の初期値は、読み出した 1 日のバッチ（一覧の行）から、メモリの上で求める。伝票ごとの最大 + 1（99 を超えれば空）と、その日の最大 + 1（999 を超えれば空）。空のときは、利用者が使っていない番号を入れる（空きがなければ登録できない。機能設計の規則どおり）。問い合わせは足さない（初期値は表示だけで、確定は登録の取引の中。BR51.1・BR51.2）。
- 準備した文（prepared statement）は、ストア（`BatchStore`・`LineStore`）の作成のときに 1 回だけ作って使い回す（u3・u4・u5 と同じ）。

## 2. 読む回数（NFR9.16）

| 呼び出し | 問い合わせ | 回数 |
|---|---|---|
| 画面の一覧 `GET /api/batches`（出荷日を指定する） | 出荷日の候補（u5 の `listSlipDates`）1 + バッチ 1 + 伝票の選択肢（u5 の `listSlipsByDate` 1 + u3 の `getMixesAndContracts` 3 回以内）+ 使用中のビン（u3 の `listBins(true)`）1 | 7 以内 |
| 同（出荷日を省略する。画面を開いたとき） | 既定の日は、候補の先頭から決める（問い合わせを足さない。候補がなければ `Today`）。あとは上と同じ。伝票が 0 件の日は `getMixesAndContracts` を呼ばない（0 回） | 7 以内 |
| `GET /api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}` | バッチ 1 + 明細 1 + 使用中のビン（`listBins(true)`）1 + 登録済みのビン（`getBins`）1 | 4 以内 |
| C6 `listBatchesOfSlips` | §3 | 重複を除いたキーの 500 件ごとに 2 |
| ビンの見張り・伝票の見張り | §4 | 各 1 |

一覧の行（バッチ）に足す車番・配合番号・現場名は、伝票の選択肢のために読んだ伝票（1 日分）と `getMixesAndContracts` の結果を、バッチの行に引き当てる（メモリの上。バッチは必ず、その日の伝票に属す〔外部キー〕）。バッチ 1 件ごと・明細 1 行ごと・伝票 1 件ごとの問い合わせ（N+1）を作らない。バッチ 1 件の読み出しの `getBins` は、そのバッチの明細のビン番号をまとめて 1 回で読む。バッチの明細が何行でも、回数は 4 のまま。

NFR9.16 のテストは、1 日のバッチが 10 件の日と 100 件の日で、一覧（出荷日を指定した経路・省略した経路）が 7 回以内で、2 つの日の回数が同じであること、バッチ 1 件が 4 回以内であること（`tests/u6/support/queryCounter.ts`。u4 の `tests/u4/support/queryCounter.ts` と同じ作り。そのまま読み込んで使えるなら、複製しない）。

## 3. C6 `listBatchesOfSlips` の読み方（NFR9.15）

`BatchReference`（`src/server/batch/reference.ts`）が、次の手順で読む。

1. 入力は、C6 の契約（`input: { slipKeys[] }`）どおり、伝票のキーの型 `SlipKey[]`（出荷日・出荷No・枝番・伝票No の 4 つの値のオブジェクト。u5 の入口の型）で受ける。文字のキー（`formatSlipKey` が作る `{出荷日}/{出荷No}/{枝番}/{伝票No}`。`parseSlipKey` が読む）は、u3・u5 の口の見張りが受け取る形で、C6 では使わない。1 件ごとに、形を調べる（`isValidShipDate`〔実在する日付で年 2000〜2099〕と、整数であること・出荷No 1〜999・枝番 1〜99・伝票No 1〜999。型を合わせるだけで、10 進の値は扱わない）。形が正しくない（範囲外・整数でない）キーは捨てる（問い合わせに数えない。例外にしない。NFR8.56）。
2. 重複を除き（4 つの値が全部同じものを 1 つにする。比べる文字は `formatSlipKey` で作ってよい）、(出荷日, 出荷No, 枝番, 伝票No) の昇順に並べる（比較は文字列の出荷日と整数 3 つ。`Number` で 10 進を扱うのではなく、整数の比較だけ）。並べてから 500 件（`IN_CHUNK_SIZE`。u3 の入口の定数）ずつに分けるので、分けた結果の順番どおりに連結すれば、全体が (伝票のキー, バッチ数) の順になる。再び並べ替えない。
3. 1 つのまとまりごとに、バッチを 1 回（`SELECT ... FROM batches WHERE (ship_date, ship_no, branch_no, slip_no) IN (VALUES (?,?,?,?),...) ORDER BY ship_date, ship_no, branch_no, slip_no, batch_no`）、明細を 1 回（同じ形で `batch_lines`。`ORDER BY ..., batch_no, bin_number`）。計 2 回。
4. 明細をバッチのキーでまとめ（`Map`）、バッチごとに付ける。バッチがない伝票は結果に出ない。値は、保存した 10 進の文字のまま（`Number` にしない）。

行値の `IN` の入れ物 `KeyTupleQuery` は、u5 の `slip/keyTupleQuery.ts`（3 列）の作りを、4 列にして `src/server/batch/keyTupleQuery.ts` に置く（u5 の部品は u5 の入口にない。tech-stack-decisions の T44）。「?」の並び（`(?, ?, ?, ?)` をキーの件数ぶん）だけを組み立て、値は埋め込まない。文は、キーの件数（500 件と、その余り）ごとに 1 回だけ組み立てて準備し、使い回す。1 回の文の値は最大 500 × 4 = 2000 個で、SQLite の上限（32766）より十分に小さい。

問い合わせの回数の確かめ（境界）: キーが 0 件・1 件・500 件・501 件・同じキー 600 件（重複を除くと 1 件）・形が正しくないキーだけ、で、問い合わせが 0・2・2・4・2・0 回。実行計画の基準（NFR9.15）: バッチと明細の文に、表そのものの全件の走査（`SCAN batches`・`SCAN batch_lines` に `USING ... INDEX` がないもの）がない。`VALUES` の並び（渡したキー自身）の走査は、表の走査ではない。時間（`timing`）: 1 日分（数十伝票・バッチ百件前後）で 50 ミリ秒、500 件の伝票で 200 ミリ秒、1000 件（まとまり 2 つ）で 400 ミリ秒（それぞれ 50 回の平均）。年単位の件数は対象外。

## 4. 見張りの数え（NFR9.17）

- ビンの見張り（u3 の口へ登録。`registrant: 'u6'`）の `countUsages(binKey)`: キーの文字を桁ごとに整数にし（`digitsToInt`。u4 の入口）、1〜13 の範囲外・数字でない文字は、問い合わせをせず 0 件。範囲内なら `SELECT COUNT(*) AS n FROM batch_lines WHERE bin_number = ?` を 1 回。実行計画は `SEARCH batch_lines USING COVERING INDEX idx_batch_lines_bin_number`（索引の中だけで数える）。件数は「動荷重」（`USED_BY.dynamicLoad`）で、明細の行数。
- 伝票の見張り（u5 の口へ登録。`registrant: 'u6'`）の `countUsages(slipKey)`: `parseSlipKey`（u5 の入口）で読み、読めなければ問い合わせをせず 0 件。読めれば `SELECT COUNT(*) AS n FROM batches WHERE ship_date = ? AND ship_no = ? AND branch_no = ? AND slip_no = ?` を 1 回。主キーの先頭 4 列で引く（`SEARCH batches USING ... INDEX`）。件数は「動荷重」で、バッチの数（明細の行数ではない。BR53.3）。
- 見張りは、読むだけ・同期・同じ接続（取引の中で呼ばれても整合する）。1 回 50 ミリ秒の確かめは、ビン 1 つを 15 万行ほどが使うデータ（明細 200 万行を 13 ビンに散らしたもの）と、バッチが 4 つある伝票で、200 回の平均。
- ビンの削除のとき、保存先の外部キー（`RESTRICT`）が子の行（`batch_lines`）を調べる。この確認も、ビン番号の索引で引ける（追加の索引が 1 つだけで足りる理由。T41）。

## 5. 書き込み（NFR9.18）

- 登録は、1 つの取引（`BEGIN IMMEDIATE`）で、伝票の確認（u5 の `getSlip`。1）・使用中のビン（`listBins(true)`。1）・バッチ数の重複（主キーの引き当て。1）・当日累計バッチ数の重複（一意の制約の索引の引き当て。1）・バッチの挿入（1）・明細の挿入（設定値が入っている行だけ。最大 13）。約 18 回の問い合わせが上限で、200 ミリ秒に十分入る。
- 修正は、宛先のバッチの読み出し（1）・既存の明細（1）・使用中のビン（1）・登録済みのビン（`getBins`。1）・当日累計バッチ数の重複（1。変えたときだけ）・バッチの `UPDATE`（1）・明細を消す（1）・入れ直す（最大 13）。約 20 回。削除は、宛先の確認（1）と削除（1。明細は `CASCADE`）。
- 明細の入れ替えは、準備した 1 つの `INSERT` 文を、行の数だけ呼ぶ（まとめて 1 つの長い文にしない。途中の失敗の差し込み〔reliability-design §1 の `beforeLineWrite`〕と、行ごとの値の渡しを単純に保つ。13 行が上限で、まとめる利点が小さい）。
- 重複で失敗するときの「次の番号」（メッセージ用）は、失敗する経路でだけ、`SELECT MAX(batch_no) FROM batches WHERE (主キーの先頭 4 列)`（主キーの先頭 4 列で引く）と、`SELECT MAX(daily_batch_count) FROM batches WHERE ship_date = ?`（一意の制約の索引。`SEARCH ... USING COVERING INDEX`）を 1 回ずつ。成功の経路は、これらを呼ばない。
- 実行計画のテスト（`tests/u6/support/explain.ts`。u4 の `tests/u4/support/explain.ts` と同じ作りで、`SCAN ... USING (COVERING) INDEX` と `VALUES` の並びを許し、`USE TEMP B-TREE FOR ORDER BY` を許す）を、バッチ 20 万件・明細 200 万行のデータ（`seedBulkBatches`。架空の値。1 つの取引で、準備した文を使ってまとめて入れる）で行う。対象は、一覧・1 件・明細・重複の検査 2 つ・最大の 2 つ・見張りの 2 つ・C6 の 2 つ。
- 書き込みの取引（`BEGIN IMMEDIATE`）が鍵を持つ時間は、上の問い合わせの合計だけ。取引の中で、ほかの読み出し（C5・C3）を呼ぶが、どれも同じ接続・同期で、別の取引を開かない。

## 6. 画面（NFR9.19・NFR3.9・NFR4.6）

- `React.lazy` で、S-4 の画面を分ける（最初の読み込みを軽く保つ。`App.tsx` の `/batches` の経路。メニューの項目は、すでにある）。
- 明細の表は、使用中のビンの行（最大 13 行）を、ページ分け・仮想化なし・新しい依存なしの、普通の表（`<table>`）で描く。1 つの欄の入力では、その行の検査（`checkLine`。`batchChecks.ts` の純粋な関数）だけを呼び、ほかの行を調べ直さない（行の状態を行ごとに持ち、`React.memo` で、変わった行だけを再描画する）。全行の検査は、登録・修正の送信のときに 1 回。確かめ方は、部品のテストで、13 行の表の 1 つの欄に入力したとき、`checkLine` の呼び出しが 1 行分だけであること（検査の関数の差し替えで数える）。時間そのものは、部品のテストで測らない（手の確認〔Build and Test〕に任せる）。
- ビンの小数桁にそろえた表示（0 を足す）は、文字の操作だけの関数 `padDecimal(text, places)`（`batchLines.ts`）で行う（`Number`・`toFixed` を使わない）。保存した値の小数桁のほうが多いときは、その桁のまま（丸めない。BR54.4）。
- バッチの一覧は、幅 1024px 以上は表、360px 以上 1024px 未満はカード（u1 の決まり）。切り替えは CSS のコンテナ・メディアの規則で行い、部品のテストで `matchMedia` の差し替えで 2 つの表示を確かめる。明細の表だけは、`overflow-x: auto` の枠に入れる（ページ全体は横にスクロールしない。NFR3.9）。確かめ方: 部品のテストで枠があること。360px と 1024px の見え方は、手の確認。
- キーボード（NFR4.6）: Enter での欄の移動は、u1 の `onEnterMoveKeyDown`（`src/web/frame/enterMove.ts`）を、画面の入力欄全体（上の欄と明細の表を、1 つの囲みにしたもの）に付ける。この部品は、読み取り専用・無効の欄を飛ばして DOM の順に移り、最後の欄で `SUBMIT_MARK` の付いた登録ボタンへ移る。表面水率が入力できない行（骨材でないビン）は、入力欄ではなく、文字だけの表示（または `readOnly` の欄）にするので、この部品が自然に飛ばす。行の最後の欄から次の行の先頭へ移るのも、DOM の順のとおり。u6 専用の移動の関数は、この部品で足りる間は作らない（足りないと分かったときだけ、`batchLines.ts` に足す）。修正中の伝票・バッチ数の欄（読み取りだけ）が選択欄（`select`）のときは、`readOnly` が効かないので、`disabled` にする。u1 の `onEnterMoveKeyDown` は、`input`・`select`・`textarea` を対象にし、`disabled` と `readOnly` の欄を移動の対象から外す（`isMovable`）ので、読み取りの欄は Enter の移動で飛ばされる。`disabled` の欄は送信の値に含まれないので、画面は、宛先を読み出した状態から持ち、欄の値に頼らない。確かめ方: 部品のテストで、修正中の伝票の欄が `disabled` で、Enter の移動がそこを飛ばすこと。フォーカスの順は DOM の順（表示日・伝票・当日累計バッチ数・バッチ数・計量時刻・練量・明細の各行・ボタン）。一覧の行は、矢印キーで選び（u1 の `useRowSelection`）、Enter で入力欄に出す。状態は、文字とアイコンで示す。読み込み中・0 件・伝票がない日・失敗は別の表示。選んだ行は色と枠の両方。行ごとの誤りは、その行の欄に、文字と枠で示す（`aria-invalid` と、欄の隣の文）。削除の確認の既定は「いいえ」、登録・修正の確認の既定は「はい」（u1 の `ConfirmDialog` の既定の指定）。

## Sources

- `performance-requirements.md`。u3・u4・u5 の `performance-design.md`。`src/server/slip/reference.ts`・`src/server/slip/keyTupleQuery.ts`・`src/server/slip/slipStore.ts`・`src/web/frame/enterMove.ts`。

## Assumptions & Open Questions

- 行値の `IN` は SQLite 3.54.1 で使える（u4・u5 で確認済み）。SQLite を更新したあとも、問い合わせの回数のテスト（NFR9.15・NFR9.16）で、回数が変わらないことを確かめる。[assumption]
- 一覧の並べ替えの一時的な並べ替え（`USE TEMP B-TREE`）は、1 日のバッチ（百件前後）が対象で、許す。1 日の件数が桁違いに増えたときは、計量時刻の索引を足すかを、実測のあとに判断する（今は足さない。T41）。[assumption]
- Enter の移動は、u1 の `onEnterMoveKeyDown` で足りる、と置いた。表の中で行をまたぐ移動・表面水率の飛ばしが、部品のテストで期待どおりにならなければ、u6 に小さな関数を足す。[assumption]
- 画面で、u3・u4・u5 の共通の部品（`useMasterEditor`・`useRowSelection`・`ConfirmDialog` など）を使えるかは、実際の作りで確かめる（使えなければ、u6 で小さく足す）。[assumption]
