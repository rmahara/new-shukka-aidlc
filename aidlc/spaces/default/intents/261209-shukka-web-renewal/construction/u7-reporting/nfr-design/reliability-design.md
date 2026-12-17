# 信頼性の設計 — u7-reporting

元になった資料: `nfr-requirements/reliability-requirements.md`（NFR7.44〜NFR7.49・NFR1.12・NFR1.13・NFR6.8）、`functional-design/rules.md`（BR60.2〜BR60.4・BR61.2・BR62.1〜BR62.3・BR63.1〜BR63.5・BR64.1・BR65.1〜BR65.4）、`entities.md`（帳票の中身の 7 つの形・保存先の決まり）、`tech-stack-decisions.md`（T47〜T50・T53・T54）、u3〜u6 の `reliability-design.md`、実装（`src/calc/{index,types,formatDecimal,decimalContext,validate}.ts`・`src/server/main.ts`・`src/server/app.ts`・`src/server/db/database.ts`・`src/server/master/guardCheck.ts`・`tsconfig.server.json`・`tsconfig.web.json`・`vitest.config.ts`）。

## 1. 作成の型（NFR7.44・NFR7.49）

u7 の 2 つの操作は、書き込みの型（取引・重複の検査・保存）を持たない。型は、次の 1 本だけ（`ReportService`。`reportService.ts`）。

```
入力の検査（取引の外。誤りがあれば何も読まない）
  → 読み出し（読み取りの取引の中。口の呼び出しだけ。scalability-design §3）
  → 組み立て（取引の外。純粋な関数。メモリの値だけを使う）
  → Result を返す
```

- 業務の失敗（入力の誤り・上限・伝票がない・u2 の problems）は、`Result` を返す（例外にしない）。想定外の失敗（口の失敗・u2 の例外・想定外の例外）は、`ReportReadError`・`ReportStageError`（`errors.ts`。固定の文だけで、`cause` を持たない）か、そのままの例外を投げ、u1 の共通のエラー処理が unexpected（500）にする。
- 何も書かない: `INSERT`・`UPDATE`・`DELETE`・`CREATE`・`DROP`・`PRAGMA` を発行しない。`db` を使うのは `readTransaction.ts` の 1 か所（読み取りの取引。`BEGIN`）。採番の表・履歴・出力済みの印・キャッシュ・ファイルを持たない。
- 確かめ方（NFR7.44）: 2 つの GET を、成功・0 件・入力の誤り・作れない伝票・想定外の失敗のそれぞれで呼び、前後で全表（u1〜u6 の表。`sqlite_master` から一覧を取る）の内容の要約（行数と、主キー順に並べた全列の文字列の連結の要約）が同じ。ファイルのデータベースで、呼び出しの前後のファイルの変更時刻・大きさが変わらない（WAL の書き込みがない）。コードの検査（`structure.test.ts`）で、`src/server/report/**` に書き込みの文・`db.prepare`・`db.exec`・`pragma(` がない。

**サービスの形**（`ReportService`）:

| 関数 | 入力 | 出力 |
|---|---|---|
| `unitWeighing(condition)` | 検査済みの `UnitWeighingCondition` | `ReportOutcome<UnitWeighingReport>`（`result: Result<…>`・`measure: ReportMeasure`） |
| `deliveryNote(key)` | 検査済みの `SlipKey` | `ReportOutcome<DeliveryNote>` |

`ReportMeasure` は、`readMs`・`buildMs`・`slipCount`・`pageCount`・`warningCount`・`printCriteria`（納入書は含まない）・失敗のときの `failedSlips`・`failedFields`・`omittedSlips`。記録の部品（`withReportLog`）が、これだけを受け取る（`observability-design.md`）。時計は、`hooks.now`（既定 `performance.now`）。

## 2. 1 件でも作れなければ全体を失敗に（NFR7.45・BR60.4）

