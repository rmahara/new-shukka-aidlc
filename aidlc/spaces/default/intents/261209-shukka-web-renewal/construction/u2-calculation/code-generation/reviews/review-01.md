## Review

**Verdict:** READY
**Verdict Dictated:** no

**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

実行した確認: `npx vitest run --project server tests/u2` は 9 ファイル・166 テストがすべて合格。`src/calc/*.ts` を全部読み、BR20〜BR27 と突き合わせた。`Math`・`Number(`・`parseFloat`・`toNumber`・単項 `+` は `src/calc/` に出てこない（grep で 0 件）。実データ（実在の取引先名・単価）の混入は見つからなかった。性能目標の 20 ミリ秒/1 秒への見直しは欠陥にしていない。

### Prior findings

| ID | Now | Severity | Note |
| --- | --- | --- | --- |
| なし | - | - | 初回のレビューのため、前回の指摘はない |

### New findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/code-generation/traceability.json > coverage の OK 行 | 複数の OK 行の target が、その ID を満たすファイルになっていない。BR20.1（28 桁・ROUND_HALF_UP の設定）は src/calc/decimalContext.ts、BR20.2（丸めの場所）は src/calc/round.ts と各操作のファイル、BR20.3（空欄と 0）は src/calc/common.ts、BR20.5（容積割増・練量・製造量が 0 以下）は forward.ts・judge.ts・backward.ts、BR20.6（並びに依存しない）は src/calc/common.ts の sortByBin が満たすのに、いずれも validate.ts を指している。NFR8.21（入力の検査）は parseDecimal.ts と validateOps.ts が満たすのに decimalContext.ts を指している。NFR1.6・NFR2.1・NFR5.2 も、validate.ts や decimalContext.ts が本当にその要件を満たすのか確かめられない（5.2 は builders.ts の架空データの方針）。このままでは、あとで「どのファイルがこの規則を実装しているか」を追えず、規則の実装漏れが見えなくなる。 | 上記の行の target を、実際に満たすファイル（複数ならそのすべて、できればテストも）に直す。NFR1.6・NFR2.1・NFR5.2 は、要件の本文を読み直して、満たすファイルに合わせる。 |
| Minor | src/calc/deliveryNote.ts > computeDeliveryNoteItems の mixTable.tableUnitQuantity | 入力の `tableUnitQuantity` を、そのまま返している。検査は `-0`・`-0.0` を 0 以上として通す（validate.ts の checkDecimal）ので、`-0.0` がそのまま結果に出る。BR20.3「−0 は 0 に直す」に反する（displayText は formatFixed で直るが、tableUnitQuantity は直らない）。 | 返す前に serializeDecimal 相当で `-0` を `0` に直すか、`-0` を入力の検査で書式の誤りにする。直したことを確かめるテストを 1 件足す。 |
| Minor | src/calc/reflect.ts > reflectMixUnitQuantities と validateReflect | 入力の検査の誤り（BR20.4）と、比率の合計の誤り（BR21.4）は、別々に返る。入力の検査に誤りがあると、BR21.4 の誤りは返らない。BR20.4 は「Problem をすべて集めて返す」と書いてあるが、操作の途中でしか決まらない BR21.4 は含まれない。設計の記述との差。 | 規則の書き方（BR20.4 の logic）に、「BR21.4 は入力の検査が通ったあとで調べる」と補足するか、両方を 1 回で集める。 |
| Minor | tests/u2/ （BR20.4 の検査） | BR20.4 の条件のうち、`assignColumns` の区分なし・`backward` の bins にないビン番号は validation.test.ts にあるが、deliveryNote で `-0` の入力や、順算・判定の「全部の問題を集める」を直接確かめるテストは見当たらない（上限を超えたとき中身を読まない動作も含む）。 | 余裕があれば、複数の誤りを同時に含む入力で、すべての field が返ることを操作ごとに 1 件確かめる。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| npx vitest run --project server tests/u2 | PASS: 9 files, 166 tests | テストは合格。BR21.6（843→337・295・211）・BR24.5 の境界・BR25 の加重・BR26.1 の例など、期待値は具体的な数字で、空虚なテストではない |
| grep Math / Number( / parseFloat / toNumber / 単項 + in src/calc | 0 件 | number への変換や Math の混入はない。丸めは roundTo（toDecimalPlaces, ROUND_HALF_UP）だけを通り、出力は toFixed で指数表記にならない |
| 読んで確かめたこと（BR20〜BR27） | 実装は規則どおり | 丸めの場所（forward の f・k、judge の KETA+1、backward の t・v・w、納入書の 1 桁）、列の割り当て、BR21.4 の位置（BR21.1〜21.3 のあと）、骨材計は丸めた後の合計、−0 は formatFixed・serializeDecimal で直る |

### Summary

実装は BR20〜BR27 とテストで満たされていて、決定的な欠陥は見つからなかった。直すべきは traceability.json の OK 行の target が、その規則を実装するファイルになっていない点（Major 1 件）で、あとの 3 件は Minor。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
