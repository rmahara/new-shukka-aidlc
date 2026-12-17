# 使う技術の決定 — u7-reporting

元になった資料: u1 の `tech-stack-decisions.md`（T1〜T14）、u2（T15〜T20）、u3（T21〜T26）、u4（T27〜T33）、u5（T34〜T40）、u6（T41〜T46）、`functional-design/rules.md`・`entities.md`・`functional-spec.md`、このユニットの `security-requirements.md`・`performance-requirements.md`・`reliability-requirements.md`・`scalability-requirements.md`・`observability-requirements.md`。

u7 は、u1〜u6 の決定（TypeScript・Node.js・Fastify・React・SQLite〔better-sqlite3〕・Zod・pino・Vitest・decimal.js）をそのまま使う。ここでは、u7 で新しく決めることだけを書く。番号は、u6 の最後（T46）に続けて T47 から付ける。

## 決定の一覧

| # | 分野 | 決定 | 理由 | 検討した別の案 |
|---|---|---|---|---|
| T47 | 保存先 | 保存先の表・索引・制約を足さない（`src/server/db/schema.ts` を変えない）。起動のたびに実行する準備の文（`CREATE ...`）も足さない。u7 は SQL を持たず（`db.prepare`・`db.exec` を使わない）、他ユニットの読み出しの口（C3 `MasterReference`・C4 `PlanReference`・C5 `SlipReference`・C6 `BatchReference`）だけで読む。帳票は保存しない（ファイル・キャッシュも持たない） | NFR7.44・NFR7.42。BR60.2（読むだけ。表・見張り・採番なし） | 帳票の結果を表に保存して再発行に使う（範囲外。保存データが変わると食い違う）、u7 専用の読み出し用の SQL（結合）を持つ（u3〜u6 の口を通さず、各ユニットの規則・引き方の保証が二重になる。口を使う方が、問い合わせの回数が少なく、固定できる） |
| T48 | 読み出しの組み立て（C3〜C6 の呼び方）と一貫性 | 帳票の作成は、1 つの同期の処理の中で、(1) 入力の検査 → (2) 読み出し → (3) 組み立て、の順に行う。読み出しの順と回数は、BR60.3 のとおり（単位量計量印字記録は 11 回以内、納入書は 7 回以内。NFR9.22）。読み出しは、データベースの接続の読み取りの取引（`db.transaction(work)()`。`BEGIN` のまま。`BEGIN IMMEDIATE` にしない）に、すべて入れる。取引の外へ出すのは、読み出しの結果（メモリの値）だけで、組み立て（u2 の計算・ページ分け）は、取引の中で続けても外でも、同じ結果になる（読み出しの結果だけを使う）。u7 の部品（`createReportModule` 相当）は、接続（`Db`）と、4 つの読み出しの口を受け取る。渡すキー・番号は、重複を除いてから渡す。件数の上限は、(a) 500 伝票は `findSlips` の結果の件数、(b) バッチ 2000 件は `listBatchesOfSlips` の結果の件数（読んだ直後、ほかの読み出しの前）、(c) 1000 ページはページ分けのあとの全ページ数、(d) 納入書の 200 件は `listSlipsOfPlan` の結果の件数で判定する（NFR9.21）。(a)（u5 の口に件数だけを数える操作がないため、範囲の伝票をすべて読んでから判定する。NFR9.21 の「5 万件で 1 秒以内」で、この読み方を許す）。「今日」は、u7 では使わない（画面の初期値だけ。画面がブラウザの現地の日付で作る。BR61.4）。ディレクトリ・名前は、`src/server/report/`・`src/web/report/`・`tests/u7/`（仮。NFR Design で確かめる） | NFR2.15・NFR9.22・BR60.3。読み取りの取引は、別の接続が書いても食い違いを防ぎ、WAL では書き込みを待たせない。同期の読み出しと組み立てで、1 つのプロセスの中の割り込みも防ぐ | 取引を張らず、同期の呼び出しの連続だけに頼る（別の接続が書く場合の食い違いを防げない。取り込みの道具 u8 は、止めて使う前提で、保険として張る）、`BEGIN IMMEDIATE` で張る（読むだけで書き込みの鍵を取り、別の接続の書き込みを待たせる）、件数だけを数える操作を u5 に足す（u5 を変える。500 件の判定のために広げすぎ）、条件に合う伝票を 501 件目で打ち切る（u5 の口を変える必要がある。今は、全件を読んでも 1 秒以内に収まる） |
| T49 | 数値・丸め・計算の使い方（u2 との境界） | 計算は u2 の公開の入口（`src/calc/index.ts`: `assignColumns`・`computeForward`・`judge`・`computeBackward`・`computeDeliveryNoteItems`・`formatDecimal`）だけで行い、u2 の内部のファイルを読み込まない。u2 の戻り（`CalculationOutcome`。ok と value、または problems）は、ok のときの value を使い、problems は帳票全体の失敗にする（NFR7.45）。u7 が自分で行う 10 進の処理は、(1) ビンごとの設定値・計量値の合計（足し算だけ）、(2) 表示用の丸め（桁 5 の値だけ。NFR1.12）の 2 つで、どちらも、`decimal.js`（u1 の依存）で行う。設定は、u2 の `src/calc/decimalContext.ts` の `D` と同じ `Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP })` の複製を、u7 の中に 1 か所だけ置き（グローバルの `Decimal` の設定を変えない）、丸めは u2 の `formatFixed` と同じ `toFixed(桁, ROUND_HALF_UP)`（0 から遠ざかる向き）で行い、結果が 0 で符号が付くとき（`-0.00`）は符号を落とす。10 進の文字を number に変換する書き方（`Number`・`parseFloat`・単項 `+`）を、`src/server/report/**`・`src/web/report/**` で禁止する（ESLint。u3〜u6 の区画の規則を、すべて含める）。画面は、サーバーが返した文字を並べるだけで、計算しない。基準・差の桁の入力の検査（画面）は、u3 の画面・u1 の入力の検査の部品（10 進の文字のまま検査するもの）を使う | NFR1.12・NFR1.13・BR63.4。u2 を変えずに、桁 5 の表示だけを u7 で補う（u2 は作成済み。BR63.4 の決定）。同じ丸めの設定を使うので、u2 と同じ結果になる | u2 の `formatDecimal` の桁を 0〜5 に広げる（u2 を変える。BR63.4 は、広げたら u7 の丸めを戻す、としている。この NFR では決めない）、u2 の内部の丸めの部品を公開してもらって使う（公開の入口を広げる。依頼者の判断）、桁 5 の値を `formatDecimal` に桁 4 で渡して、あとで 1 桁足す（丸めが 2 回になり、値が変わる） |
| T50 | ページ分け | ページ分けは、副作用のない純粋な関数（`paginateSlip` 相当）として、`src/server/report/` に置く。入力は、行の種類の並び（ブロックの区切りが分かる形）・`printCriteria` を反映した行数・定数、出力は `ReportPage[]`（`entities.md`）。定数（紙の幅・高さ 827 × 1169、余白、表の領域 963、行の標準の高さ 13.5、縮小の下限 0.8、計算式の高さ 135、計算式の置き場の上端 141、ブロックの規則）は、名前を付けた定数にまとめ、関数の引数でも差し替えられる（境界のテスト用。NFR7.48）。比べ方（ちょうど入る境界）は、10 進で比べるか、誤差を許す比べ方にする（NFR Design で決める）。画面は、`pages` の `rowFrom`・`rowTo`・`rowScale`・`showFormula` を読んで描くだけで、ページ分けを自分で計算しない（サーバーが決める。レイアウトの一致の厳密な部分を、1 か所に集める） | NFR7.48・NFR3.12・BR64.1。ページ分けは、突き合わせで一致を求められる部分で、境界が多い。純粋な関数なら、データベースなしで境界を網羅できる | 画面（ブラウザ）で、描画しながらページを分ける（ブラウザごとに結果が変わり、旧アプリと一致を確かめられない）、ブラウザの CSS の改ページに任せる（行・ブロックの規則を再現できない）、行の高さを実測する（画面・フォントに依存する） |
| T51 | HTTP の操作（C8） | `GET /api/reports/unit-weighing`（query: `shipDateFrom`・`shipDateTo`・`shipNoFrom`・`shipNoTo`・`printCriteria`）と `GET /api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}` の 2 つ。u1 の操作の定義（`routeDef`）で作り、`auth: required`、OpenAPI に載せる。`printCriteria` は、承認済みの契約の追加（`contract-summary.md` に反映済み）。入力は Zod のスキーマ（u1 T6）と、u1 の入力の検査の部品。出荷No の形・前後の検査は、u5 の公開の入口と同じ規則を使い（`digitsToInt`・`isValidShipDate`・`parseSlipKey`・`formatSlipKey`）、欄ごとの誤りを集める。応答は `Result`（C0）の形で、本文は JSON。2 つの GET の応答に `Cache-Control: no-store` を付ける（NFR8.62）。応答の本文は、実行時に、要素ごとの検査をしない（大きさが最大 16 MB のため。形は、型と OpenAPI の定義で保つ）。出荷No の「短い方の長さまで文字で比べる」規則（BR61.1）は、u7 に置く | NFR8.59〜NFR8.62・NFR9.24・BR61.1・BR65.1。u4〜u6 と同じ作りで、OpenAPI と食い違わない | 帳票を POST で作る（読むだけの操作に合わない。キャッシュの制御が難しい）、基準を GET に渡す（基準の保存は u3 の操作で、帳票の GET が基準を二重に持つ。BR61.3）、応答の全要素を実行時に検査する（500 伝票で時間と大きさが目標を超える）、帳票を PDF で返す（PDF の部品が要る。印刷はブラウザの機能。Q6） |
| T52 | 画面と印刷 | u1 の共通の枠（C10）と React で、S-5（`/reports/unit-weighing`。メニューの項目は、すでにある）と S-5a（`/reports/delivery-note`。メニューに置かない）を作る。紙面は、画像でなく、文字と表（`<table>`・見出しは `th`）で描く（新しい依存なし）。紙面の要素の大きさは、用紙より 0.5 mm 小さい絶対の長さ（A4 縦 209.5 × 296.5 mm、A5 横 209.5 × 147.5 mm。旧システムの 827 × 1169・827 × 583〔1/100 インチ〕は、用紙より 0.06 mm ほど大きく、空白のページの恐れがあるため。NFR3.11）で決め、紙面の中の座標は、1/100 インチを mm に直して使い、紙面の中の位置は、旧システムの規則を写した割合・長さの指定（近似。NFR3.12）。画面の拡大率は、CSS の拡大縮小だけで行い、全体表示は、プレビューの枠の幅に合わせる。画面は、表示中の 1 ページだけを描き、「印刷」を押したときに、全ページを描いてから `window.print()` を呼ぶ（NFR9.25）。用紙の指定（`@page { size: A4 portrait; margin: 0 }`・`@page { size: A5 landscape; margin: 0 }`）は、定数の文字の `<style>` を、それぞれの画面の表示中だけ入れ、画面を離れたら外す（NFR3.11。もう一方の画面の用紙の指定と混ざらない）。印刷では、画面の枠を出さず（`@media print`）、拡大率を掛けず、ページごとに改ページする（`break-after: page`。最後のページには付けない）。フォントは、PC に入っている日本語の等幅のフォントを、`font-family` の候補で指定し、外部のフォント・画像・スクリプトを読み込まない（インターネットに公開しない前提。NFR8.62）。S-5a の経路は、u5 が作る形（`/reports/delivery-note?shipDate=…&shipNo=…&branchNo=…&slipNo=…`）を、u1 の入口の確認の後ろに置いて受ける（BR66.2）。初期値の読み出しは、u5 の `GET /api/slips/dates` と u3 の `GET /api/settings/report-criteria`（NFR9.26）。出荷実績からの「納入書」ボタンの経路の定数（`DELIVERY_NOTE_PATH`）は、u5 のもの（`src/web/slip/deliveryNote.ts`）を、u7 が読み込んで使う | NFR3.10〜NFR3.12・NFR4.7・NFR9.25・BR64.2・BR66.1〜BR66.3。画像でなく文字と表なら、印刷が鮮明で、ブラウザの印刷機能だけで足りる（Q6） | PDF を作るライブラリ・ヘッドレスブラウザを足す（依存の追加と、PC への組み込みが要る。専用の PDF ボタンは付けない決定〔Q6〕）、紙面を canvas・画像にする（文字が選べず、印刷の解像度に依存する）、用紙の指定を全体の CSS に 1 つだけ書く（A4 縦と A5 横が混ざる）、名前つきのページ（`page` の指定）で用紙を切り替える（ブラウザの対応に差がある。画面ごとの `<style>` で足りる）、全ページを常に描いておく（500 伝票で要素が多すぎる。NFR9.25）、表の部品を足す（過剰） |
| T53 | 記録 | pino の記録（u1）。操作の名前の型を持つ小さな部品を u7 に置く（`src/server/report/operationLog.ts` 相当。u6 の部品と同じ作り。項目は NFR8.64）。結果から、記録に出すキー・件数を決める。読み出しの時間と組み立ての時間は、`performance.now()` で測る。`REDACT_PATHS`（`src/server/logger.ts`）に、帳票の中身の名前 7 つ（`addressee`・`companyFactoryName`・`valueText`・`cells`・`rows`・`header`・`mixTable`）と、基準の名前 6 つ（`cementThreshold`・`admixtureThreshold`・`waterThreshold`・`fineAggregateThreshold`・`coarseAggregateThreshold`・`chemicalThreshold`）を足す（直下と `*.` つき。NFR8.63）。遅い帳票（5 秒超）は warn（NFR8.66） | NFR8.63〜NFR8.66・NFR5.7。値が記録の呼び出しに届かない作りにして、伏せる設定は、念のための二重の保護 | u6 の部品を u7 で使い回す（操作の名前の型が u6 専用で、`event` の名前も違う。u3〜u6 でも、各ユニットが部品を持った）、共通の記録の部品に集める（挙動を変えない整理で、u3〜u6 を触る。この NFR では決めない）、読み出しの操作を記録しない（u3〜u6 の決まり。ただし、10 秒の目標を持つ u7 の帳票の作成は、遅いときの原因が分からなくなる） |
| T54 | コードの検査（ESLint）・テスト | ESLint の禁止の規則（`Number`・`parseFloat`・単項 `+`、`dangerouslySetInnerHTML`）の区画に、`src/server/report/**` と `src/web/report/**` を足す（u3〜u6 の区画の規則を、すべて含める）。`db.prepare`・`db.exec` の禁止は、コードの検査のテスト（`src/server/report/**` の文字の検査）で確かめる（NFR7.44）。Vitest。サーバーの操作は Fastify の `inject` で呼ぶ（u1 T10）。u3〜u6 の読み出しの口は、本物を使う（差し替えは、問い合わせの回数を数える・失敗させる・割り込みを差し込むためだけ）。時間の目標（NFR9.20〜NFR9.24）は、直列の `timing` の実行に入れ、カバレッジの計測なしで測る。上の規模のデータ（伝票 5 万件・バッチ 20 万件・明細 200 万行・サンプルと同じ規模の 36 伝票・500 伝票・同じ予定の 200 件。すべて架空）は、テスト用の部品（`seedReportData` 相当。u6 の `seedBulkBatches` の作りを使う）が、アプリを通さずに、準備した文でまとめて入れる。読み出しの一貫性は、取引の中に割り込みを差し込める見張り（テスト用）と、待ち時間 0 の第 2 の接続で確かめる（NFR2.15。u6 の `concurrency.test.ts` と同じ作り）。画面は、`@page` の `<style>`・印刷用のクラス・`window.print` の呼び出しを部品のテストで確かめ、ブラウザの印刷のプレビューのページ数は、手の確認（Build and Test）で確かめる（NFR3.11）。u7 のコードの行カバレッジは 80% 以上（`vitest.config.ts` に u7 の下限を足す。`tests/u7/**` を各 project〔`server`・`timing`・`web`〕の include と、時間に敏感なテストの一覧〔`TIMING_SENSITIVE`〕に足す） | NFR6.8・NFR7.44・NFR2.15、team.md（test-after） | 規模のデータを、アプリの操作で入れる（200 万行は時間がかかりすぎる）、ブラウザを自動で動かす印刷のテスト（ヘッドレスブラウザの依存が要る。手の確認で足りる。利用者が 2 人で、画面は 2 つ） |

