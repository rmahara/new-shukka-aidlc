# 観測のしやすさの設計 — u4-shipping-plan

元になった資料: `nfr-requirements/observability-requirements.md`（NFR8.41・NFR5.4・NFR8.42）、`security-design.md` §4、u1・u3 の `observability-design.md`。

## 1. 書き込みの記録（NFR8.41）

`withOperationLog`（u3 の仕組みと同じ作り。`src/server/plan/operationLog.ts`）が、書き込みの操作の 1 回ごとに、1 行を出す。項目の名前は u3 と同じ: `operation`（`plan.create`・`plan.update`・`plan.delete`）・`key`（`2026-12-01 001-01` の形。登録は、成功したとき、振った番号）・`result`（`ok`・`invalid_input`・`duplicate`・`in_use`・`conflict`・`not_found`・`unexpected`）・`durationMs`。登録が失敗したときの `key` は、出荷日だけ（番号が振られていないため）。読み出しは、記録しない。

## 2. 値を出さない（NFR5.4・NFR8.39）

- 記録に出す項目は上の 4 つだけ。入力の値は出さない。
- `REDACT_PATHS` に、`remarks`・`plannedQuantity`・`contractCode`・`mixNumber`・`instructionValue` を足す（`*.name` と `req.body.name` の位置）。
- 想定外の失敗は `StoreError`（固定の文・`code` だけ）に包んで error の記録に出す（u3 と同じ）。テスト: 書き込みを呼んだあと（想定外の失敗を差し込んだものを含む）の記録の文字列に、入力した備考・数量・契約コードの値がないこと。サンプルの値は架空のもの（実在の取引先名・単価を入れない）。

## 3. 起動の記録（NFR8.42）

`verifyGuardRegistrations`（u3）の記録 `guard-check` に加え、`verifyPlanPortRegistrations`（u4）が、`event: 'plan-port-check'`・登録者の一覧・足りない登録の名前を、info で 1 行出す。足りないときは、error で足りない名前を出して起動を止める。テスト: 起動のあとの記録に、その行があること。

## 4. 対象外

メトリクス・追跡・アラート・ダッシュボード（u1 の決定）。

## Sources

- `observability-requirements.md`。u3 の `observability-design.md`。

## Assumptions & Open Questions

- 記録の項目の名前は u3 と同じ。変えるときは、u3 と一緒に直す。[assumption]
