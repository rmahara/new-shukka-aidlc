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
| N1 | Major | R/construction/u5-shipping-record/nfr-requirements/performance-requirements.md > NFR9.12・NFR9.13、scalability-requirements.md > NFR7.27、tech-stack-decisions.md > 補足の決定「索引」(4) | 「表示する出荷日の候補（`listSlipDates`。伝票がある出荷日の新しい順）」は `SELECT DISTINCT ship_date ... ORDER BY ship_date DESC` になる。SQLite で確かめたところ、実行計画は `SCAN slips USING COVERING INDEX ...` で、索引の全エントリ（5 万件）を読む。「先頭の列だけを読む」という記述は事実と違う（SQLite は索引の先頭の列だけを飛ばし読みする仕組みを、統計なしでは使わない）。一方、確かめ方は「実行計画に `SCAN` がない」と書いてあるため、この文では必ず失敗する。同じ理由で、日付の範囲を絞らない `findSlips` も `SCAN` になる。主キー・一意の制約だけで足りるという結論は、時間の面では成り立つが（5 万件の索引の走査は数 ms）、検査の基準が実現できない。 | 実行計画の基準を、「`SCAN` のうち、表そのものの走査（`SCAN slips` に `USING ... INDEX` がないもの）がないこと」と書き直す。日の候補と日付を絞らない範囲検索だけは、「覆い索引の走査（`USING COVERING INDEX`）を許し、NFR9.10 の 50 ミリ秒に収まること」で確かめる、と明記する。「先頭の列だけを読む」の文を直す。候補の日の読み出しが遅いときの逃げ道（日の一覧の表を持つ等）は、今は足さず、実測のあとに判断する、と書いておく。 |
| N2 | Major | tech-stack-decisions.md > T35、scalability-requirements.md > NFR2.8、functional-design/rules.md > BR41.4 との対応 | 「u3・u4 の `writeTransaction` は一意の制約の違反を duplicate にするので、u5 は、取引の外で受けた `StoreError` の duplicate・外部キーの制約を conflict にする小さな包みを置く」という記述は、実装と合わない。実装の `writeTransaction`（`src/server/master/storeError.ts`）は、一意・主キーの違反を、例外ではなく `fail('duplicate')` の Result として返す。`StoreError` として投げ直すのは、それ以外の違反だけで、外部キー違反は `code: 'constraint'`（`sqliteCode: SQLITE_CONSTRAINT_FOREIGNKEY`。実測で確認）になる。CHECK・NOT NULL の違反も同じ `constraint` なので、`code` だけで見ると、外部キー以外の違反まで conflict になってしまう。包みが見る対象は、(a) 戻り値の duplicate、(b) 投げられた `StoreError` の `sqliteCode` が外部キーのもの、の 2 つに分かれる。このままでは、開発者が推測で作ることになる。 | T35 と NFR2.8 に、変換の元を正確に書く。「戻り値の `duplicate` → conflict」「投げられた `StoreError` のうち `sqliteCode` が `SQLITE_CONSTRAINT_FOREIGNKEY` のものだけ → conflict。そのほかの `constraint`・`unknown` は unexpected のまま」。確かめ方に、CHECK 違反（範囲外の製造量を取引なしで入れる）が conflict にならず unexpected になる、を足す。 |
| N3 | Major | scalability-requirements.md > NFR2.7（確かめ方の 3 つ目）・NFR2.8（確かめ方の「別の接続を想定」）、tech-stack-decisions.md > 補足の決定「同時登録のテスト」 | 「第 2 の接続を開いて書き込みを試み、取引の待ち（ビジー）が起きても番号が重ならず、失敗は conflict または unexpected」は、同じプロセスの中では実現できない。better-sqlite3 は同期で、取引の中の差し込み（hook）から第 2 の接続で書くと、その場で待ち、`busy_timeout` の既定（5 秒）を使い切ってから `SQLITE_BUSY` を投げる（実測: 約 5.5 秒で `SQLITE_BUSY`）。取引の外から割り込める相手がいないので、「同時の書き込み」は作れず、`SQLITE_BUSY` は hook の中の例外として取引を取り消し、`mapStoreError` で `unknown` になるため、結果は unexpected に決まる（「conflict または unexpected」は、測れる基準ではない）。さらに、NFR2.8 の「取引を使わない別の接続を想定」した割り込みは、実際には同じ接続の hook でしか差し込めない。この確かめ方では、`BEGIN IMMEDIATE` が効くこと自体（NFR2.7 の本題）は示せない。 | NFR2.7 の確かめ方を、実現できる形に直す。(a) 取引の効果は、別のプロセス（または worker）が書く試験で示すか、示せないことを前提にして「単一の接続では、確認から保存までを 1 つの取引にしていること（`db.inTransaction` が真）」の確認に限る。(b) 第 2 の接続の試験をするなら、テストの接続に短い `busy_timeout`（例 100 ミリ秒）を設定し、結果を unexpected（何も変わらない）と決めて書く。ファイルのデータベース（`:memory:` は第 2 の接続で共有できない）を使うと明記する。(c) NFR2.8 の「別の接続を想定」は、「同じ接続の hook で、取引の中から制約に当たる行を差し込む」と書き直す。 |
| N4 | Minor | tech-stack-decisions.md > Assumptions & Open Questions の 3 つ目、scalability-requirements.md > NFR2.8・NFR2.9 | 取引の外で外部キー違反を受けたときの扱い（conflict か unexpected か）が、tech-stack-decisions.md では「未決（NFR Design で確かめる）」と置かれているのに、NFR2.8・NFR2.9 は「外部キーが conflict にする」と決めた文で書いてある。functional-design の BR41.4 は、conflict にするのを一意の制約の違反だけに限っている。確かめ方にも、外部キー違反を conflict にする試験（予定を取引なしで消してから保存する）は入っていない（NFR2.9 の試験は、取引の中の確認で起きる conflict だけ）。 | どちらかにそろえる。conflict に決めるなら、BR41.4 への追記が必要なことを書き（functional-design への申し送り）、NFR2.8 に外部キー違反の試験を足して、未決の項目を外す。未決のままにするなら、NFR2.8・NFR2.9 の文を「conflict または unexpected（NFR Design で確定）」に直す。 |
| N5 | Minor | R/construction/u5-shipping-record/nfr-requirements/performance-requirements.md > NFR9.10 | 「範囲の検索（`findSlips`）が 5 万件の規模で 50 ミリ秒以内」は、検索の範囲の幅で意味が変わる。範囲を 1 年分にすれば、1 回の読み出しで数万行を返すことになり、50 ミリ秒の目安の対象とは言えない。確かめ方（200 回呼んで平均）にも、どの範囲で呼ぶのかがない。 | NFR9.10 の確かめ方に、`findSlips` の呼び方（例: 1 か月の範囲・1 日の範囲）を書く。範囲が年単位のものは、行数に比例して伸びることを前提にし、別の目標（または対象外）にする。 |
| N6 | Minor | R/construction/u5-shipping-record/nfr-requirements/observability-requirements.md > NFR8.50 | 起動の確認の記録の event の名前が決まっていない（u3 は `guard-check`、u4 は `plan-port-check`）。確かめ方の「記録に確認の結果が出ること」は、何を探すのかが決まらず、テストが書けない。観測のしやすさの要件の前提には、書き込みの `slip.write` の名前だけがある。 | event の名前（例: `slip-port-check`）と、項目（`registrants`・`missing`）を要件に書く（NFR Design で確かめる、と置いてもよいが、前提に名前を書く）。 |

