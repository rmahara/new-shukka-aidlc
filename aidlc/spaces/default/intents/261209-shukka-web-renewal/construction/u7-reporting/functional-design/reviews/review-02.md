## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 2

### Prior findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| N1 | Blocking | rules.md > BR63.4、functional-spec.md > 行の一覧の注 | Fixed。u2 の実装（src/calc/forward.ts・judge.ts・backward.ts・formatDecimal.ts）で確かめた。f・k・t・v・w と、判定のビンごとの〔A〕〔B〕（KETA+1 桁）と差は、u2 が固定桁の文字で返すので、そのまま使えばよい。e・h・i・j・q・r・s・u と m と骨材の計は丸めない文字（serializeDecimal）で返る。このうち e・h・i・j・q・r・s・u は 4 桁なので formatDecimal に渡して失敗しない。m と骨材の計だけが KETA+1（最大 5 桁）で、u7 が丸める。丸めの向き（0 から遠ざかる向き）は u2 と同じ。旧システムも m と〔A〕〔B〕を KETA+1 桁で出し、〔A〕〔B〕の結合セルは列の KETA を使う（TanniryoCalc.Inji.cs）ので、桁は一致する。formatDecimal が CalculationOutcome を返すこと、失敗が BR60.4 に落ちること、桁 4 のビンの帳票を確認に含めることも書かれている。 | なし |
| N2 | Major | entities.md > ReportRow.subLabel、rules.md > BR63.4、functional-spec.md > 行の一覧 | Fixed。subLabel は j と q の両方に「(練量m3)」を付ける。BR63.4 と行の一覧の q の行にも書かれており、旧システムの AddBatch の isNeri と合う。 | なし |
| N3 | Minor | rules.md > BR62.3、functional-spec.md > 前提・未確認 | 本体は Fixed。(a) 警告の対象、(b) 順、(c) 区分が 1〜6 でないビンは警告しない、が意図した差として BR62.3 と前提に書かれた。ただし、前提の「区分が 1〜6 でないビンは、u3 が作らせない」の項（N1 の新しい指摘 M1）に、直す前の文が残っている。 | M1 のとおり |
| N4 | Minor | rules.md > BR61.2、functional-spec.md > 前提・未確認 | Fixed。並びは旧システムも数値の順で同じと直り、差は出荷No の絞り込み（文字の前方比較か数値の範囲か）だけになった。 | なし |
| N5 | Minor | rules.md > BR64.1 | Fixed。計算式だけのページの上端は 141、大きいブロックも先頭でなければ次のページの先頭から、計算式 22 行は 1 列目に 1〜11 行目・2 列目に 12〜22 行目、と書かれた。entities の ReportPage（行なしのページは rowFrom = rowTo + 1）とも矛盾しない。 | なし |
| N6 | Minor | functional-spec.md > 未決の点・前提 | Fixed。見出しは「仮置きで書き上げた。ゲートで承認を求める」になり、A は期限つき（u8 の正解データを作る段階）、B は FR の文面で決めたと書かれた。 | なし |
| N7 | Minor | rules.md > BR61.1・BR65.3、functional-spec.md > 前提 | Fixed。範囲外の出荷No は u7 が判定して端の欄の誤りにし、u5 の invalid_input は unexpected にする。500 件の上限（出荷日の範囲には上限なし）と、納入書の 200 件超は invalid_input が書かれた。いずれも仮置きで、前提に記録されている。 | なし |
| N8 | Minor | rules.md > BR60.2、entities.md > HeaderItem、functional-spec.md > 契約の変更（C8） | Fixed。BR60.2 は GET の 2 操作に限り、画面の保存は BR61.3 の別の話と書かれた。HeaderItem は項目を持つ 7 つめの形になった。C8 の差分（printCriteria）は変更の案として記録され、承認後に contract-summary.md を更新する。「0～2」の字も旧システムの文にそろった。 | なし |

### New findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| M1 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/functional-spec.md > 前提・未確認（「区分が 1〜6 でないビンは、u3 が作らせない」の項） | 同じファイルの前提に、直す前の文が残っている。この項は、区分が 1〜6 でない使用中のビンが現れたときの警告の文を「仮に「未使用」と同じ形にする（BR62.3）」と言うが、BR62.3 と、その直上の前提（警告の対象の項の (c)）は、警告を出さない（偽の「未使用」の文を出さない）に直した。実装者がどちらに従うかで、画面の警告が変わる。 | この項の文を「現れたときは、旧システムと同じく警告を出さず、列・計・〔A〕〔B〕・判定にも入れない（BR62.3）」に直す。 |
| M2 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/rules.md > BR62.3（(2) 計量ビンマスタで未使用） | (2) の文は「ビン N（〈区分名〉）」と区分名を使う。未使用のビンで区分が 1〜6 でないものがあると、区分名が決まらない（u3 が作らせないので通常は現れない）。 | 区分が 1〜6 でない未使用ビンは、(2) でも警告を出さない、または区分名を省いた文にする、と 1 行で決める。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| rules.md の規則番号の確認 | 25 件（BR60.1〜BR66.3）。重複なし。他ユニットの範囲（BR1〜3・10〜16・20〜27・30〜36・40〜46・50〜55）と重ならない | 番号の混入なし |
| traceability.json の被覆 | AC6.1.1〜AC6.2.5 の 12 件がすべて OK。rules の全 25 件が被覆か reverse に載っている（BR60.3 は AC6.1.7 の被覆） | 被覆は妥当 |
| u2 の実装（src/calc/*.ts）との照合 | 戻りの文字の種類（固定桁か、丸めない文字か）、formatDecimal の桁（0〜4）・値の検査（40 文字・有効数字 28 桁）、丸めの向き（ROUND_HALF_UP）を確かめた | BR63.4 の分担（固定桁はそのまま、0〜4 桁は formatDecimal、m と骨材の計だけ u7）で、小数桁 4 のビンでも失敗しない。丸めない文字は 28 桁・40 文字の制限に入る |
| 旧システムとの照合（TanniryoCalc.Inji.cs ほか） | 桁（c・d・f・k・n・p・t・v・w が KETA、m・〔A〕〔B〕が KETA+1、差が差の桁）、「(練量m3)」を j と q に付けること | 設計と一致 |
| 直しで入った矛盾の確認 | BR60.2 と BR61.3、BR63.4 と行の一覧、BR64.1 と entities の ReportPage、BR62.3 と前提 | BR62.3 と前提の 1 項だけが食い違う（M1） |

### Summary

前回の N1〜N8 はすべて直った。表示の丸め直しは、u2 の実装に照らして失敗せず、旧システムの桁と合う。新しい指摘は、直したあとに前提に残った古い 1 文の矛盾（M1。Major）と、未使用ビンの区分名の細部（M2。Minor）で、Major は 1 件なので READY とする。M1 はゲートの前に 1 行直すとよい。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
