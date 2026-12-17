# 使う技術の決定 — u5-shipping-record

元になった資料: u1 の `tech-stack-decisions.md`（T1〜T14）、u2（T15〜T20）、u3（T21〜T26）、u4（T27〜T33）、`functional-design/rules.md`・`entities.md`、このユニットの `security-requirements.md`・`performance-requirements.md`・`reliability-requirements.md`・`scalability-requirements.md`。

u5 は、u1〜u4 の決定（TypeScript・Node.js・Fastify・React・SQLite〔better-sqlite3〕・Zod・pino・Vitest・decimal.js）をそのまま使う。ここでは、u5 で新しく決めることだけを書く。番号は、u4 の最後（T33）に続けて T34 から付ける。

## 決定の一覧

| # | 分野 | 決定 | 理由 | 検討した別の案 |
|---|---|---|---|---|
| T34 | 保存先の表 | `src/server/db/schema.ts` に、伝票の表（`slips`）を足す。主キー: 出荷日・出荷No・枝番・伝票No。(出荷日・当日伝票累計台数) に一意の制約。伝票No 1〜999・当日伝票累計台数 1〜9999・出荷No 1〜999・枝番 1〜99 の CHECK。製造量は TEXT で、書式（整数 1〜2 桁・小数 2 桁）と 0 でないことを、文字のまま比べる CHECK（`CAST` を使わない）。予定の表への外部キー（出荷日・出荷No・枝番。RESTRICT）。契約コード・配合番号は予定の値の写しで、外部キーを持たない（`COLLATE NOCASE`）。車番は 1〜10 文字、時刻は `HH:mm` の CHECK。予定の表（u4）のあとに、`CREATE TABLE IF NOT EXISTS` を起動のたびに実行する。追加の索引は持たない（主キーと一意の制約で、すべての引き方に足りる） | NFR1.10・NFR2.8・NFR7.27・NFR7.30。外部キーは、アプリを通さない書き込みへの裏付けで、伝票がある予定を保存先でも消させない（u1 のデータベースは `foreign_keys = ON`）。u6 の表は、伝票の表への外部キー（RESTRICT）を持つ（u6 への申し送り） | 契約・配合にも外部キーを持つ（予定を通して守られており、二重になる）、製造量に `CAST AS REAL` の CHECK（u4 の予定数量の前例。数値に直さない決まりを、保存先の文にも通す）、日・予定ごとの索引を足す（主キーの先頭の列と一意の制約の索引で足りる） |
| T35 | 採番 | 伝票No・当日伝票累計台数は、登録の取引（u1 の `runWriteTransaction`。`BEGIN IMMEDIATE`）の中で、`MAX` の問い合わせで決める（予定ごとの `MAX(slip_no)` は主キーの先頭 3 列、出荷日ごとの `MAX(daily_slip_count)` は一意の制約の索引で引く）。番号を別の表に持たない。主キーと一意の制約を、取引を使わない書き込みへの最後の裏付けにし、違反は conflict にする。u3・u4 の `writeTransaction` は、一意・主キーの違反を、例外ではなく戻り値の失敗（`duplicate`）で返し、外部キーの違反は `StoreError`（`code` は `constraint`、`sqliteCode` は `SQLITE_CONSTRAINT_FOREIGNKEY`）で投げる。u5 は、(a) 戻り値の `duplicate` と、(b) 投げられた `StoreError` のうち `sqliteCode` が外部キーのものだけを、conflict（BR41.4 の文）にする小さな包みを u5 に置く。CHECK・NOT NULL の違反（同じ `constraint`）とそのほかの `unknown` は、conflict にせず unexpected のままにする。外部キーの違反を conflict にするのは NFR の決定で、BR41.4 は変えない | BR41.1〜BR41.4。旧システムと同じ規則（最大 + 1。最大を消すと再利用）を、同じ形で再現できる | 採番の表（欠番・再利用の挙動が旧アプリと変わる）、duplicate のまま返す（伝票には利用者に見せる重複がなく、C8 の 409 の「採番の失敗」に合わない） |
| T36 | u4 の口への見張り・u5 の口・組み立て（C7） | u4 の `PlanUsagePort` に、`u5` の見張り（`registrant: 'u5'`。`countUsages(planKey)`・`countMany(planKeys)`。キーの文字は u4 の `parsePlanKey`。読めないキーは 0 件）を登録する（`registerSlipGuards`）。u5 自身の口（`SlipUsagePort`）は、u4 の口と同じ作りの小さな登録の仕組みで `src/server/slip/` に置く（見張りは `countUsages(slipKey)`。キーの文字は `{出荷日}/{出荷No}/{枝番}/{伝票No}`）。起動の確認は、u5 の期待する登録者の表（`u6`）を持つ（`verifySlipPortRegistrations`）。u5 が組み込まれたことを示す名前（`SLIP_UNIT`＝`u5`）は、`BUILT_IN_UNITS` には足さず、`main.ts` の一覧（`[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT]`）に足す（理由: `BUILT_IN_UNITS` が空であることを前提にした u3・u4 のテストがあり、u4 の前例も同じ。同じ問題が u5 にも起きる）。見張りの登録は、組み込みの一覧をテストが決めないときだけ `main.ts` が行う（u4 と同じ） | BR43.2・BR43.3。同期の関数で同じ接続を使えば、取引の中で確認と削除を続けられる。u5 が u3 の口に直接登録しない（依存の向きを守る。C7） | `BUILT_IN_UNITS` に `u5` を足す（u3・u4 の `toEqual([])` のテストを書き換える必要があり、u3 の確認には `u5` が入っていないので効果もない）、u5 が u3 の口に登録する（u5 → u3 の依存になる。C7 の決定に反する） |
| T37 | 入力の検査 | Zod のスキーマ（u1 T6）。車番（必須・10 文字以内）・製造量（整数 2 桁・小数 2 桁・0 より大きい・99.99 まで）・発時刻（HH:mm）の検査は、u3 の `fieldChecks`（`checkText`・`checkDecimal`・`isPositive`・`isAtMost`）と `DecimalCodec`、u1 の入力の検査の部品を使う。宛先の整数は、桁ごとに整数にする（`Number` を使わない。u3・u4 と同じ）。u4 の宛先の検査（`parsePlanTarget` 相当）に、伝票No（1〜999）を足した宛先の検査を u5 に置く。本文の上限（`SLIP_BODY_LIMIT_BYTES` ＝ 64KB）は、u4 から流用せず、u5 に置く | BR40.2・BR42.1・NFR8.44・NFR8.45 | 検査を手で書く（OpenAPI と食い違う恐れ）、u4 の定数を流用する（u4 に依存する） |
| T38 | 「今日」・一覧の読み出し | 日付を返す小さな関数（`today()`）は、u4 の `localToday`（PC の現地の日付）と `Today` の型を使う。u4 の公開の入口（`src/server/plan/index.ts`）に、その 2 つの再公開を足す（挙動は変えない。u4 の `index.ts` に 1〜2 行を足す作業は、u5 のコード生成で行う）。一覧の行に足す施工者名・現場名・配合番号は、u3 の `getMixesAndContracts`（まとめて読む）で足し、予定の選択肢は u4 の `listPlansByDate` で読む（C3・C4） | BR44.1。UTC の日付にしない。同じ関数を使うと、u4 と u5 で「今日」が食い違わない | u5 に同じ関数を書く（二重になる）、呼ぶたびに `Date.now()` を直に使う（テストで日付を決められない） |
| T39 | 画面 | u1 の共通の枠（C10）と React で、S-3 を作る。部品は u1 の決定に従う。一覧は、幅に応じて表とカードを切り替える（NFR3.8）。登録・修正・削除の流れ（確認・メッセージ・選択）は、u3・u4 の共通の部品（`useMasterEditor` など）で使えるものは使う。「納入書」ボタンの移り先（u7 の S-5a）がないあいだは、移らない | NFR3・NFR4、functional-spec.md の W1〜W6 | u5 専用に作り直す（二重になる） |
| T40 | テスト | Vitest。サーバーの操作は Fastify の `inject` で呼ぶ（u1 T10）。見張りの口は、テスト用の見張り（u6 の代わり）を登録して確かめる。時間の目標（NFR9.10・NFR9.13）は、直列の `timing` の実行に入れ、カバレッジの計測なしで測る。同時登録は、取引の中に割り込みを差し込める見張り（テスト用）と、第 2 の接続で確かめる。u5 のコードの行カバレッジは 80% 以上（`vitest.config.ts` に u5 の下限を足す） | NFR6.6、team.md（test-after） | 見張りを本物の u6 で確かめる（まだ存在しない。結合は u6 の作成で行う） |

