# 安全の設計 — u5-shipping-record

元になった資料: `nfr-requirements/security-requirements.md`（NFR8.43〜NFR8.48）、`functional-design/rules.md`（BR40.1〜BR40.3・BR42.1・BR43.2・BR43.3・BR46.1）、`tech-stack-decisions.md`（T34〜T40）、u1・u3・u4 の `security-design.md`。

方針は u3・u4 と同じ。権限の確認は、操作の定義（`RouteDef` の `auth`）だけが行い、サービスは確認しない。u5 は、u4 と同じく、すべての操作が `auth: 'required'`（管理者でなくてよい）。

## 1. 操作ごとの権限（NFR8.43）

| 操作 | 定義 | 権限 |
|---|---|---|
| GET `/api/slips`・GET `/api/slips/dates` | `auth: 'required'` | ログイン |
| POST `/api/slips` | `auth: 'required'` | ログイン（管理者でなくてよい） |
| PUT・DELETE `/api/slips/{shipDate}/{shipNo}/{branchNo}/{slipNo}` | `auth: 'required'` | ログイン（同上） |

`auth: 'required-admin'` を、u5 の操作の定義に使わない（使うと、一般の利用者が登録できなくなる）。確かめ方: 一般の利用者の Session で 5 つの操作がすべて成功するテストと、ログインなしで 401 になるテスト。操作の一覧（`SLIP_OPERATIONS`。u4 の `PLAN_OPERATIONS` と同じ作り）と実装の突き合わせのテストで、`required-admin` が 1 つもないことを確かめる。

## 2. 入力の検査（NFR8.44）

- 本文は Zod のスキーマ。登録: `shipDate`（`yyyy-MM-dd`）・`shipNo`・`branchNo`（予定のキー）・`vehicleNumber`・`quantity`（文字）・`departureTime`（`HH:mm`）。修正: `vehicleNumber`・`quantity`・`departureTime` だけ（知らない項目は捨てる。予定・番号・契約・配合を送っても無視）。登録の本文に契約・配合が入っていても、受けない（予定の値を写す。BR40.3）。
- 業務の検査（予定のキーの形・車番の必須と 10 文字以内・製造量の桁と 0 より大きいと 99.99 まで・発時刻の範囲）は、`validateSlipInput` に集め、欄ごとの誤りをすべて集める（u4 の `validatePlanInput` と同じ作り）。形の検査（Zod）が先、業務の検査が後。製造量は、u3 の入口の `checkDecimal` と、u1 の `db/decimalCodec.ts` の `isPositiveDecimal`・`decimalCompare`（上限 99.99 は `decimalCompare(値, '99.99')` が 0 以下か。u3 の `isAtMost`・`isPositive` は入口に出ていないので使わない）・`toFixedDecimalText`（decimal.js）を使い、`Number` を使わない。100 以上は桁の誤り。
- 宛先（`shipDate`・`shipNo`・`branchNo`・`slipNo`）は、形式の検査（`yyyy-MM-dd`、整数 1〜999・1〜99・1〜999）を、桁ごとの整数化（`Number` を使わない。u4 の `digitsToInt`・`isValidShipDate`。u4 の入口へ再公開を足す。reliability-design §4）で行う。形が違えば invalid_input（400）、形が正しくて伝票がなければ not_found（404）。登録の予定のキーの形の誤りは invalid_input、形が正しくて予定がなければ conflict（BR40.3）。
- 本文の大きさは `bodyLimit` で 64KB（u1 の `RouteDef.bodyLimit`。定数 `SLIP_BODY_LIMIT_BYTES` は `src/server/slip/limits.ts` に置く。u4 の定数は流用しない）。超えたときは、u1 の共通のエラー処理で invalid_input（400）。

## 3. SQL・10 進・XSS（NFR8.45・NFR8.46）

- SQL は、固定の文とプレースホルダーだけ（`slipStore.ts`）。文字列で組み立てない（行値の `IN` の「?」の並びだけは組み立てるが、値は含まない）。
- ESLint の区画に `src/server/slip/**` と `src/web/slip/**` を足す。`eslint.config.js` の変更は 4 種類: ①10 進の禁止の区画（`files` の一覧）に `src/server/slip/**/*.ts` を足す（`Number`・`parseFloat`・単項 `+`・`.toNumber()` の禁止。u3・u4 の規則をすべて含める）。②画面の区画に `src/web/slip/**/*.{ts,tsx}` を足す（`dangerouslySetInnerHTML` の禁止）。③テストの区画（`languageOptions.globals`）: `tests/u5/server/**`・`tests/u5/support/**`・`tests/u5/timing/**` は node（u4 の区画の一覧に足す）。④`tests/u5/web/**/*.{ts,tsx}` は browser（`globals.browser`。`matchMedia`・`document` などのため。u3・u4 の web の区画の一覧に足す）。禁止の規則のテスト（`tests/u5/server/lintRules.test.ts`）を、u4 と同じ形で置く。
- 保存先の製造量の CHECK は、`CAST` を使わず、文字のまま比べる（書式の `GLOB` と、`0.00`・`00.00` でないこと）。
- 本文が JSON でないときは、u1 の共通のエラー処理（400）。応答は、u1 の `safeError`・共通の形で、内部の情報を出さない。

## 4. 記録に値を出さない（NFR8.47）

- `operationLog` は、操作の名前・伝票のキー・結果の種類・時間だけを出す（観測の設計 §1）。
- u1 の `REDACT_PATHS`（`src/server/logger.ts`）の、名前の一覧（`flatMap((name) => [name, `*.${name}`])` の対象）に、`vehicleNumber`・`quantity`・`departureTime` を足す。契約コード・配合番号は、u4 が足した名前が、そのまま効く。
- 想定外の失敗の error の記録は、u3 と同じ `StoreError`（固定の文・`code`・`sqliteCode` だけ）で包み、入力の値を含めない。

## 5. 口を公開しない（NFR8.48）

u5 の見張り（u4 の口に登録する）・u5 自身の口（`SlipUsagePort`）・C5 の参照は、`src/server/slip/index.ts` から関数として公開するだけで、`RouteDef` を作らない。OpenAPI の操作の一覧と照らすテスト（`SLIP_OPERATIONS` のパスに口・見張り・C5 の名前がない）で確かめる。見張りと参照の前後でデータが変わらないテスト（行の数と中身の比較）。見張りは、読めないキーで 0 件を返し、例外を投げない。

## Sources

- `security-requirements.md`。u1・u3・u4 の `security-design.md`。`src/server/logger.ts`（`REDACT_PATHS`）・`eslint.config.js`。

## Assumptions & Open Questions

- `validateSlipInput` の置き場所（`src/server/slip/`）と名前は、コード生成の計画で確かめる。[assumption]