### 確認済みの事項（指摘ではない）

- `BUILT_IN_UNITS` が `[]` で、u3（`tests/u3/server/guard.test.ts:112`）・u4（`tests/u4/server/guard.test.ts:209`）のテストが `toEqual([])` を確かめている。u3 の `EXPECTED_REGISTRANTS` に `u5` がない。`main.ts` が `[...BUILT_IN_UNITS, PLAN_UNIT]` を組み立てている。u5 の「`BUILT_IN_UNITS` に足さず `main.ts` の一覧に `SLIP_UNIT` を足す」は、実装と合う。`PLAN_PORT_EXPECTED = ['u5']` も、そのとおり。`reasonOf` は `error.name` の一覧で決めているので、u5 の例外の名前を足す必要があるという記述も正しい。
- u4 の `withOperationLog` は `PlanOperation` 型で、event は `plan.write`、項目は `event`・`operation`・`key`・`result`・`durationMs`、`safeError` を `master/index.ts` から使っている。u5 が同じ作りの部品を持つという判断は妥当。
- `localToday`・`Today` は、`src/server/plan/index.ts` から公開されていない（`today.ts` の中だけ）。T38 の「u4 の公開の入口に再公開を足す」は事実と合う。
- `REDACT_PATHS` は、`name` と `*.name` の組をつくる形で、u4 の名前（`plannedQuantity`・`contractCode`・`mixNumber`・`instructionValue`）を持つ。u5 の 3 つの名前（`vehicleNumber`・`quantity`・`departureTime`）を足す記述と、確かめ方（直下と `*.` つき）は合う。
- u3 の `getMixesAndContracts` は、配合（`listManyWithLines`）と契約（`getMany`）の読み出しで、NFR9.11 の「3 回以内（合計 4 回以内）」は実装と矛盾しない。`IN_CHUNK_SIZE = 500` は、NFR9.12 の 500 件の境界と合う。
- 一覧・予定ごとの引き方（主キーの先頭の列で絞る、`MAX(slip_no)` は主キーの先頭 3 列、`MAX(daily_slip_count)` は一意の制約の索引）、予定の表の外部キー（子の主キーの先頭 3 列が親への引き当てになる）は、索引を足さなくて足りる（N1 の `DISTINCT` を除く）。
- NFR1〜NFR9 は、すべて u5 の ID（NFR1.10、NFR2.7〜2.10、NFR3.8、NFR4.5、NFR5.5、NFR6.6、NFR7.27〜7.33、NFR8.43〜8.50、NFR9.10〜9.13）に反映されている。`traceability.json` の `coverage` の対象は、ファイルの中の ID と過不足なく合い、孤児もない。採番は u4 の最後の ID（NFR7.26・NFR8.42・NFR9.9・NFR2.6 など）に続いており、重ならない。他ユニットの BR 番号の混入はなく、使っているのは BR40〜BR46 だけ。
- 実データの混入と `new-shukka` の参照は、nfr-requirements の 7 ファイルのどこにもない（`NFR5.5` の「実在の車両の情報」は、方針の文）。

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| better-sqlite3 での実行計画の確認 | `SELECT DISTINCT ship_date ... ORDER BY ship_date DESC` が `SCAN ... USING COVERING INDEX` | N1 の根拠 |
| better-sqlite3 での外部キー違反の確認 | `SQLITE_CONSTRAINT_FOREIGNKEY` | N2 の根拠。`writeTransaction` では `StoreError('constraint')` として投げられる |
| better-sqlite3 での第 2 の接続の確認（WAL・ファイル、`BEGIN IMMEDIATE` 中の書き込み） | 約 5.5 秒待ってから `SQLITE_BUSY` | N3 の根拠 |

### Summary

NFR1〜NFR9 の反映と、`BUILT_IN_UNITS`・`withOperationLog`・`localToday`・`REDACT_PATHS` に関する実装との対応は正確で、traceability にも抜け・孤児・他ユニットの BR の混入がない。直すべき点は、実行計画の基準（`DISTINCT` は `SCAN` になる）、`writeTransaction` の違反の返し方の記述、同時登録の試験（第 2 の接続は同じプロセスでは 5 秒待って `SQLITE_BUSY` になる）の 3 つの Major。いずれも NFR Design・コード生成の前に直せる範囲で、Blocking はない。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