## 補足の決定

- 索引: 追加の索引は持たない。引き方は、(1) 予定ごとの伝票No の最大・予定ごとの伝票の件数・`countMany` は主キーの先頭 3 列、(2) 出荷日ごとの一覧・日の絞り込みは主キーの先頭の列、(3) 当日伝票累計台数の最大は一意の制約の索引、(4) 「伝票がある日」の候補（`SELECT DISTINCT` 〜 `ORDER BY` 降順）は、主キーの索引の覆い索引の走査（索引の全エントリを読む。SQLite は先頭の列だけの飛ばし読みをしない）。(1)〜(3) は、実行計画（EXPLAIN）で、表そのものの全件の走査（`SCAN slips` に `USING ... INDEX` がないもの）がないことを確かめる。(4) と、日付を絞らない `findSlips` は、覆い索引の走査を許し、50 ミリ秒（NFR9.10）で確かめる。候補の読み出しが遅いときの逃げ道（日の一覧の表を持つなど）は、今は足さず、実測のあとに判断する。
- 大文字小文字: 伝票の表の契約コード・配合番号の列は、u4 の表と同じ `COLLATE NOCASE` にする。
- ESLint: 禁止の規則（`Number`・`parseFloat`・単項 `+`、`dangerouslySetInnerHTML`）の区画に、`src/server/slip/**` と `src/web/slip/**` を足す。u3・u4 の区画の規則を、すべて含める。
- 記録の伏せ設定: `REDACT_PATHS` に、u5 の入力の名前（`vehicleNumber`・`quantity`・`departureTime`）を足す（直下と `*.` つき）。確かめ方は、車番だけでなく、3 つすべての値が記録に出ないこと。
- vitest: `tests/u5/**` を、各 project（`server`・`timing`・`web`）の include と、時間に敏感なテストの一覧（`TIMING_SENSITIVE`）に足し、カバレッジの下限に `src/server/slip/**`・`src/web/slip/**` を足す。
- 同時登録のテスト: better-sqlite3 は同期で、単一のプロセス・単一の接続では取引なしでも順番に動くため、並列の呼び出しだけでは取引の効果を確かめられない。取引の効果は、`db.inTransaction` が真であることと、ファイルのデータベースで開いた、待ち時間 0（`busy_timeout = 0`）の第 2 の接続の `BEGIN IMMEDIATE` が、取引の中の差し込みから `SQLITE_BUSY` になることに限って確かめる（u4 の `tests/u4/server/concurrency.test.ts` と同じ。待ち時間を 0 にしない第 2 の接続は、同じプロセスでは 5 秒待ってから失敗する）。制約が最後の裏付けとして働くことは、同じ接続の差し込み（hook）と、取引なしの書き込みで確かめる。別のプロセスから同時に書く試験は行わない。
- ディレクトリ・名前: `src/server/slip/`・`src/web/slip/`・`tests/u5/`。名前は仮で、NFR Design で確かめる。