- **u2 の呼び出しの入口を 1 つにする**（`u2Gateway.ts`）: `src/calc` の公開の入口（`index.ts`）を読み込むのは、このファイルだけ（`structure.test.ts` が、ほかのファイルに `calc` の読み込みがないことを確かめる）。`Calculator`（`assignColumns`・`computeForward`・`judge`・`computeBackward`・`computeDeliveryNoteItems`・`formatDecimal` の 6 つの型）を持ち、既定は u2 の実物。`hooks.calc`（テスト用）で、一部を差し替えられる（例外を投げさせる・problems を返させる）。
- 各呼び出しは、段階の名前（`stage`: `sum`・`round`・`columns`・`forward`・`judge`・`backward`・`format`・`deliveryNote`）つきの包みを通る。包みは、(a) `ok: false`（problems）なら、`ReportCalcProblem`（段階・problems の `field` と `message`。伝票のキーは、組み立ての外側が付ける）を投げる。(b) 例外なら、`ReportStageError(stage)`（固定の文。元の例外を持たない）に包んで投げ直す。
- 伝票ごとの組み立て（`buildSlipSheet`）が `ReportCalcProblem` を投げたら、`unitWeighing.ts` の外側の繰り返しが、その伝票を失敗の一覧に積み、次の伝票へ進む。`ReportStageError`・それ以外の例外は、積まず、すぐ投げる（unexpected）。全伝票を回したあと、失敗の一覧が空でなければ、帳票を作らず、invalid_input を返す（部分的な帳票は返さない）。
- **invalid_input の形**: `errors` は、先頭の 5 件の伝票について、1 件ずつ `{ kind: 'invalid_input', field: '', message: '出荷日 X の出荷No NNN-NN の伝票No N の帳票を作れませんでした。', details: { problems: [{ field, message } …先頭の 5 件まで] } }`（u2 の `field`・`message` を、そのまま `details` に入れる。値は文に入れない）。6 件目以降は、1 つの `errors` 要素「ほかに N 件の伝票も作れませんでした。」（`details.omitted`）にまとめる。`errors` の大きさは、最大 6 要素 × 問題 5 件に収まる（画面が先頭の数件までを出す。NFR7.45 の Open Question の答え）。
- 失敗したあとも、同じ操作をやり直せる（途中の状態が残らない。何も書かないため）。0 件は失敗ではない（`ok`・空の帳票）。
- 画面は、`errors` の先頭の文（伝票を示す文）を、最大 5 件まで出し、「帳票を作れませんでした」と再試行（もう一度「プレビュー」）を出す。前に開いていた帳票は閉じる。部分的な帳票を出さない。
- 確かめ方（NFR7.45）: 36 伝票のうち 1 件を、u2 の入力の約束から外れる値（保存先に直接入れた壊れた値。ビン番号が重なる明細・桁が範囲外の設定値）にして、帳票全体が invalid_input になり、`slips` が返らず、文に壊れた伝票のキーが含まれ、値が含まれないこと。7 件壊したとき、5 件の文と「ほかに 2 件」。壊れたデータを直したあと、同じ操作が成功すること。`hooks.calc` で例外を投げさせ、unexpected になり、応答に内部の情報がないこと。画面の部品のテストで、失敗の表示と再試行が出て、部分的な帳票が出ないこと。

**u7 自身の 10 進の部品も、同じ包みに入れる**（`decimal.ts` の `sumDecimals`・`roundFixed`）: 保存された値が壊れていると（u3〜u6 の検査を通らず保存先に直接入った値）、`decimal.js` は値を含む `DecimalError` を投げる。そのまま投げると、BR60.4 の invalid_input にならず unexpected（500）になり、u1 の共通のエラー処理が `err`（`cause` を含む）を記録して値が記録に出る。そこで、(1) 2 つの関数は、`Decimal` を作る前に、入力の形を調べる（`/^-?\d{1,40}(\.\d{1,40})?$/`。u2 の入力の約束と同じ範囲）。形が正しくなければ、`ReportCalcProblem`（段階 `sum`・`round`、`field` は呼び出し側が付ける名前だけ。値を含めない）を投げる。(2) 形が正しくても `decimal.js` が例外を投げた場合は、`ReportStageError(stage)`（固定の文・`cause` なし）に包む。(3) 両方とも、伝票ごとの組み立ての外側（§2）の繰り返しが、u2 の problems と同じ扱いで受ける（`ReportCalcProblem` は失敗の一覧に積み、`ReportStageError` はすぐ投げる）。段階の名前は、`sum`・`round` を足す（`observability-design.md` の `stage` の語に含める）。

確かめ方: 壊れた設定値・計量値（`'1e5x'`・空でない非数値・41 文字の数字・`NaN`）を持つ伝票で、帳票全体が invalid_input になり、文にも記録にもその値が出ないこと。`decimal.js` の例外を差し込んで、unexpected になり、記録に値が出ないこと。

