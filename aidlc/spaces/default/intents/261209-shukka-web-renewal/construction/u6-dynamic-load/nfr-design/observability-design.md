# 観測のしやすさの設計 — u6-dynamic-load

元になった資料: `nfr-requirements/observability-requirements.md`（NFR8.57・NFR5.6・NFR8.58）、`security-requirements.md`（NFR8.55）、`security-design.md` §5、u1・u3・u4・u5 の `observability-design.md`、u5 の実装（`src/server/slip/operationLog.ts`・`routes.ts`）。

## 1. 書き込みの記録（NFR8.57）

`withOperationLog`（u5 の仕組みと同じ作り。`src/server/batch/operationLog.ts`）が、書き込みの操作の 1 回ごとに、1 行を出す。u5 のものは、操作の名前の型（`SlipOperation`）と event（`slip.write`）が u5 専用なので、u6 は同じ作りの部品を u6 に置く（`safeError` は u3 の公開の入口から使う）。項目の名前は u3・u4・u5 と同じ: `event`（`batch.write`）・`operation`（`batch.create`・`batch.update`・`batch.delete`）・`key`・`result`（`ok`・`invalid_input`・`duplicate`・`conflict`・`not_found`・`unexpected`）・`durationMs`。成功と業務上の拒否は info、想定外の失敗は error（`err` は `safeError`）。想定外の例外は、記録してから投げ直す。読み出しは、記録しない（C6 と見張りの呼び出しも記録しない。呼ぶ側の操作の記録に任せる）。1 回の呼び出しで、行は 1 つだけ。

**キーの決め方**（結果から決める。`keyOf(result)`）:

| 操作 | 成功（`ok`） | 失敗（重複・検査の誤り・伝票がない・対象がない・想定外） |
|---|---|---|
| 登録 | 伝票のキーに、保存されたバッチ数を足したもの（結果の値から取る。確定した事実） | 伝票のキー（出荷日・出荷No-枝番・伝票No）だけ。入力したバッチ数・当日累計バッチ数は出さない。伝票のキーが読めないとき（形が正しくない）は、キーを出さない（`INVALID_LOG_KEY`） |
| 修正 | 宛先のバッチのキー（伝票のキー + バッチ数） | 宛先のバッチのキーだけ。入力した当日累計バッチ数は出さない。宛先の形が正しくないときは、キーを出さない |
| 削除 | 宛先のバッチのキー | 宛先のバッチのキーだけ。宛先の形が正しくないときは、キーを出さない |

キーの表記は、u5 の `slipKeyText`（`2026-12-01 001-01 2`。出荷日・出荷No-枝番・伝票No。`001-01` は u4 の `formatNumbers`〔入口に再公開済み〕で作る）に、バッチ数を空白で足した形（例 `2026-12-01 001-01 2 3`）。この表記は、`batchKeyText`（`src/server/batch/batchKey.ts`）が作る。想定外の例外のとき（`keyOf` が使えない）は、呼ぶ前に決めた宛先のキー（登録は伝票のキー）を出す。

当日累計バッチ数は、キーではなく、成功のときも記録に出さない。バッチ数は、成功のときだけ、確定した番号として出す（登録が振られた番号を持たないので、成功の結果の値から取る）。

## 2. 値を出さない（NFR5.6・NFR8.55）

- 記録に出す項目は上の 5 つだけ。入力の値は出さない。記録の関数は、本文を受け取らない作り（値が記録の呼び出しに届かない）。
- `REDACT_PATHS` に、`settingValue`・`measuredValue`・`surfaceWaterRate`・`batchVolume`・`weighTime`・`lines` の 6 つを足す（`name` と `*.name` の位置。`src/server/logger.ts`）。`lines`（明細の配列）は、配列ごと伏せる。`req.body`・`body` は、すでにある。
- 想定外の失敗は `StoreError`（固定の文・`code`・`sqliteCode` だけ）に包んで error の記録に出す（u3・u4・u5 と同じ）。
- テスト: 書き込みを呼んだあと（検査の誤り・重複・想定外の失敗を差し込んだものを含む）の記録の文字列に、入力した計量値・設定値・表面水率・練量・計量時刻の 5 つの値がないこと。本文に明細を入れた書き込みで、`lines` の中の値が記録に出ないこと。`REDACT_PATHS` に 6 つの名前（直下と `*.` つき）があること。重複・検査の誤りのときの記録に、入力したバッチ数・当日累計バッチ数が含まれず、伝票のキーだけであること。登録が成功したときの記録のキーが、保存されたバッチのキー（バッチ数つき）と一致すること。結果の種類が実際の結果と合うこと（重複のとき `duplicate`、伝票がないとき `conflict`）。サンプルの値は架空のもの（実在の取引先・配合の実績を入れない）。

## 3. 起動の記録（NFR8.58）

u6 は、新しい確認の記録（event）を作らない（自分の口を持たない。reliability-design §4）。既存の 2 つの確認が、u6 の登録を確かめる。
- u3 の `verifyGuardRegistrations` の `guard-check`: `kinds`（種類ごとの登録者）の `Bin` に `u6` が含まれる。`missing` が空。
- u5 の `verifySlipPortRegistrations` の `slip-port-check`: `registrants` に `u6` が含まれる。`missing` が空。
- 足りないときは、それぞれの確認が、足りない名前（`u6:Bin`・`u6`）を error で出して起動を止める。

テスト: 起動のあと（一覧を渡さない既定）の記録に、`guard-check` の `kinds.Bin` に `u6` があり `missing` が空であること、`slip-port-check` の `registrants` に `u6` があり `missing` が空であること。登録を抜いた起動（`builtInUnits: ['u6']`）で、足りない名前が error で記録に出ること（reliability-design §4 の起動のテスト）。event の名前（`guard-check`・`slip-port-check`）は、u3・u5 の実装のものに合わせる（実装で名前が違っていたら、実装に合わせて、テストと要件の名前を直す）。

## 4. 対象外

メトリクス・追跡・アラート・ダッシュボード（u1 の決定）。操作の履歴をデータベースに残す監査の記録。読み出しの操作ごとの記録。C6 と見張りの呼び出しの記録。

## Sources

- `observability-requirements.md`。`security-requirements.md`（NFR8.55）。u3・u4・u5 の `observability-design.md`。`src/server/slip/operationLog.ts`・`src/server/slip/routes.ts`・`src/server/logger.ts`・`src/server/master/guardCheck.ts`・`src/server/slip/portCheck.ts`。

## Assumptions & Open Questions

- 記録の項目の名前は u3・u4・u5 と同じ。変えるときは、一緒に直す。[assumption]
- バッチのキーの表記（伝票のキーの文字に、バッチ数を空白で足す）は、NFR8.57 の「伝票のキーにバッチ数を足したもの」を、u5 の表記に合わせて置いた。コード生成で、記録を読む人にとって紛らわしくないかを確かめる。[assumption]