## 使わないと決めたもの

- 新しい依存の追加。u5 は、u1〜u4 の依存だけで作る。
- 採番の専用の表、マイグレーションの道具、ページ分けの仕組み、メッセージの仕組み（u6 への通知）。

## 影響

- u1: `REDACT_PATHS` に 3 つの名前を足す。`schema.ts` に伝票の表を足す。`main.ts` と `app.ts` の組み立てに u5 を足す。`eslint.config.js`・`vitest.config.ts` に u5 の区画を足す。
- u3: 変えない（`BUILT_IN_UNITS` も、`EXPECTED_REGISTRANTS` も）。
- u4: 公開の入口（`src/server/plan/index.ts`）に、既存の関数・型の再公開（export の追加だけ。挙動は変えない）を足す: `localToday`・`Today`（T38）、`digitsToInt`・`isValidShipDate`・`formatNumbers`・`mergeCounts`（u5 の宛先の検査・記録のキー・口の件数の足し合わせが使う）。u3 の入口は変えない（u5 は、`decimalCompare`・`isPositiveDecimal` などの u1 の `db/decimalCodec.ts` と、`checkDecimal`・`IN_CHUNK_SIZE`・`runStatement`・`USED_BY` など u3 の入口に出ているものだけを使い、`isAtMost`・`isPositive` は使わない）。u4 の行値の `IN` の入れ物（`KeyTupleQuery`。`planStore.ts` の非公開のクラス）は共通の場所へ移さず、u5 に小さく複製する（u4 を変えない）。`PLAN_PORT_EXPECTED`（`u5`）は変えない（すでに u5 を期待している）。
- u6: u5 の口（`SlipUsagePort`）に、バッチを数える見張りを登録する。伝票のキーの作り方・読み方（`formatSlipKey`・`parseSlipKey`）は u5 が公開する。u6 を組み込むとき、u5 の口の期待する登録者の確認の対象に `u6` が入る（`main.ts` の一覧に足す）。バッチの表は、伝票の表への外部キー（RESTRICT）を持つ。
- u7: C5（`getSlip`・`listSlipsByDate`・`listSlipDates`・`findSlips`・`listSlipsOfPlan`）を使う（NFR9.11）。
- u8: u5 の表の形（T34）に、元の値のまま取り込む（C9）。伝票 36 件は、キー（出荷日・出荷No・枝番・伝票No）と当日伝票累計台数が、制約に合うこと。

## Sources

- u1〜u4 の `tech-stack-decisions.md`。`rules.md` の BR40.2・BR40.3・BR41.1〜BR41.4・BR43.1〜BR43.3・BR44.1。`entities.md`。`contract-summary.md` の C3・C4・C5・C7・C8・C9・C10。u4 の実装（`src/server/main.ts`・`src/server/plan/index.ts`）。

## Assumptions & Open Questions

- 伝票のキーの文字の書式（0 埋めをしない `2026-12-01/1/1/2`）は、functional-design で決めた。u6 が使いやすい形かは、NFR Design で確かめる。[assumption]
- 画面で、u3・u4 の共通の部品を使えるかは、実際の作りで確かめる（使えなければ、u5 で小さく足す）。[assumption]