## 補足の決定

- 索引・実行計画: u7 は、追加の索引を持たず、SQL も持たない。全件の走査がないことの確認は、それぞれの口の要件（u3・u4・u5・u6）で行う。u7 の要件は、口を呼ぶ回数（NFR9.22）と、口に渡す件数（NFR7.42）の確認。
- 新しい依存: 追加しない。`decimal.js` は u1〜u2 の依存を、u7 のサーバー側でも直接使う（T49）。印刷・PDF・画面の拡大の部品を足さない。
- 計算式の説明 22 行・ヘッダーの項目名・見出しの固定の文字: 旧システムの文のまま、定数として u7 に持つ（BR63.5）。`formulaLines` として帳票全体で 1 回だけ返す（NFR9.24）。
- 画面の部品: u1〜u5 の共通の部品（入力欄・ボタン・状態の表示・カード切り替え）で使えるものは使う。使えなければ、u7 で小さく足す（NFR Design で確かめる）。
- 大文字小文字: 契約コード・配合番号の照合は、大文字小文字を区別しない（u3 の列の照合と同じ。NFR7.46）。u7 が読み出し結果を引き当てるときは、小文字に直したキーで引く（u4 の画面の一覧の作りと同じ）。
- 日付・時刻: 出荷日・納入年月日・計量時刻・発時刻は、日付の型を通さず、文字の操作で作る（時刻帯・地域でずれない。NFR1.13）。

