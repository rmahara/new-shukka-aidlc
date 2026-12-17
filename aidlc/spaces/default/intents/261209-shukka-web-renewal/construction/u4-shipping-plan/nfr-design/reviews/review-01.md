## Review

**Verdict:** NOT-READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings
なし

### New findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| N1 | Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u4-shipping-plan/nfr-design/scalability-design.md > §2 同時の登録（テスト③と主キー違反のやり直し） | テスト③（第 2 の接続で先に挿入しておき、登録の取引が一意の制約の違反を duplicate に直す／出荷No だけが衝突して再採番で成功する）は、書かれた手順では、制約の違反の経路を通らない。理由は 2 つ。(a) 登録の取引は BEGIN IMMEDIATE で書き込みの権利を持つので、WAL でも、取引の途中（確認のあと・挿入の前）に別の接続は書き込めない（テスト②が示すとおり SQLITE_BUSY になる）。つまり確認から挿入までの間に別の接続が先に使う、という競合は、取引が効いている限り起こらず、主キー違反のやり直しは、取引の外の書き込みでは実際に起きない経路である。(b) 取引の前に第 2 の接続で挿入しておく手順だと、取引の先頭の重複の確認（BR32.1）と採番の MAX が、その行を読んで、制約に当たる前に duplicate／別の番号を返す。制約ではなく確認を試すテストになる。出荷No だけが衝突する場合も、先にコミットされていれば MAX が読むので、衝突しない。結果、やり直しと「制約の違反を duplicate に直す」コードは、設計どおりのテストでは到達できず、80% の行カバレッジの下限にも響く。 | やり直しと制約の違反の経路を試す方法を、実際に到達できる形に直す。例えば、取引の中の差し込み（確認のあと・挿入の前）で、同じ接続（取引の中）から競合する行を挿入して、制約の違反を起こす。あるいは、制約の違反を起こす差し込みを、挿入の文の直前に置く。「別の接続が取引の途中に挿入する」という説明は消す。もしくは、やり直しを設計から外し、制約の違反は duplicate（または unexpected）で止めると決め、取引と事前の確認で NFR2.4 を満たすと書く。第 2 の接続のテスト③は、「取引の前に挿入した行が、確認で duplicate になる」ことの確認に書き換え、制約を試すとは書かない。 |
| N2 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u4-shipping-plan/nfr-design/scalability-design.md > §2 最後の項目（一意の制約に当たったときの見分け）と reliability-design.md > §1 書き込みの型 | 設計は「StoreError の原因の列名（`UNIQUE constraint failed: plans.ship_date, ...`）を見る」としているが、u3 の `src/server/master/storeError.ts` の `StoreError` は、`code`（duplicate／constraint／unknown）と `sqliteCode` だけを持ち、元の例外の message も cause も、意図して捨てている（NFR8.30・NFR8.33）。列名は取り出せない。さらに、u3 の `writeTransaction` は、主キー違反（SQLITE_CONSTRAINT_PRIMARYKEY）も一意の制約の違反（SQLITE_CONSTRAINT_UNIQUE）も、区別せず duplicate の Result にして返すので、u3 の補助をそのまま使うと、「主キー違反だけやり直す」ができない。両方の制約が同時に破られたとき、どちらが報告されるかも決まっていない。 | 見分けに使うのは `sqliteCode`（PRIMARYKEY か UNIQUE）だと決める。どちらの制約かが必要なら、u4 の取引の中で、挿入の前に確認の問い合わせで見分ける（制約は最後の砦にする）。u4 は u3 の `writeTransaction` を使わず、`runWriteTransaction` と `mapStoreError` を直接使う（または、やり直しを入れた u4 専用の補助を置く）と書く。StoreError に元の message を足さない。両方が破られたときの扱い（重複の確認が先に duplicate にするため、制約に届かない、と書けばよい）も 1 行で書く。 |
| N3 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u4-shipping-plan/nfr-design/reliability-design.md > §1・§4（createPlanModule）と scalability-design.md > §2（テスト用の差し込み） | 失敗の差し込み（削除の途中・登録の挿入）と、「確認のあと・挿入の前」の差し込みを、どこから入れるかが書かれていない。`createPlanModule(db, master, planPort)` には、そのための引数がない。planStore は内部の部品で、テストから差し替える口がない。実装する人が、口の形を推測することになる。 | 差し込みの口を 1 つ決めて書く（例: `createPlanModule` の省略できる引数で、ストアの包みか、取引の中の段階ごとの呼び出しを渡す）。本番の組み立て（main.ts）は、その引数を渡さないこと。 |
| N4 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u4-shipping-plan/nfr-design/scalability-design.md > §2 同時の登録（別の接続）と src/server/db/database.ts の openDatabase | `openDatabase` は better-sqlite3 の既定の待ち時間（5000 ミリ秒。確認済み）のままで、`busy_timeout` を設定していない。取り込み（u8）など別の接続が書いている間に、登録・修正・削除が BEGIN IMMEDIATE に当たると、同期の呼び出しのまま最長 5 秒、プロセス全体が止まり、そのあと SQLITE_BUSY が StoreError(unknown) → unexpected（500）になる。設計は「別の接続は取引が効く場面」と述べるが、そのときの待ち・失敗の扱いを書いていない。第 2 の接続のテストは、`busy_timeout = 0` を明示しないと、5 秒待つ。 | 取引が BUSY に当たったときの扱い（待たずに conflict 相当で返す／既定のまま unexpected とし、u8 はアプリを止めて動かすと割り切る、のどちらか）を 1 行で決める。テストの第 2 の接続は、`busy_timeout = 0` を設定すると書く（すでに書いてあるが、接続の作り方の指定として明記）。 |
| N5 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u4-shipping-plan/nfr-design/reliability-design.md > §4 起動の確認（verifyPlanPortRegistrations）と src/server/main.ts の reasonOf | `main.ts` の `reasonOf` は、名前が `ConfigError`・`DatabaseOpenError`・`GuardCheckError` のエラーだけ理由を標準エラーに出し、それ以外は固定の文にする。`verifyPlanPortRegistrations` が投げるエラーの種類が書かれていない。別の名前のエラーにすると、足りない登録の名前が標準エラーに出ない（記録には出る）。 | 投げるエラーを `GuardCheckError` にするか、新しい名前を `reasonOf` に足すと書く。 |
| N6 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u4-shipping-plan/nfr-design/reliability-design.md > §2 10 進の値 | `decimalIsPositive` 相当、と書かれているが、`src/server/db/decimalCodec.ts` にその関数はない（`normalizeDecimalText`・`decimalShape`・`decimalEquals`・`decimalCompare` だけ）。また `normalizeDecimalText` は先頭の 0 を直すだけで、小数 2 桁にそろえる（`12.5` → `12.50`）処理を含まない。誰がそろえるかが決まっていない。 | 「0 より大きい」は `decimalCompare(値, '0') === 1` と書く。小数 2 桁にそろえる処理の置き場所（`validatePlanInput` の中の文字の処理。Number・Decimal の浮動小数を使わない）を決める。 |
| N7 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u4-shipping-plan/nfr-design/scalability-design.md > §1 実行計画のテスト | 実行計画の確認の対象に、`getPlans` の行値の `IN (VALUES ...)` の文が入っていない。NFR7.20 は `getPlans` も目標に収まることを求め、予定が 1 万件のとき、この形の文が主キーで引かれず全件の走査になる危険がある（SQLite 3.54.1 は確認済みだが、この形の計画は確認していない）。 | 実行計画のテストの対象に、予定と指示値の `getPlans` の文（500 件の形と余りの形）を足す。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| 実装の突き合わせ（main.ts・app.ts・guardCheck.ts・deletionGuard.ts・storeError.ts・vitest.config.ts・logger.ts・eslint.config.js） | 起動の組み立て（createDeletionGuardPort・createMasterModule・verifyGuardRegistrations・buildApp の AppDeps）、`DeletionGuard` と u4 の口の見張りを別の型・別の口に分けること、`TIMING_SENSITIVE` と projects の include の変更は、u3 の実装と矛盾しない。`REDACT_PATHS` は `*.name` の形で足せる。`RouteDef.bodyLimit` は存在する | 起動・口・vitest の設計は成り立つ。矛盾は N2（StoreError）と N5（reasonOf）、N6（DecimalCodec） |
| SQLite の確認（better-sqlite3） | sqlite_version は 3.54.1、既定の busy_timeout は 5000 ミリ秒 | 行値の `IN` の版の記述は正しい。待ち時間は N4 |
| NFR との対応 | NFR8.35〜8.42・NFR9.6〜9.9・NFR7.20〜7.26・NFR2.4〜2.6・NFR1.9・NFR6.5・NFR5.4 は、いずれも設計に対応先がある。ただし NFR2.4 の確かめ方（N1）は、制約の違反の経路を試せない | 反映の抜けはない。N1 は試験の設計の誤り |
| 実データ・legacy/new-shukka への参照 | nfr-design の 7 つのファイルに、legacy/new-shukka への参照はなく、サンプルは架空の記述だけ | 問題なし |

### Summary

第 2 の接続を使う取引の効果の確認（テスト②）は成り立つが、主キー違反のやり直しとテスト③は、BEGIN IMMEDIATE が別の接続の書き込みを締め出すため、設計どおりでは到達できず（N1）、u3 の StoreError は列名を持たないので、見分けの方法も成り立たない（N2）。この 2 件を直せば、残りは Minor で、実装に進める。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
