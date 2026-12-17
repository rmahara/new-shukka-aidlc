# 観測のしやすさの設計 — u5-shipping-record

元になった資料: `nfr-requirements/observability-requirements.md`（NFR8.49・NFR5.5・NFR8.50）、`security-design.md` §4、u1・u3・u4 の `observability-design.md`。

## 1. 書き込みの記録（NFR8.49）

`withOperationLog`（u4 の仕組みと同じ作り。`src/server/slip/operationLog.ts`）が、書き込みの操作の 1 回ごとに、1 行を出す。u4 のものは、操作の名前の型（`PlanOperation`）と event（`plan.write`）が u4 専用なので、u5 は同じ作りの部品を u5 に置く（`safeError` は u3 の公開の入口から使う）。項目の名前は u3・u4 と同じ: `event`（`slip.write`）・`operation`（`slip.create`・`slip.update`・`slip.delete`）・`key`（`2026-12-01 001-01 2` の形。出荷日・出荷No-枝番・伝票No。`001-01` は u4 の `formatNumbers`〔入口へ再公開〕で作る）・`result`（`ok`・`invalid_input`・`conflict`・`in_use`・`not_found`・`unexpected`）・`durationMs`。登録は、成功したとき、振った伝票No を含むキー。失敗したときは、宛先の予定のキー（出荷日・出荷No-枝番。伝票No がない。形が正しくないときは、出荷日の文字だけを 32 文字に切る。`MAX_KEY_LOG_LENGTH`）。読み出しは、記録しない。成功と業務上の拒否は info、想定外の失敗は error（`err` は `safeError`）。想定外の例外は、記録してから投げ直す。

## 2. 値を出さない（NFR5.5・NFR8.47）

- 記録に出す項目は上の 5 つだけ。入力の値は出さない。記録の関数は、本文を受け取らない作り（値が記録の呼び出しに届かない）。
- `REDACT_PATHS` に、`vehicleNumber`・`quantity`・`departureTime` を足す（`name` と `*.name` の位置。`src/server/logger.ts`）。
- 想定外の失敗は `StoreError`（固定の文・`code`・`sqliteCode` だけ）に包んで error の記録に出す（u3・u4 と同じ）。テスト: 書き込みを呼んだあと（想定外の失敗を差し込んだものを含む）の記録の文字列に、入力した車番・製造量・発時刻の値がないこと。`REDACT_PATHS` に 3 つの名前（直下と `*.` つき）があること。サンプルの値は架空のもの（実在の車両の番号を入れない）。

## 3. 起動の記録（NFR8.50）

`verifyGuardRegistrations`（u3）の `guard-check`、`verifyPlanPortRegistrations`（u4）の `plan-port-check` に加え、`verifySlipPortRegistrations`（u5）が、`event: 'slip-port-check'`・`registrants`（登録者の一覧）・`missing`（足りない登録の名前）を、info で 1 行出す。足りないときは、error で足りない名前を出して起動を止める（`SlipPortCheckError`）。u4 の `plan-port-check` の `registrants` に、`u5` が含まれる（u5 の見張りの登録の確認）。テスト: 起動のあとの記録に、`slip-port-check` の行があること（`registrants`・`missing`）と、`plan-port-check` の `registrants` に `u5` があること。

## 4. 対象外

メトリクス・追跡・アラート・ダッシュボード（u1 の決定）。読み出しの操作ごとの記録。

## Sources

- `observability-requirements.md`。u3・u4 の `observability-design.md`。`src/server/plan/operationLog.ts`・`src/server/logger.ts`。

## Assumptions & Open Questions

- 記録の項目の名前は u3・u4 と同じ。変えるときは、一緒に直す。[assumption]