## 使わないと決めたもの

- 新しい依存の追加。u7 は、u1〜u6 の依存だけで作る。
- PDF・画像・CSV の作成、ヘッドレスブラウザ、印刷の専用の部品、外部のフォント、仮想化の仕組み、結果の保存（キャッシュ）、帳票の再発行の履歴、別スレッドでの組み立て（作成中の待ちは許す。NFR7.43）。
- u7 専用の保存先の表・索引・採番・見張り・口・起動の確認の部品。

## 影響

- u1: `REDACT_PATHS` に 13 の名前を足す。`app.ts`・`main.ts` の組み立てに u7 の 2 つの操作を足す（組み込みの一覧は変えない）。`eslint.config.js`・`vitest.config.ts` に u7 の区画を足す。`schema.ts` は変えない。画面の経路に S-5a（`/reports/delivery-note`）を足す（S-5 の経路・メニューの項目はすでにある）。
- u2: 変えない（公開の入口だけを使う）。`formatDecimal` の桁の上限（0〜4）は、u7 が桁 5 の値を自分で丸めることで補う（T49）。
- u3: 変えない（読み出しの口と、基準の保存の操作を使う）。
- u4: 変えない（`getPlans`・`digitsToInt`・`isValidShipDate` を使う）。
- u5: 変えない（`findSlips`・`getSlip`・`listSlipsOfPlan`・`parseSlipKey`・`formatSlipKey`、`GET /api/slips/dates`、画面の `DELIVERY_NOTE_PATH` を使う）。
- u6: 変えない（`listBatchesOfSlips` を使う）。
- u8: u7 の 2 つの GET（C8）の応答（文字の固定桁）を読んで、旧アプリの正解データと突き合わせる。u8 が帳票を作るために、`printCriteria` を指定できる。

