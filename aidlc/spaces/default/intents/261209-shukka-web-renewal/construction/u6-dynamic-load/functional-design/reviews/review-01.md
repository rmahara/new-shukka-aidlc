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
| N1 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/functional-design/rules.md > BR53.2・BR53.3（組み込みの一覧へ u6 を足す作業） | 現在の実装（src/server/main.ts）は、`[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT]` と、ユニットごとの定数（`PLAN_UNIT='u4'`、`SLIP_UNIT='u5'`）を main.ts の一覧に足す形をとっており、`BUILT_IN_UNITS`（src/server/master/guardCheck.ts）自体は空のまま。規則は「u3 の組み込みの一覧（`BUILT_IN_UNITS`）に `u6` を足す」「u5 の組み込みの一覧に u6 を足す」と書いており、u4・u5 が実際にとった足し方と合わない。u3 の期待登録者（`Bin: ['u4','u6']`）と u5 の `SLIP_PORT_EXPECTED=['u6']` は実装にすでにあり、足し忘れたときは確認が働かず、使用中のビン・バッチのある伝票を削除できてしまう点は、設計の指摘どおり。 | 足す場所を実装の形で書く（例: u6 が `DYNAMIC_UNIT='u6'` を公開し、main.ts の組み込みの一覧に足す。`options.builtInUnits` を渡すテストでの登録の扱いも u5 の `registerSlipGuards` に合わせて書く）。`usedBy` の値は、文字の直書きではなく u3 の `USED_BY.dynamicLoad` を使うと書く（u5 の削除の知らせは、この値で件数を拾う）。 |
| N2 | Minor | rules.md > BR54.1（計量時刻が空のバッチ）、BR51.2（使っているバッチが複数ある）と entities.md > Batch（weighTime は必須、(shipDate, dailyBatchCount) は一意） | 規則に、新しい表では起こりえない場合が残っている。BR54.1 は「計量時刻が空のバッチを先頭に並べる」と書くが、Batch.weighTime は必須。BR51.2 は「当日累計バッチ数を使っているバッチが複数あるときは最小の伝票を文に入れる」と書くが、保存先は (出荷日, 当日累計バッチ数) が一意。どちらも pass/fail を決められない。旧システムの前の版（移行で列を足した DB）の事情を持ち込んだもの。サンプル（DbInitSample）では、12/07 の 13 バッチは当日累計バッチ数が 1〜13 で重ならず、計量時刻も全バッチにある。 | 2 つの分岐を消すか、「取り込みでは起こらない。防御のためだけ」と明記する。 |
| N3 | Minor | functional-spec.md > 前提・未確認（重なりは取り込みが知らせる／行ごとの値が違えば知らせる）、entities.md > 保存先の決まり | 旧システムの `T_DOKAJU` は当日累計バッチ数に一意の制約がなく、列も NULL 可（`RUIKEI_BATCH_NO`・`KEIRYO_JIKOKU`・`NERI_RYO`）。Batch に 1 回だけ持つ判断と、サンプル（536 行・66 バッチ。`InsertBatch` が全ビンの行に同じバッチ単位の値を入れる）の実態は合う。ただ、取り込みが「知らせる」だけなのか、取り込みを止めるのかが決まっていない。止めずに先へ進むと、一意の制約で取り込みが中途で失敗する。 | 「重なり・行ごとの食い違い・NULL を見つけたら、取り込み全体を失敗にして一覧を出す」のように、動きを 1 行で決める（u8 への申し送りとして）。 |
| N4 | Minor | rules.md > BR52.1・BR52.2・BR52.3・BR52.4 | 検査の境界で、pass/fail が決まらない点が 3 つある。(a) 入力なしの空行（設定値・計量値・表面水率がすべて空）でも、使用中でなく未登録のビン番号なら BR52.1(b) で誤りになるのか、空行は読み飛ばすのか。(b) 骨材でないビンで設定値・計量値が空のまま表面水率だけがあるとき、BR52.2 と BR52.4 の 2 件を出すのか 1 件か。(c) BR52.3 の「登録済みの値と同じ値」は、文字として同じか、数として同じか（`273.1` と `273.10`）。 | (a) 空行は BR52.1 の対象外、(b) 両方出す（または BR52.4 を優先する）、(c) 先頭の不要な 0 を直した 10 進の文字として同じ、のように 1 行ずつ決める。 |
| N5 | Minor | functional-spec.md > W3 の 4・W4 の 2（確認）、画面 S-4 の状態の表 | 登録・更新の確認ダイアログの既定が書かれていない。旧システムは、登録・更新が既定「はい」（`GamenUtil.Confirm` の `isDefaultNo=false`）、削除が既定「いいえ」（`isDefaultNo=true`）。削除の既定は BR53.1 と W5 にあるが、登録は「はい」が既定であると書いてない。また S-4 の状態の表に、処理中（登録・削除の送信中に二重に押せない。FR8.2・Q7）と、修正・削除のときに宛先がすでに消えていた場合（not_found のあと一覧を読み直す）の行がない。 | W3・W4 に「既定は「はい」」を足す。状態の表に「処理中（登録・削除を押せない）」と「宛先がなくなっていた（知らせて一覧を読み直す）」を足す。 |

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
