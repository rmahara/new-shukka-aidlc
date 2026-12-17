## Review

**Verdict:** NOT-READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 2

### Prior findings

| ID | 状態 | 重大度 | 備考 |
|---|---|---|---|
| N1 | 直った | - | BR34.2・BR34.3 に、planKey の書式（`{出荷日}/{出荷No}/{枝番}`、0 埋めなし）、`countMany`（1 回の問い合わせ、500 件ずつ）、u4 自身の起動の確認（`PLAN_PORT_EXPECTED`）、u3 の `EXPECTED_REGISTRANTS`・`BUILT_IN_UNITS` の扱いが書かれた。N+1 は解消。guardCheck.ts の実装（`BUILT_IN_UNITS` は空、期待は Contract・Mix に u4、Bin に u4・u6）とも一致する。in_use の details は C7 の失敗時の形 `{ byUsedBy }` に合う。残りの小さな点は下の M1。 |
| N2 | 直った | - | BR35.1 に「今日」の定義（サーバー PC の現地日付、UTC ではない）と `today()` の差し替えが書かれた。ただし、その行が壊れている（下の B1）。 |
| N3 | 直った | - | entities.md「保存先の決まり」に、外部キー（RESTRICT）、CASCADE と明示削除の両方、数量の文字の書式が書かれた。 |
| N4 | 直った | - | entity_constraints の 2 番目が、例外のない言い切りに直った。 |
| N5 | 直った | - | 予定数量は小数 2 桁にそろえ、指示値は `DecimalCodec` に通す（entities.md）。getPlans は見つからないキーを省く（BR36.1）。BR30.2 には書式の 1 行がないが、保存先の決まりで足りる。 |
| N6 | 直った | - | functional-spec.md の前提に、削除の not_found が旧システムからの変更だと明記された。 |

### New findings

| ID | 重大度 | 場所 | 内容 | 直し方 |
|---|---|---|---|---|
| B1 | Blocking | construction/u4-shipping-plan/functional-design/rules.md > BR35.1（122 行目） | 修正の書き込みで行が壊れている。122 行目が `$1（出荷No・枝番は数値で並べる）。候補の日は…` で始まり、`logic:` のキーと並び順の本文（出荷日・出荷No・枝番の昇順）が失われている。このままだと rules の YAML は読み込めず、BR35.1 の並び順の規則が欠ける。N2 の直し（「今日」の定義）もこの行に入っているため、読めない。 | 122 行目の先頭の `$1` を `    logic: 出荷日・出荷No・枝番の昇順に並べる` に直す（インデントを他の項目に合わせる）。直したあと、rules の YAML が読めることを確かめる。 |
| M1 | Minor | construction/u4-shipping-plan/functional-design/rules.md > BR34.1 の violation、functional-spec.md の DELETE の表 | 予定の削除の in_use の details が「件数」とだけあり、BR34.2 の C7 の形（`{ byUsedBy: [{ usedBy, count }] }`）にそろっているか不明。画面が件数を読む形が決まらない。 | BR34.1 の violation に details を `{ byUsedBy: [{ usedBy: 出荷実績, count }] }` と書く。 |

### 確認したこと

- AC3.1.1〜AC3.2.5 は、traceability.json の target を通して BR に結ばれている（前回から変化なし）。
- BR34.2 の契約・配合の見張り（予定の件数＋ `countMany` による実績）は、u3 の `checkDelete` の形で成り立つ。

### Validation Tool Results

このステージに指定された検証ツールはなく、実行していない。

### Summary

前回の N1〜N6 はすべて直った。ただし、N2 の直しを入れたときに BR35.1 の行が壊れ（`$1` が残り `logic:` が消えた）、rules の YAML が読めない。この 1 行を直せば READY にできる。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