## 3. 見つからないもの・空のもの（NFR7.46）

すべて、失敗にしない。実装は、`Map` の引き当ての結果に既定値を付けるだけ。

| 場合 | 実装の扱い |
|---|---|
| (1) 契約・配合が見つからない伝票 | 配合 = なし。施工者名・現場名・配合番号以外の配合の項目（呼び方・容積割増・細骨材率など）は空の文字。配合で使うビンを持たない。納入書も同じ（BR65.1）。契約コード・配合番号の照合は、小文字にしたキーで引く（u3 の列の照合と同じ） |
| (2) 会社名・工場名が未設定 | u3 の `getCompanySetting` が空の文字を返す（そのまま使う） |
| (3) 基準が未設定 | u3 の `getReportCriteria` が既定（基準 0・差の桁 0）を返す（そのまま使う） |
| (4) 配合がない伝票 | `usedInMix = true` のビンがない。動荷重のビンだけが、列の後ろに詰まる（u2 の `assignColumns` の約束） |
| (5) バッチが 0 件の伝票 | バッチごとでない行（c・d・〔A〕・p・〔B〕・w など）だけで作る。`batchTimes` は空。`e`・`f` の行はバッチ行なので出ない |
| (6) 列が 0 の伝票 | `columns` が空。セルが空の配列の行を作る（見出しと、列に頼らない行〔固定の文字〕だけ） |
| (7) 予定の指示値がないビン | 配合表単位量を指示値に使う。配合の行がないビンは空欄（BR63.1） |
| (8) ビンマスタにない・使用中でない・区分の列に入りきらないビン | 列・計・判定に入れず、警告（BR62.3。`warnings.ts`）。区分が 1〜6 でない使用中のビンは、警告を出さず値も入れない |
| (9) 条件に合う伝票が 0 件 | `ok`・`slips` が空・`pageCount` が 0・`warnings` が空。`companyName` は空の文字・`differenceDigits` は 0（0 件のときは、会社名・基準を読まないため。`performance-design.md` §2。画面は、0 件でプレビューを開かない）。`formulaLines` は返す。納入書で伝票がないときだけ not_found |

確かめ方: 欠けた架空の伝票を 1 つずつ作り（9 通り）、帳票が作られ、空の文字・既定の値・警告になること。契約コードの大文字小文字を変えた伝票で、同じ契約が見つかること。

## 4. 数値と表示（NFR1.12・NFR1.13）

**10 進の部品**（`decimal.ts`）: u7 が `decimal.js` を読み込む唯一のファイル。`Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP })` を、ここに 1 つだけ置く（u2 の `src/calc/decimalContext.ts` の `D` と同じ設定。全体の `Decimal` の設定を変えない）。公開は 2 つ。

- `sumDecimals(values)`: 10 進の足し算（丸めない）。入力の形を先に検査する（上の「10 進の部品も、同じ包みに入れる」）。空欄（`null`）は飛ばし、1 つも値がなければ `null`。戻りは、指数表記にしない文字（`toFixed()`）。ビンごとの設定値・計量値の合計（BR63.2）に使う。
- `roundFixed(text, digits)`: 0 から遠ざかる向きで、指定の桁（0〜5）の固定桁の文字にする（`toFixed(digits, ROUND_HALF_UP)`）。`-0` は `0` にする（符号を落とす）。桁区切りなし・末尾の 0 を残す。u2 の `formatFixed` と同じ作り。
- 同じ設定であることの見張り（`tests/u7/server/rounding.test.ts`）: u2 の `D`（`src/calc/decimalContext.ts`。テストは `tests` なので、入口の制限〔`calc/index` のみ〕の対象外）と、u7 の複製の `precision`・`rounding` を比べる。`roundFixed` と u2 の `formatDecimal` を、桁 0〜4 で、同じ入力（`0.5`→`1`・`2.5`→`3`・`-0.5`→`-1`・`-0.0001`・`0`・整数部が 5 桁以上・有効数字 28 桁の値）に当てて、結果が一致すること。桁 5 は、手計算の期待の値。

**表示の桁と、丸める道具**（`display.ts`。行の種類ごとに、決まりを 1 つの表に持つ）:

| 行 | 桁 | 道具 |
|---|---|---|
| f 丸め・k 設定値・t 丸め・v 丸め・w 逆算した配合値・差 | KETA（差は差の桁） | u2 が固定桁で返した文字を、そのまま使う（丸め直さない） |
| ビンごとの〔A〕・〔B〕 | KETA + 1 | u2 が固定桁で返した文字を、そのまま使う |
| m 設定値単位量・骨材の結合セルの計の〔A〕〔B〕 | KETA + 1（0〜5） | u7 の `roundFixed`（u2 は丸めない値で返す） |
| c・d・n・p | KETA | u2 の `formatDecimal`（`format` 段階） |
| e・h・i・j・q・r・s・u | 4 | u2 の `formatDecimal` |
| g 表面水補正（%） | 1 | u2 の `formatDecimal` |
| ヘッダー: 製造量・容積割増・練量 | 2・3・2 | u2 の `formatDecimal` |

- 骨材の結合セルの計の桁は、その区分の最初の列（slot 1）のビンの KETA（〔A〕〔B〕は KETA + 1）。
- `formatDecimal` が problems を返したら、帳票全体の失敗（§2。段階 `format`）。
- 空欄は空の文字（`null` にしない）。`-0` は `0`。
- **差・基準の表記**（`display.ts`）: 差は、u2 の固定桁の文字が、負なら `%` を添えるだけ（`-1%`）、0 以外の正なら `+` を付けて `%`（`+1%`）、0（`0`・`0.0`）なら符号なしで `%`（`0%`・`0.0%`）。基準は、`±` ＋ 保存済みの基準の文字から、小数部の末尾の 0 を落としたもの（`35`→`35`・`2.50`→`2.5`・`0`→`0`・`10`→`10`。整数部の 0 は落とさない）＋ `%`。文字の操作だけ（`Number` を使わない）。
- **ヘッダーの日付**: 日付の型を通さず、文字の操作で作る（`2026-12-01` → `2026/12/01`。納入年月日は `digitsToInt` で月日の 0 を外して `2026年12月1日`）。時刻帯・地域で 1 日ずれない。

確かめ方（NFR1.12・NFR1.13）: 小数桁 4 のビン（細骨材 1 つ）を含む帳票が、失敗せず作られ、m・〔A〕〔B〕が小数 5 桁で出ること。小数桁 0〜4 の各ビンで、m・〔A〕〔B〕が 1〜5 桁。骨材の計の桁が slot 1 のビンの KETA + 1。ビンの小数桁 0〜4 のすべての組み合わせで invalid_input にならないこと。応答の `cells` の要素がすべて文字であること。合計の足し算を、2 進の浮動小数点で誤差が出る値（`0.1` と `0.2`）で行い、結果が正確。差・基準の表記の例（`+1%`・`0%`・`-1%`・`±35%`・`±2.5%`・`0.0%`）。1 月 1 日・12 月 31 日の日付がずれないこと。

## 5. ページ分け（NFR7.48・T50）

**形**（`paginate.ts`・`layout.ts`・`rowBlocks.ts`。どれも純粋な関数・定数。データベース・画面・時計に依存しない）:

- `blocksOf(rows)`: 行の種類の並びから、ブロックの行数の並び（`number[]`）を作る。同じ種類の連続したバッチ行 ＝ 1 ブロック、`difference`・`criterion`・`verdict` の連続 ＝ 1 ブロック（基準の行がなければ 2 行）、ほかの行（c・d・〔A〕・p・〔B〕・w）は 1 行ずつ（BR64.1）。
- `paginateSlip(blocks, layout = DEFAULT_LAYOUT)`: 戻りは `{ rowScale: number; pages: { rowFrom: number; rowTo: number; showFormula: boolean }[] }`。`pageNo`・`pageInSlip` は、組み立ての外側（`unitWeighing.ts`）が、全伝票をまたいで振る。

**比べ方の決定（NFR7.48 の (2)）: 10 進でも誤差つきでもなく、整数だけで比べる。** 長さの単位を 1/10 に取り直し、すべての定数を整数にする（1/100 インチ → 1/1000 インチ。例: 行の高さ 13.5 → `135`・表の領域 963 → `9630`・縮小の下限 0.8 → 行の高さ `108`・計算式の高さ 135 → `1350`・隙間 8 → `80`・計算式を置ける残り `963 − 8 − 135` → `8200`）。行の高さは、行数 n（全行）から、分数（`num/den`）で決める。

