## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings
なし

### New findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| N1 | Major | construction/u4-shipping-plan/code-generation/source-manifest.json > writes、および code-summary.md「u1・u3 への追加の一覧」 | u4 の作業中に変更された `src/server/master/index.ts`（u4 向けの共通部品の入口 `writeTransaction`・`runStatement`・`checkDecimal`・`invalidInput` などの再公開を追加）が、manifest にも「u1・u3 への追加の一覧」にも載っていない。`src/server/master/guardCheck.ts` も、更新時刻が u4 の作業の時間帯（12-11 09:36）にあり、同じく manifest にない（内容が変わったかは、このリポジトリがすべて未追跡で git の差分が取れないため確認できなかった）。u4 のサーバー側コードは、この入口にすべて依存しているので、凍結・追跡の対象から抜けると、u3 側の変更が見えないまま u4 が壊れる。 | `src/server/master/index.ts` を manifest の `writes` と「u1・u3 への追加の一覧」に足す。`guardCheck.ts` は、変更したのか、触っただけなのかを確かめ、変更していれば足し、していなければその旨を記す。 |
| N2 | Minor | src/server/main.ts > startServer（`options.builtInUnits === undefined` の分岐）、tests/u4/server/guard.test.ts「u3 の見張り（u4）が欠けると、u3 の確認で止まる」 | 設計からの逸脱（`BUILT_IN_UNITS` に u4 を足さず `PLAN_UNIT` で代わりにする）は、`builtInUnits` 未指定の既定の経路では、効果が保たれている。`[...BUILT_IN_UNITS, PLAN_UNIT]` を確認に渡し、`registerPlanGuards` の呼び出しを外せば `u4:Contract` などが足りず `GuardCheckError` で止まる。u5 については `verifyPlanPortRegistrations` が `builtInUnits` に `u5` があるときだけ登録を要求し、指定時・未指定時のどちらでも `PlanPortCheckError` が出る（テストあり）。ただし、`builtInUnits` を指定すると u4 の見張りは自動では登録されず、`registerGuards` は plan の生成より前に呼ばれるため、u4 の見張りを登録して通る経路をテストから作れない。「u4 の見張りが欠けると止まる」テストは、登録するものが無いことで落ちているだけで、「登録が欠けた」ことの検査にはなっていない。既定の経路で u4 の見張りを外したときに止まることを確かめるテストもない。`PLAN_UNIT` が `BUILT_IN_UNITS` と別の場所にあるため、将来 u6 が `BUILT_IN_UNITS` に足すときに、u4 の分を足し忘れる恐れもある。 | `builtInUnits` 指定時にも、`registerGuards` の後に u4 の見張りを登録できる口（例: `registerGuards` に plan も渡す）を作るか、`registerPlanGuards` を外した構成で既定の起動が止まることを確かめるテストを足す。また `PLAN_UNIT` を足す場所の注意を `BUILT_IN_UNITS` のコメントに書く。 |
| N3 | Minor | tests/u4/server/planService.test.ts > 「BR36.2 指示値は入力できない」 | `PlanService` のプロトタイプのメソッド名が `create`・`update`・`delete` だけであることを調べているだけ。クラスに別名の指示値の操作が増えても検出できるが、HTTP の操作の一覧（`PLAN_OPERATIONS`・OpenAPI）に指示値の入力口がないことは確かめていない。BR36.2 を直接守るのは経路の側。 | `PLAN_OPERATIONS` の 5 操作と実際に登録された経路が一致し、指示値を書く経路がないことを確かめる 1 件を足す（`api.test.ts` に突き合わせのテストがあれば、その旨を traceability の target に足す）。 |
| N4 | Minor | construction/u4-shipping-plan/code-generation/traceability.json > coverage（NFR8.31 → `eslint.config.js`、NFR7.26 → `README.md`、NFR6.5 → `vitest.config.ts`） | 3 件の target が、検証するテストではなく設定ファイル・文書そのもの。NFR8.31 は `tests/u4/server/lintRules.test.ts` が実際に検証しており、そちらを target にするほうが追跡として正しい。 | NFR8.31 の target を `tests/u4/server/lintRules.test.ts` にする。NFR7.26・NFR6.5 は、設定の存在で満たすと明記するか、確認するテストを足す。 |
| N5 | Minor | src/server/plan/routes.ts > POST の `logged(..., logKey(body.shipDate), ...)` | 登録が失敗したときの記録の `key` に、利用者が入力した出荷日の文字を先頭 32 文字だけ、そのまま出す（設計の「登録が失敗したときの key は出荷日だけ」に沿っている）。不正な値（任意の文字列）がそのまま記録に入る。JSON として記録されるので、記録の注入にはならないが、「入力の値を記録に出さない」という趣旨とはずれる。 | 失敗時は、`isValidShipDate` を通った値だけを `key` に出し、通らなければ固定の文字（例 `invalid`）にする。 |
| N6 | Minor | src/web/plan/usePlanEditor.ts > runSave（修正の成功の知らせ） | 修正の成功の知らせが「登録しました。」。AC3.1.1 の「登録しました（出荷日 X　出荷No …）」は登録のときの文なので、仕様の範囲内だが、修正と登録を区別する文のほうが、利用者に伝わる。旧システムの文に合わせた結果であれば、そのまま。 | 旧システムの文が「登録しました。」であることを確かめ、そうでなければ文を分ける。 |

