# 安全の設計 — u6-dynamic-load

元になった資料: `nfr-requirements/security-requirements.md`（NFR8.51〜NFR8.56）、`functional-design/rules.md`（BR50.1〜BR50.3・BR51.4・BR52.1〜BR52.5・BR53.2・BR53.3・BR55.1）、`tech-stack-decisions.md`（T41〜T46）、u1・u3・u4・u5 の `security-design.md`。

方針は u3・u4・u5 と同じ。権限の確認は、操作の定義（`RouteDef` の `auth`）だけが行い、サービスは確認しない。u6 は、u5 と同じく、すべての操作が `auth: 'required'`（管理者でなくてよい）。

## 1. 操作ごとの権限（NFR8.51）

| 操作 | 定義 | 権限 |
|---|---|---|
| GET `/api/batches` | `auth: 'required'` | ログイン |
| GET `/api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}` | `auth: 'required'` | ログイン |
| POST `/api/batches` | `auth: 'required'` | ログイン（管理者でなくてよい） |
| PUT・DELETE `/api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}` | `auth: 'required'` | ログイン（同上） |

`auth: 'required-admin'` を、u6 の操作の定義に使わない（使うと、一般の利用者が登録できなくなる）。確かめ方: 一般の利用者の Session で 5 つの操作がすべて成功するテストと、ログインなしで 401 になりデータが変わらないテスト。操作の一覧（`BATCH_OPERATIONS`。u5 の `SLIP_OPERATIONS` と同じ作り）と実装の突き合わせのテストで、`required-admin` が 1 つもないことを確かめる。

## 2. 入力の検査（NFR8.52）

形の検査（Zod。`schemas.ts`）が先、業務の検査（`validateBatchInput.ts`・`validateBatchLines.ts`）が後。