| 行数 n | 行の高さ（分数） | 倍率 `rowScale` |
|---|---|---|
| n × 135 ≤ 9630（n ≤ 71） | 135 / 1 | 1 |
| n × 108 ≤ 9630（72 ≤ n ≤ 89） | 9630 / n | 9630 ÷ (n × 135)（n = 72 で約 0.9907、89 で約 0.8015） |
| それ以上（n ≥ 90） | 108 / 1 | 0.8 |

1 ページに置ける行数は、整数の割り算で決まる: `C = ⌊9630 × den ÷ num⌋`、計算式を置ける最後のページの行数は `Cf = ⌊8200 × den ÷ num⌋`。行の高さがすべて同じなので、「k 行がページに入る」は「k ≤ C」と同じで、2 進の浮動小数点を使わない（`rowScale` の数値は、画面の倍率のために返すだけで、比べには使わない）。例: 72 ≤ n ≤ 89 のとき C = n で、n 行は 1 ページにちょうど入る（浮動小数点では、`963 ÷ (n × 13.5) × 13.5 × n` が 963 にならずに溢れる恐れがある境界）。これが「ちょうど入るを入る側にする」の実装になる。

**旧システムの実際の比べ方（調べた結果。`legacy-shukka/src/LegacyShukka/Report/TanniryoLayout.cs`。読み取りのみ）**:

- 旧は C# の `float`（32 ビット）で計算する。縮小の判定は `hitsuyo <= aki`（`hitsuyo = 行数 × 13.5f`、`aki = 1134 − 171`）で、許容なし。縮小の倍率は `max(0.8f, aki / hitsuyo)`。
- 行の置き方（`MakeGyoIchi`）は、行の下端を `y += 行の高さ`（`float` の足し算の繰り返し）で進め、溢れの判定は `y + 高さ > 下端 + 0.01f`（**許容 0.01**）。計算式の判定（`MakeShiki`）も `top + takasa <= 下端 + 0.01f`（同じ許容）。
- 許容 0.01 は、`float` の誤差（963 付近で 1e-4 未満）よりずっと大きいので、旧システムも「ちょうど入る」は「入る」側に倒れる。素朴な倍精度（許容なし）の比べ方とは違う（許容なしで試算すると、72〜89 行のうち 12 通りで溢れるが、旧はそうならない）。
- 旧の `float` の計算を、`Math.fround` で 1 手ずつ再現した試算（行数 1〜200 の 1 行ずつのブロック、バッチ 0〜100 の伝票の形）では、整数で比べた結果（ページごとの行数・計算式のページ）と、すべて一致した。

**結論**: 整数で比べる方法は、旧システムと同じ結果になる（許容 0.01 の効果と、整数の「ちょうど入る」が同じ）。そのうえで、切り替えの手段を `layout` の引数に持たせる: `layout.fit: 'exact-integer' | 'legacy-float32'`（既定は `exact-integer`）。`legacy-float32` は、旧の計算（`Math.fround` による 32 ビットの四則演算・許容 0.01）の再現で、同じ `paginateSlip` の中の比べ方だけを切り替える（`Math.fround(a op b)` は 32 ビットの四則演算と同じ結果になる）。テスト（`paginate.test.ts`）は、2 つの方式を、行数 1〜200 の 1 行ずつのブロックと、バッチ 0〜100 の伝票の形に当てて、ページごとの行数・計算式の位置が一致することを確かめる（ずれを見張る）。サンプル全件の最終的な突き合わせは、u8 が行う。

**置き方**（上から順に。ブロックごと）:

```
page = 空 / used = 0
for 各ブロック b (行数):
  if b <= C:  used + b > C なら（used > 0）次のページへ。置く
  else:       used > 0 なら次のページへ。C 行ずつ置いて、余りを次のページの先頭から続ける
最後のページの used <= Cf なら、そのページに計算式 / そうでなければ、行なしのページ（rowFrom = rowTo + 1）に計算式
```

- ブロックが 1 ページに入らない（b > C。バッチ 89 以上）ときも、ページの先頭からなら C 行ずつ置き、必ず前へ進む（無限ループ・例外にならない）。
- 表の最後の行の下端 ＋ 8 ＋ 135 が下端 1134 以内、は、`used ≤ Cf` と同じ（`171 + used × 高さ + 8 + 135 ≤ 1134`）。
- `showFormula` は、伝票の中で 1 ページだけ true。計算式だけのページは、行を置かない（`rowFrom = rowTo + 1`）。1 伝票のページ数は、表のページ数（計算式が最後の表のページに入れば同じ。入らなければ 1 つ増える）。
- 定数は `layout.ts` に名前をつけてまとめ、`paginateSlip` の引数（`layout`）でも差し替えられる（境界のテストで、小さい領域の高さを使う）。
- 画面は、`rowFrom`・`rowTo`・`rowScale`・`showFormula` を読んで描くだけで、ページ分けを自分で計算しない。