## Sources

- u1〜u6 の `tech-stack-decisions.md`。`rules.md` の BR60.1〜BR66.3。`entities.md`。`contract-summary.md` の C2〜C6・C8・C10。u2 の公開の入口（`src/calc/index.ts`）。u5 の `src/web/slip/deliveryNote.ts`。u6 の実装（`src/server/batch/reference.ts`・`src/server/main.ts`）と `src/server/db/database.ts`・`src/server/logger.ts`・`eslint.config.js`・`vitest.config.ts`。

## Assumptions & Open Questions

- 読み取りの取引（T48）のために、u7 が接続（`Db`）を受け取る作りは、仮。u3〜u6 の口の中の保存先の部品は、すべて同じ接続を使うので、u7 が張った取引の中で動く（同じ接続）。確かめられなければ（取引が口の読み出しに及ばない場合）、NFR2.15 の確かめ方を、「同じプロセスの同期の呼び出し」に限る（`scalability-requirements.md`）。[assumption]
- u7 が `decimal.js` を直接使う（T49）ことは、`src/calc` の内部の丸めの設定を公開しない決定（T15）と両立する、と考えた。u2 を広げる・内部の部品を公開してもらうかは、依頼者の判断に任せる。[assumption]
- 500 件の判定のために、範囲の伝票をすべて読む（T48）。伝票 5 万件の全範囲でも 1 秒以内に収まる見込み（NFR9.21）。収まらないと分かったら、u5 の口に件数の上限を渡す操作を足すか、出荷日の範囲に上限を置くかを、依頼者に確認する。[assumption]
- ページ分けの定数（963・13.5・0.8・135・141 など）は、旧システムのコードから `rules.md` が写した値。値の正しさは、突き合わせ（u8）で確かめる。[assumption]
- 起動の組み立ての名前（`createReportModule`・`registerReportRoutes`・`paginateSlip`・`seedReportData`・ディレクトリ `src/server/report/`）は仮。NFR Design で確かめる。[assumption]
- 画面で、u1〜u5 の共通の部品を使えるかは、実際の作りで確かめる（使えなければ、u7 で小さく足す）。[assumption]