- **本文のスキーマ**: 登録は `shipDate`（`yyyy-MM-dd`）・`shipNo`・`branchNo`・`slipNo`（伝票のキー）・`batchNo`・`dailyBatchCount`・`weighTime`（`HH:mm`）・`batchVolume`（文字）・`lines`（配列。要素は `binNumber`・`settingValue`・`measuredValue`・`surfaceWaterRate`。値の欄はすべて文字。`surfaceWaterRate` は省略可）。修正は `dailyBatchCount`・`weighTime`・`batchVolume`・`lines` だけ。知らない項目は捨てる（Zod の既定。修正の本文に伝票・バッチ数を入れても無視される。BR52.5）。Zod には、`lines` の要素数の上限と数値の欄の長さの上限を書かない（書くと、上限超えが Zod の一般の誤りになり、BR の文・欄の名前で返せない）。この 2 つは業務の検査で、先に行う（次の 2 項）。
- **大きさの上限**: 本文は `bodyLimit` で 64KB（`BATCH_BODY_LIMIT_BYTES`。`src/server/batch/limits.ts`。u5 の定数は流用しない）。超えたときは、u1 の共通のエラー処理で invalid_input（400）。`MAX_BATCH_LINES = 13`（計量ビンの番号の最大）と `MAX_NUMBER_TEXT_LENGTH = 32` も、`limits.ts` に置く。
- **行数の上限が先**: `validateBatchLines` の最初に、`lines.length > MAX_BATCH_LINES` なら、`lines` の誤り 1 件（欄は `lines`。「明細は 13 行までです。」の趣旨）で終わる。行ごとの検査に入らない。64KB の本文の中に入る行数（数百〜千行ほど）が、誤りの集めの大きさの上限になる。
- **数値の欄の長さの上限が先**: 設定値・計量値・表面水率・練量は、1 つにつき 32 文字まで（符号・小数点・全角を含む、文字そのものの数）。この検査は、桁の検査（`checkDecimal`）より先に働く（u3 の `maxLengthMessage` の形の文）。超えた欄は、その欄の誤り 1 件にして、桁の検査をしない。
- **桁の検査の順序**（NFR1.11）: (1) 長さ（32 文字）→ (2) 先頭の不要な 0 を直す → (3) 直したあとの文字で、整数部・小数部の桁数を数える。(2)(3) は u3 の `checkDecimal`（`master/index.ts` から読む。内部で u1 の `normalizeDecimalText`・`decimalShape` を使う）に任せる。規則: 設定値・計量値は整数 5 桁・小数部はそのビンの小数桁（0〜4）で 0 以上（`0` を受け付ける）、表面水率は整数 2 桁・小数 1 桁（骨材だけ）で 0 以上、練量は整数 2 桁・小数 2 桁で 0 より大きい（`isPositiveDecimal`。u1 の `db/decimalCodec.ts`）。
- **保存済みの値と同じ値**（BR52.3）: 修正のとき、桁の検査が小数桁の超過で失敗した欄だけ、宛先の保存済みの明細（取引の中で読む。reliability-design §1）の同じビンの値と、`decimalEquals`（u1 の `db/decimalCodec.ts`。10 進の数として比べる。`273.1` と `273.10` は同じ）で比べ、同じ値なら受け付ける。保存する文字は、比べた結果にかかわらず、送られたまま（先頭の 0 だけ直したもの）。保存済みの文字に置き換えない。
- **業務の検査が集めるもの**: バッチ単位（当日累計バッチ数 1〜999・バッチ数 1〜99〔登録のみ〕・計量時刻・練量）と、明細の行ごと（ビンが使用中か登録済みか〔BR52.1〕・同じビンが 2 回ない・設定値と計量値の対〔BR52.2〕・桁〔BR52.3〕・骨材でないビンに表面水率がない〔BR52.4〕・1 行以上ある〔BR52.2〕）の誤りを、すべて集めて invalid_input（400）で返す（欄は `lines[i].settingValue` の形。u4・u5 と同じ集め方）。ビンの区分・小数桁（u3 の C3）と宛先の既存の明細は、データベースを読むので、取引の中で読み、検査を完了する（reliability-design §1）。データベースを読まない検査（型・必須・桁・形式・行数・行の対）は、取引の前に行い、失敗したときは取引を開かない。
- **宛先**: 5 つの値（`shipDate`・`shipNo`・`branchNo`・`slipNo`・`batchNo`）の形式（`yyyy-MM-dd` で実在する日付の年 2000〜2099、整数 1〜999・1〜99・1〜999・1〜99）を、桁ごとの整数化（`Number` を使わない。u4 の `digitsToInt`・`isValidShipDate`。入口に出ている）で調べる（`batchTarget.ts`）。形が違えば invalid_input（400）、形が正しくてバッチがなければ not_found（404）。登録の伝票のキーの形の誤りは invalid_input、形が正しくて伝票がなければ conflict（BR50.3）。
- **誤りの文に値を入れない**: 欄の名前・材料名・決まりの文だけ。入力された計量値・設定値の文字を含めない（`validateBatchLines` の文を作る関数は、値を受け取らない作り。観測の設計 §2）。

## 3. SQL・10 進・XSS（NFR8.53）

- SQL は、固定の文とプレースホルダーだけ（`batchStore.ts`・`lineStore.ts`・`keyTupleQuery.ts`）。文字列で組み立てない（行値の `IN` の「?」の並びだけは組み立てるが、値は含まない）。
- ESLint の区画に `src/server/batch/**` と `src/web/batch/**` を足す。`eslint.config.js` の変更は 4 種類（u5 と同じ形）: ①10 進の禁止の区画（`files` の一覧）に `src/server/batch/**/*.ts` を足す（`Number`・`parseFloat`・単項 `+`・`.toNumber()` の禁止。u3・u4・u5 の規則をすべて含める）。②画面の区画に `src/web/batch/**/*.{ts,tsx}` を足す（`dangerouslySetInnerHTML` の禁止）。③テストの区画（`languageOptions.globals`）: `tests/u6/server/**`・`tests/u6/support/**`・`tests/u6/timing/**` は node（u5 の区画の一覧に足す）。④`tests/u6/web/**/*.{ts,tsx}` は browser（`globals.browser`）。禁止の規則のテスト（`tests/u6/server/lintRules.test.ts`）を、u5 と同じ形で置く。
- 「保存済みの値と同じ値か」の比べ方は `decimalEquals`（10 進の数として比べる）。number に直さない。画面の桁そろえ（`padDecimal`）も、文字の操作だけ（`Number`・`toFixed` を使わない。禁止の規則が画面の区画にも掛かる）。
- 保存先の CHECK は、`CAST` を使わず、文字のまま比べる（書式の `GLOB` と、`0.00`・`00.00` でないこと）。設定値・計量値・表面水率の書式の CHECK が `GLOB`・`length`・`instr` で書ける範囲は、コード生成で確かめ、書けない部分は、アプリの検査だけに任せる（reliability-design §3）。
- `' OR '1'='1` のような値は、形の検査で誤りになるだけで、SQL に届かない（値はプレースホルダーでしか渡さない）。確かめ方: 明細の欄に入れて、検査の誤りになり、ほかの行・表に影響しないこと。