**確かめ方**（`tests/u7/server/paginate.test.ts`。データベースなし）: 境界の一覧のすべて（NFR7.48 の (3)）: 行数 n で 1 ページちょうど・1 行溢れる（n = 71・72）、縮小が 0.8 に届く行数と超える行数（n = 89・90）、ブロックが残りにちょうど入る・1 行足りない、ページの先頭に置いても 1 ページに入らないブロック（バッチ 89 以上）、計算式が下端にちょうど入る（`used = Cf`）・1 溢れて次のページ（`used = Cf + 1`）、`printCriteria` の ON と OFF で 1 行違う、バッチ 0・1・3・4 の伝票。定数を小さい領域の高さに差し替えて、境界を厳密に作る。同じ入力を 2 回渡して同じ結果。バッチ 3 つまでが 1 ページ、4 つ以上が 2 ページ以上（`printCriteria` が ON）の検算。全ページ数（上限 1000）の境界: 上限ちょうどは成功、1 つ超えると invalid_input。

## 6. 起動の組み立て（NFR7.47）

- `main.ts`: u6 の `createBatchModule` のあと（見張りの登録・確認の前でも後でもよいが、u6 の登録の直後に置く）に、`const report = createReportModule(db, { master: master.reference, plan: plan.reference, slip: slip.reference, batch: batch.reference })` を作り、`buildApp` に `report` を渡す。**見張りの登録・起動の確認・組み込みの一覧（`[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT, DYNAMIC_LOAD_UNIT]`）・`reasonOf`・`StartOptions` は変えない。** u7 を示す名前（`REPORT_UNIT` など）を作らない（足すと、u3〜u6 の起動の確認の期待が変わる。u7 は見張りを登録しない）。
- `app.ts`: `AppDeps` に `report?: ReportModule` を足す。渡されたときだけ `registerReportRoutes` を呼ぶ。
- `src/server/db/schema.ts`: 変えない。`src/server/master/guardCheck.ts`・`src/server/slip/**`・`src/server/plan/**`・`src/server/batch/**`: 変えない。
- u7 の部品を組み立てられないこと（u3〜u6 の口がない）は、型の検査（`createReportModule` の引数の型）と、`main.ts` での作る順序で防ぐ。起動を止める確認は足さない。

確かめ方（起動のテスト）: 起動が成功し、2 つの操作が OpenAPI にある（`GET /api/reports/unit-weighing`・`GET /api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}`。タグ `u7-reporting`。`summary` に `printCriteria` の説明）。`BUILT_IN_UNITS` が空のままで、記録の `guard-check`・`slip-port-check` の登録者が u6 までの内容のまま。**u3〜u6 の既存のテスト（空の一覧・登録者の一覧・表の一覧）が、書き換えなしに通ること**（`logical-components.md` §3 で、実際のテストを読んで確かめた）。

## 7. 失敗の範囲・やり直し・バックアップ（NFR7.49）

- 失敗の単位は、1 つの要求だけ（何も書かないので、取り消すものがない。起動の失敗の原因にならない）。想定外の失敗は、u1 の共通のエラー処理が unexpected（500）にし、詳細は記録にだけ残す（値を含めない。`security-design.md` §4）。やり直せる。
- 読み出しの口（C3〜C6）が失敗の `Result` を返したときは、帳票を作らず、`ReportReadError(port)` → unexpected。`findSlips` に、u7 の検査を通った入力を渡して invalid_input が返ったときも、unexpected（BR61.1）。
- u7 の失敗は、u3〜u6 の保存・読み出しに影響しない（読み出しの呼び出しだけで結ばれる。読み取りの取引は、書き込みを妨げない）。u3〜u6 の失敗（口の失敗）は、u7 の帳票を作らせない（保存は起きない）。
- バックアップ: u7 は何も保存しないので、対象を増やさない。データベースのファイルを、アプリを止めてからファイルごとコピーする手順（u3〜u6 の README の 1 行）が、そのまま当てはまる。帳票は、保存データから、いつでも同じものを作り直せる。u7 は README を変えない（確かめ方は、README にその 1 行があること）。

