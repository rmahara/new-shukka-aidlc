# 安全の設計 — u4-shipping-plan

元になった資料: `nfr-requirements/security-requirements.md`（NFR8.35〜NFR8.40）、`functional-design/rules.md`（BR30.1〜BR30.3・BR33.1・BR34.2・BR34.3）、`tech-stack-decisions.md`（T27〜T33）、u1・u3 の `security-design.md`。

方針は u3 と同じ。権限の確認は、操作の定義（`RouteDef` の `auth`）だけが行い、サービスは確認しない。u4 は、u3 と違い、すべての操作が `auth: 'required'`（管理者でなくてよい）。

## 1. 操作ごとの権限（NFR8.35）

| 操作 | 定義 | 権限 |
|---|---|---|
| GET `/api/plans`・GET `/api/plans/dates` | `auth: 'required'` | ログイン |
| POST `/api/plans` | `auth: 'required'` | ログイン（管理者でなくてよい） |
| PUT・DELETE `/api/plans/{shipDate}/{shipNo}/{branchNo}` | `auth: 'required'` | ログイン（同上） |

`auth: 'required-admin'` を、u4 の操作の定義に使わない（使うと、一般の利用者が登録できなくなる）。確かめ方: 一般の利用者の Session で 5 つの操作がすべて成功するテストと、ログインなしで 401 になるテスト。操作の一覧（`planOperations`）と実装の突き合わせのテストで、`required-admin` が 1 つもないことを確かめる。

## 2. 入力の検査（NFR8.36）

- 本文は Zod のスキーマ。登録: `shipDate`（`yyyy-MM-dd` の形）・`contractCode`・`mixNumber`・`plannedQuantity`（文字）・`startTime`（`HH:mm`）・`remarks`（任意）。修正: `plannedQuantity`・`startTime`・`remarks` だけ（知らない項目は捨てる。出荷日・契約・配合を送っても無視）。
- 業務の検査（実在の日付・年 2000〜2099・数量の桁と 0 より大きい・時刻の範囲・文字数・契約・配合の存在）は、`validatePlanInput` に集め、欄ごとの誤りをすべて集める（u3 の `validateMasterInput` と同じ作り）。形の検査（Zod）が先、業務の検査が後。
- 宛先（`shipDate`・`shipNo`・`branchNo`）は、形式の検査（`yyyy-MM-dd`、整数 1〜999・1〜99）を、桁ごとの整数化（`Number` を使わない）で行う。形が違えば invalid_input（400）、形が正しくて予定がなければ not_found（404）。
- 本文の大きさは `bodyLimit` で 64KB（u1 の `RouteDef.bodyLimit`。定数は `src/server/plan/limits.ts` に置く）。超えたときは、u1 の共通のエラー処理で invalid_input（400）。

## 3. SQL・10 進・XSS（NFR8.37・NFR8.38）

- SQL は、固定の文とプレースホルダーだけ（`planStore.ts`）。文字列で組み立てない。
- ESLint の区画に `src/server/plan/**` と `src/web/plan/**` を足す。禁止: `Number(...)`・`parseFloat`・単項 `+`（`src/server/plan/**`）、`dangerouslySetInnerHTML`（`src/web/plan/**`）。u3 の区画の規則を、すべて含める。禁止の規則のテスト（`tests/u4/server/lintRules.test.ts`）を、u3 と同じ形で置く。
- 本文が JSON でないときは、u1 の共通のエラー処理（400）。応答は、u1 の `safeError`・共通の形で、内部の情報を出さない。

## 4. 記録に値を出さない（NFR8.39）

- `operationLog` は、操作の名前・予定のキー・結果の種類・時間だけを出す（観測の設計 §1）。
- u1 の `REDACT_PATHS` に、`remarks`・`plannedQuantity`・`contractCode`・`mixNumber`・`instructionValue` を足す（本文・エラーの入れ子の位置も含める）。
- 想定外の失敗の error の記録は、u3 と同じ `StoreError` で包み、入力の値を含めない。

## 5. 口を公開しない（NFR8.40）

予定の使用状況の口（`PlanUsagePort`）と見張りは、`src/server/plan/index.ts` から関数として公開するだけで、`RouteDef` を作らない。OpenAPI の操作の一覧と照らすテスト（`planOperations` のパスに口の名前がない）で確かめる。見張りの前後でデータが変わらないテスト（行の数と中身の比較）。

## Sources

- `security-requirements.md`。u1・u3 の `security-design.md`。

## Assumptions & Open Questions

- `validatePlanInput` の置き場所（`src/server/plan/`）と名前は、コード生成の計画で確かめる。[assumption]