## 4. 応答・本文の種類（NFR8.54）

- 本文が JSON でないときは、u1 の共通のエラー処理（400）。応答は、u1 の `safeError`・共通の形で、内部の情報（スタックトレース・SQL・ファイルの場所・制約の名前）を出さない。
- 取引の外で一意の制約に当たったときの duplicate は、決まった文だけを返し、保存先の例外の文を引き継がない（u3 の `writeTransaction` の作り。`StoreError` は固定の文と `code`・`sqliteCode` だけを持つ）。field は付けない（どの欄が重なったかは分からない）。画面は、これを欄の誤りにせず、全体の誤りとして出す（NFR2.12。scalability-design §3）。

## 5. 記録に値を出さない（NFR8.55）

- `operationLog` は、操作の名前・キー・結果の種類・時間だけを出す（観測の設計 §1）。失敗のときは、入力したバッチ数・当日累計バッチ数をキーに出さない（観測の設計 §1）。
- u1 の `REDACT_PATHS`（`src/server/logger.ts`）の、名前の一覧（`flatMap((name) => [name, `*.${name}`])` の対象）に、`settingValue`・`measuredValue`・`surfaceWaterRate`・`batchVolume`・`weighTime`・`lines` の 6 つを足す（直下と `*.` つき）。`lines` は配列なので、配列ごと伏せる（配列の中の値を名前で個別に伏せる書き方に頼らない）。`req.body`・`body` は、すでにある。
- 想定外の失敗の error の記録は、u3 と同じ `StoreError`（固定の文・`code`・`sqliteCode` だけ）で包み、入力の値を含めない。

## 6. 口を公開しない（NFR8.56）

u6 の見張り（u3 の口・u5 の口に登録する）と C6 の参照は、`src/server/batch/index.ts` から関数・部品として公開するだけで、`RouteDef` を作らない。OpenAPI の操作の一覧と照らすテスト（`BATCH_OPERATIONS` のパスに、見張り・C6 の名前がない）で確かめる。見張りと C6 は、読むだけで、前後でデータが変わらないテスト（行の数と中身の比較）。C6 は権限を確認しない（呼ぶ側 u7 の操作が確認する）。見張りと C6 は、読めないキー（形が正しくない・範囲外）で、0 件・空の結果を返し、例外を投げない（問い合わせをしない）。

## Sources

- `security-requirements.md`。u1・u3・u4・u5 の `security-design.md`。`src/server/logger.ts`（`REDACT_PATHS`）・`eslint.config.js`・`src/server/master/fieldChecks.ts`・`src/server/db/decimalCodec.ts`。

## Assumptions & Open Questions

- `validateBatchInput`・`validateBatchLines`・`batchTarget` の置き場所（`src/server/batch/`）と名前は、コード生成の計画で確かめる。[assumption]
- 「桁の検査が小数桁の超過で失敗した欄だけ、保存済みの値と比べる」は、`checkDecimal` の呼び出しを 2 回に分ける作り（1 回目の誤りを捨て、同じ値なら 2 回目で小数桁を保存済みの実際の桁にして通す）を想定している。コード生成で、誤りを二重に出さない形に確かめる。[assumption]
- 行数の上限を超えたときの `lines` の誤りの欄の名前と文は、コード生成で決める（欄は `lines`。文に入力の値を含めない）。[assumption]