## 8. 品質の下限（NFR6.8）

- `vitest.config.ts` の変更は 4 か所: ①`coverage.thresholds` に、`src/server/report/**`・`src/web/report/**` の行 80% の下限を 2 行足す。②`TIMING_SENSITIVE` に `tests/u7/timing/**/*.test.ts` を足す（`timing` project の include は `TIMING_SENSITIVE` を使うため、別に足さない）。③`server` project の include に `tests/u7/server/**/*.test.ts`、`web` project の include に `tests/u7/web/**/*.test.{ts,tsx}` を足す。時間の目標のテストは、カバレッジの計測中は飛ばし、直列の `timing` の実行（`npx vitest run --project timing tests/u7/timing`）で測る。
- 型の検査の対象: `tsconfig.server.json` の `include` に `src/server/report`・`tests/u7/server`・`tests/u7/support`・`tests/u7/timing` を、`tsconfig.web.json` の `include` に `tests/u7/web` を足す（`src/web`・`src/shared` は、すでに全体が入っている。新しい `src/shared/report.ts` は、両方の型の検査に入る）。
- ESLint の変更は、`security-design.md` §3 のとおり（`eslint.config.js` の 4 か所）。
- テストの方針（NFR6.8）: u2 の計算そのものは、u2 のテストが受け持つ。u7 のテストは、(1) u2 に渡す入力の組み立て（ビンの候補・列の割り当ての入力・指示値の選び方・表面水率・バッチ順）、(2) 結果の行・列への置き方、(3) 警告・ページ分け・見出し・固定の文字、(4) 画面と印刷の指定を、手で計算した架空の小さい例（1 伝票・2 バッチ）と境界の例で確かめる。旧アプリとの全件の突き合わせ（FR9.3）は u8。u7 は、その入力になる帳票の中身が、毎回同じで、文字で返ることを保証する（NFR2.16・NFR1.13）。

## Sources

- `reliability-requirements.md`。u3〜u6 の `reliability-design.md`。`src/calc/{index,types,formatDecimal,decimalContext}.ts`・`src/server/main.ts`・`src/server/app.ts`・`src/server/db/database.ts`・`tsconfig.server.json`・`tsconfig.web.json`・`vitest.config.ts`。

## Assumptions & Open Questions

- 長さを 1/10 に取り直して整数で比べる（§5）。旧システムの比べ方は、実際にコードを読んで確かめた（`float` と許容 0.01。§5 の結論）。試算では、整数の比べ方と旧の再現は一致した。試算に使ったのは、1 行ずつのブロックと、バッチ 0〜100 の代表的な形だけなので、サンプル全件のページ数の一致は、突き合わせ（u8）で最終確認する。割れたときは、`layout.fit` を `legacy-float32` に切り替える手段がある（§5）。[assumption]
- `rowScale` は、`number`（倍率の近似値）で返し、比べには使わない。帳票の数値は文字で返す決め（NFR1.13）の例外で、レイアウトの数値だから（NFR1.13 の (6)。entities.md の `rowScale` に注記済み）。u8 が `rowScale` を旧システムの値と比べるときは、許容つきで比べる（丸めの桁は、u8 の設計で決める）。[assumption]
- 0 件の帳票の `companyName`（空の文字）・`differenceDigits`（0）は、読み出しを増やさないための決め（問い合わせ 1 回。NFR9.22）。画面は、0 件でプレビューを開かないので、この 2 つを使わない。BR61.2 と entities.md に追記した（0 件のときの companyName は空の文字・differenceDigits は 0）。0 件でも会社名・基準を読む案（問い合わせ 3 回）は、読み出しを減らす意味が薄れるので採らなかった。[assumption]
- 壊れた伝票を、全伝票を回して集める（§2）。上限いっぱい（500 伝票）で、全件が壊れていても、組み立ては 8 秒の範囲に収まる（組み立てが途中で止まらないだけで、仕事量は増えない）。壊れた伝票が多いとき、先頭の 5 件と件数だけを返す。[assumption]
- `ReportCalcProblem` が持つ problems の `field` の名前は、u2 の field（`bins[0].settingTotal` など、位置を含む）をそのまま使う。値は含まない（u2 の約束）。[assumption]
