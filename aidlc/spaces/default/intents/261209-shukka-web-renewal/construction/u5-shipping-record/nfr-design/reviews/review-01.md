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
| N1 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u5-shipping-record/nfr-design/logical-components.md > §2 依存の向き / nfr-design/reliability-design.md §4・security-design.md §2 / nfr-requirements/tech-stack-decisions.md > 影響（u3・u4） | 「u5 は u3・u4 の公開の入口だけを使う」「u3 は変えない」「u4 は localToday・Today の再公開だけ」と書いているが、設計が使う部品の一部が公開の入口に出ていない。実装を確認した結果は次のとおり。(1) `isAtMost`・`isPositive`（security §2・reliability §2）は `src/server/master/fieldChecks.ts` にあるが、`master/index.ts` は `checkDecimal` などしか出していない。(2) `digitsToInt`（reliability §4・security §2）・`mergeCounts`（reliability §4）・`isValidShipDate`・`formatNumbers`（観測 §1 の記録のキー `001-01`）は `plan/planKey.ts`・`plan/usageCounts.ts` にあるが、`plan/index.ts` が出しているのは `formatPlanKey`・`parsePlanKey` などで、これらはない。(3) 「u4 の `KeyTupleQuery` と同じ作り」（performance §3）の元は `planStore.ts` の非公開クラスで、使い回せない。このままだと、コード生成のときに、奥のファイルを直接読み込む（境界の破れ）か、u3・u4 の入口に未記載の変更を足すことになる。 | 使う部品ごとに、どこから取るかを決めて書く。u3・u4 の入口に足すなら、足す名前を T38 と同じ形で「影響」に列挙し、「u3: 変えない」を直す。足さないなら、u5 に小さく持つ（例: `isAtMost` の代わりに `db/decimalCodec.ts` の `decimalCompare`、`isPositive` の代わりに `isPositiveDecimal`）ことを書く。`KeyTupleQuery` は、複製するのか、共通の場所へ移すのかを決める。 |
| N2 | Major | nfr-design/performance-design.md > §2 読む回数の表（`GET /api/slips`）、nfr-requirements/performance-requirements.md > NFR9.11 | 画面の一覧 `GET /api/slips` を「伝票 1 + `getMixesAndContracts` 3 回以内 = 4 以内」としているが、BR44.1 と functional-spec の既定は、日付を省略したとき「伝票がある一番新しい日、なければ今日」を決めて一覧を返す。画面を開いたときはこの経路で、実装の前例（u4 `PlanReference.listForScreen`）では日の候補の読み出し 1 回が別に要る（伝票の日 1 + 一覧 1 + 名前 3 = 5 回）。NFR9.11 の「4 回以内」を測るテストをこの経路で書くと失敗し、日付を指定した経路だけで書くと、既定の日の経路が測られない。「なければ今日」の分岐（`Today`）の回数も書かれていない。 | 表に、日付を指定した場合（4 回以内）と、省略した場合（既定の日を決める 1 回を足して 5 回以内。伝票が 1 件もなければ 1 + 一覧 1 + 0〜3）の 2 行を書く。NFR9.11 の確かめ方を、その 2 経路に合わせる。あるいは既定の日を 1 つの文に畳んで 4 回に収める方法を書く。 |
| N3 | Minor | nfr-design/reliability-design.md > §3 保存先の準備（CHECK）、nfr-requirements/tech-stack-decisions.md > T34 | 発時刻の CHECK が「形」としか書かれていない。`[0-2][0-9]:[0-5][0-9]` だけだと `29:00` が通る。u4 の plans は `start_time <= '23:59'` を併記している（実装の `schema.ts`）。entities.md は 00:00〜23:59。アプリを通さない書き込みの拒否のテスト（NFR7.30）でも、範囲外の時刻が入る。 | CHECK の式を `GLOB '[0-2][0-9]:[0-5][0-9]' AND departure_time <= '23:59'` の形で書き、`24:00` を直接入れて拒否されるテストを足す。 |
| N4 | Minor | nfr-design/scalability-design.md > §2（テスト 3 段）、nfr-requirements/scalability-requirements.md > NFR2.7 | NFR2.7 の確かめ方にある「取引の中の確認から保存の間に、テスト用の割り込みで別の登録を差し込み、番号が重ならないこと」が、設計の 3 段のどれにもない（② は第 2 の接続の SQLITE_BUSY、③ は取引の外で先に直接挿入するだけ）。`afterChecks` の中から同じ接続で入れ子の登録を呼ぶと、外側の登録は内側のあとで採番するので、別の番号で成功するはず。 | ② か ③ に、`afterChecks` で入れ子の登録を 1 件呼び、外側と内側が別の伝票No・当日伝票累計台数で成功するテストを足す。`beforeInsert` で入れ子にした場合は、外側が conflict（採番の失敗）になって何も変わらないことも、NFR2.8 のテストとして明記する。 |
| N5 | Minor | nfr-design/reliability-design.md > §4 起動の組み立て、nfr-requirements/reliability-requirements.md > NFR7.31 | 「一覧に `u6` を入れて登録がないと起動が止まる」テストは、実装の `verifyGuardRegistrations`（u3）が先に動き、`EXPECTED_REGISTRANTS.Bin` に `u6` があるため、`GuardCheckError`（`u6:Bin`）で先に止まる。`SlipPortCheckError` には届かない。また、u5 の口は `main.ts` の中で作られ、テストから見張りを登録する手段がない（u3 の `registerGuards` にあたる差し込みがない）ので、「u6 を入れて登録があれば成功」の対照も書けない。 | テストの手順に、`registerGuards` で `u6` の Bin の見張りを登録してから、u5 の確認の失敗を確かめることを書く。成功側の対照は、`createSlipModule` に直接 u6 の代わりの見張りを登録するテストで確かめ、`StartOptions` に差し込みを足すのは u6 を作るときにする、と書く。 |
| N6 | Minor | nfr-design/eslint・vitest の記述（logical-components.md の「組み立ての変更」、security-design.md §3、reliability-design.md §6） | ESLint の変更を「2 区画」と数えているが、既存の `eslint.config.js` には、`tests/u3`・`tests/u4` ごとの `languageOptions.globals`（node・browser）の区画がある。`tests/u5/**` の分が書かれていないので、`tests/u5/web` の `matchMedia`・`document` などで、コード生成のときに lint の失敗が出うる。vitest の 3 か所は具体的で、実装と合っている。 | `eslint.config.js` の変更に、`tests/u5/server`・`support`・`timing`（node）と `tests/u5/web`（browser）の区画を足すと書く（実際は 4 か所）。 |
| N7 | Minor | nfr-design/performance-design.md > §1（`findSlips`）、nfr-requirements/performance-requirements.md > NFR9.10 | 日付を絞らない `findSlips`（出荷No の範囲だけ）は、表の走査になりうると認めているが、5 万件で 50 ミリ秒を測るときの範囲が決まっていない。出荷No の範囲が広いと（例 001〜999）返す行がほぼ全件（5 万行）になり、返す行数に比例して 50 ミリ秒を超える。「1 日と 1 か月」の幅は日付のある場合の話。 | 日付なしの測定の範囲を、1 つの出荷No（または小さな範囲。返る行が数十〜数百件）と決めて書く。広い範囲は、年単位と同じ対象外とする。 |
| N8 | Minor | nfr-design/performance-design.md > §3 `countMany` | `countMany` は 500 件ずつの分割ごとの `COUNT` を足し合わせる。同じキーが 2 つの分割に重複して渡されると二重に数える（同じ分割の中は `IN` の意味で 1 回）。u4 の呼び出しはキーが一意なので今は問題にならないが、設計に前提が書かれていない。 | 「渡すキーは一意」という前提を書くか、口の中で重複を除いてから分割する、と書く。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| 実装の突き合わせ（`main.ts`・`app.ts`・`logger.ts`・`db/*`・`plan/*`・`master/*`・`vitest.config.ts`・`eslint.config.js`） | 一致: `createPlanModule` と同じ形の `createSlipModule`、`PlanUsageGuard`（`registrant`・`countUsages`・`countMany`）・`PlanUsagePort.register`、`SLIP_UNIT` を `PLAN_UNIT` と同じく一覧に足す形（`BUILT_IN_UNITS` は `[]` のまま。u3・u4 のテストの `toEqual([])` と干渉しない）、`builtInUnits` 指定時は見張りを登録せず、`verifyPlanPortRegistrations` は `u5` が一覧にあるときだけ確認、`reasonOf` の `error.name` の一覧、`runWriteTransaction` + `mapStoreError`（一意・主キーは `duplicate`、外部キーは `constraint` + `SQLITE_CONSTRAINT_FOREIGNKEY`、CHECK・NOT NULL は同じ `constraint`）、`REDACT_PATHS` の `flatMap` の形、`TIMING_SENSITIVE`・`thresholds`・各 project の include。不一致: N1・N5・N6。 | 設計の骨格は、実装と整合している。 |
| SQLite の実現性（実行はしていない。実装と SQLite の仕様で確認） | 行値 `IN (VALUES ...)` は u4 で実績あり。製造量の CHECK は `GLOB` と `NOT IN ('0.00','00.00')` で、`CAST` なしで書ける。覆い索引の走査の基準（`SCAN ... USING COVERING INDEX` を許す）も妥当。 | 問題なし（CHECK の発時刻は N3）。 |
| 同時登録のテストの整合 | 単一接続・`BEGIN IMMEDIATE`・第 2 の接続（`busy_timeout = 0`）でだけ効く、という事実を設計が正しく書いており、① を「取引の効果の証明ではない」と明記している。 | 整合。NFR2.7 の入れ子の割り込みだけが抜けている（N4）。 |
| traceability.json | NFR の上流 ID はすべて OK か N/A。孤児・他ユニットの BR 番号の混入なし。実データ・`new-shukka` の参照の混入なし（サンプルは架空と明記）。 | 問題なし。 |

### Summary

NFR のほぼすべてが設計に反映され、実装（u3・u4 の口・起動の順序・取引とエラー変換）とも整合している。Blocking はないが、設計が使う部品の一部（`isAtMost`・`digitsToInt`・`mergeCounts` など）が u3・u4 の公開の入口に出ていないのに「入口だけを使う・u3 は変えない」と書いている点（N1）と、日付を省略した一覧の問い合わせ回数が 4 でなく 5 になる点（N2）は、コード生成の前に直すのがよい。Minor は N3〜N8。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