### 確認した点（問題なし）

- 実行: `npx vitest run tests/u4` は 12 ファイル 251 件が成功。`npx eslint src/server/plan src/web/plan tests/u4` と `npx tsc -p tsconfig.server.json --noEmit` は出力なし（通過）。`npm run check` 全体と全体のカバレッジは、今回は再実行していない（code-summary の値を引いたのみ）。
- BR31.3: 確認 → 採番 → 保存が `db.transaction(...).immediate()`（BEGIN IMMEDIATE）の 1 つの取引の中。`concurrency.test.ts` が、第 2 の接続で、取引中は `SQLITE_BUSY` になることを確かめている（取引の効果を直接証明するテスト。同じプロセスの並列のテストは、その旨を明記して正直に区別している）。
- BR30.1・NFR8.35: 5 操作とも `auth: 'required'`。書き込みの本文の上限は 64KB（`bodyLimit` を定義が通す）。
- SQL: 固定の文と `?` のみ。行値 `IN (VALUES (?,?,?)…)` も `?` の並びだけで、値は連結しない。ログは操作・キー・結果・時間の 4 つだけを出し、`logging.test.ts` が本文の値を含まないことを確かめている（ただし N5 の例外あり）。
- 10 進: 数量は `checkDecimal` → `isPositiveDecimal` → `toFixedDecimalText`（decimal.js）で、文字のまま 2 桁にそろえる。`Number`・`parseFloat` は使わず、出荷日・出荷No の整数化も桁を足す方式。表の CHECK は、`CAST(... AS REAL) > 0` を DB 側の検査としてのみ使い、値は文字のまま保存する。
- 画面: 一覧の 3 つの状態、読み取りだけの欄（選択中は出荷日・契約・配合が `locked`）、確認ダイアログの既定（登録は「はい」、削除は「いいえ」）、矢印・Home・End・Enter のキー操作を実装で確認した。
- 実データの混入と `legacy`・`new-shukka` への参照: `src/server/plan`・`src/web/plan`・`tests/u4` に該当なし。値は架空（`C0001`・`テスト施工` など）。

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| npx vitest run tests/u4 | 12 ファイル 251 件 成功 | 実装とテストが一致している。ただし N3 のようにテストが弱い箇所がある |
| npx eslint src/server/plan src/web/plan tests/u4 | 出力なし（通過） | number への変換の禁止などの規則に違反なし |
| npx tsc -p tsconfig.server.json --noEmit | 出力なし（通過） | サーバー側の型に誤りなし |

### Summary

実装は、取引の中の確認・採番・保存、一般の利用者による書き込み、10 進の文字のままの扱い、見張りの別の型と口、起動の確認（既定の経路・`builtInUnits` 指定時の両方で u5 の登録漏れが止まる）を、設計どおりに満たしており、Blocking はない。直すべきは、manifest から `src/server/master/index.ts`（と、変更があれば `guardCheck.ts`）が漏れている点（N1）で、他は小さな改善。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
