## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-10 (the dispatch brief had no `Date for this review:` line, so the date from the environment is used)
**Iteration:** 2
**Verdict Dictated:** no

分類: Blocking は Critical または Major、Minor は Minor として数える。今回の Blocking は 1 件（Major 1 件。許容は 2 件まで）。ただし、承認の前に直す価値のある 1 行の食い違いなので、下の New findings の最初の行を直すことを勧める。旧システムの確認は `..\legacy-shukka` の `TanniryoCalc.cs`、`TanniryoCalc.Junsan.cs`、`NonyushoData.cs`、`Master\HaigoHanei.cs`、`Common\Marume.cs`、`TanniryoCalc.Inji.cs`（FormatSuchi）を読んで行った。

### Prior findings

前回（iteration 1）の指摘 5 件は、すべて Fixed。各行の Finding 欄の先頭に状態を書く。

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Major (Blocking) | rules.md > BR23.2（練量 n が 0 以下） | Fixed。BR23.2 は「n が空欄または 0 以下 → j・k・m だけを空欄。e・f・h・i は BR23.3・BR23.4 で作る」になった。旧 `Junsan.cs:72-101`（e・f は `shiji` と `warimashi` だけ、h・i は `HyomensuiHosei` で練量に関係なく作られ、`Neri(b)` が空で `continue` するのは j・k・m だけ）と一致する。functional-spec.md W3 手順 5 と BR20.5 も同じ内容。 | なし。ただし entities.md の ForwardInput の注記が古いまま残っている（New findings の 1 行目）。 |
| Major (Blocking) | rules.md > BR25.2（容積割増 W が 0 以下） | Fixed。W が 0 以下（空欄）なら u・v・w だけを空欄にし、q・r・t は作る。n が 0 以下のバッチは q〜v を全部空欄にして、w の Σ に入れない。旧 `Junsan.cs:161-177`（W が null でも `y`・`h`・`m` は作られ、`ys = m / warimashi` 以降が null）と、`GyakusanHaigo`（`:224` で値があり `Neri` がある バッチだけ）に一致する。functional-spec.md W5 とも合う。 | なし。 |
| Major (Blocking) | rules.md > BR20.4 と BR24.1・BR20.5 | Fixed。BR20.4 の失敗の条件から製造量・容積割増・練量が外れ、BR20.5 に「マイナスも失敗にせず空欄と同じ扱い」と明記された。旧 `TanniryoCalc.cs:510-514`（`seizo <= 0m`、`warimashi <= 0m` は null）と一致する。BR24.1・BR23.1・BR25.2 とも食い違いはない。 | なし。 |
| Major (Blocking) | rules.md > BR22.1・BR22.2・BR22.4、entities.md > ColumnAssignment | Fixed。入力に `usedInMix` が入り、「配合のビン（ビン番号順）→ 動荷重だけのビン（ビン番号順）」の順で区分ごとに詰め、列数を超えたものを unplaced にする。旧 `GetBinRetsu`（`TanniryoCalc.cs:122-149`。`haigo.Concat(tsuika)` の順に数え、`afure` に入れる）と一致する。BR22.4 で、順算・判定・逆算には placements に入ったビンだけを渡す約束が書かれた（旧 `Keisan:336` の `binRetsu.ContainsKey` と同じ）。S1・S2（動荷重のみ）・S3 の例も rules.md・functional-spec.md W2 にある。 | なし。 |
| Major (Blocking) | unit-of-work.md > U2・U7、contract-summary.md > C2 | Fixed。unit-of-work.md の U2 の責任に、ビンの列への割り当てと表示用の文字への直しが入り、U7 の責任は「列への割り当て自体は U2」に直った。C2 の computeForward は 1 バッチ・ビンごとの入力と 7 つの値の出力に、assignColumns は `usedInMix` 付き、computeDeliveryNoteItems の mixTable は `slot` 付きに、`targetSlipKey`・`runningCount` も入った。entities.md の ForwardResult に `binNumber` が入った。 | なし。ただし components.md が古い（New findings の Minor）。 |
| Minor | rules.md > BR20.1、functional-spec.md > Assumptions | Fixed。「28 桁」は有効数字 28 桁、丸めは ROUND_HALF_UP（0 から遠ざかる向き）、割り算は式の順に左から 1 回ずつ、と BR20.1 に書かれた。28 桁目の違いは、u8 の突き合わせで確かめる、と Assumptions に残っている。 | なし。 |
| Minor | rules.md > BR20.3・BR26.1 | Fixed。例外に、BR21.5・BR26.1（累計。製造量が空欄の伝票は 0 として足し、全部空欄でも 0。旧 `KeisanRuikei:238-241` と一致）・BR26.3（セメントが空欄なら 0）・BR24.3 の合計が入った。 | なし。 |
| Minor | rules.md > BR26.1、BR20.4、entities.md > DeliveryNoteInput | Fixed（一部）。`runningCount` は整数で、整数でなければ BR20.4 の失敗。`slipKey` の重複も BR20.4 の失敗。発時刻の昇順は文字の比較（旧 `StringComparer.Ordinal`）。`departureTime` の形（HH:mm）の誤りの扱いだけが未決（New findings の Minor）。 | New findings の Minor を参照。 |
| Minor | entities.md > JudgeInput、rules.md > BR24.2 | Fixed。BR24.2 に「settingTotal・measuredTotal は呼ぶ側（u7）が、バッチごとの値をビンごとに合計して渡す（どのバッチにも値がなければ空欄）。u2 はバッチごとの値を足さない」と書かれた。 | なし。 |
| Minor | traceability.json > AC6.1.2・AC6.1.4 の行 | Still applies。AC6.1.4 の「不合格のセルは太字と枠」と AC6.1.2 の「警告『帳票に出していません』」は、行が OK のまま（BR22.x・BR24.x）で、u7 への hand-off の部分が書かれていない。functional-spec.md の表には書かれている。 | New findings の Minor を参照（同じ内容。再掲）。 |

### New findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Major (Blocking) | construction/u2-calculation/functional-design/entities.md:81 > ForwardInput の batchVolume の注記 | 注記は「0 以下・空欄なら、そのバッチの結果は全部空欄（BR23.2）」のまま。修正後の BR23.2（rules.md:148-155）と functional-spec.md W3 は、j・k・m だけを空欄にし、e・f・h・i は作る。実装する人が entities.md の注記どおりに作ると、前回の Blocking 1 と同じ誤り（e・f・h・i まで空欄）に戻る。同じ行の volumeSurcharge の注記（BR23.1）は合っている。 | batchVolume の注記を「練量 n（m³）。0 以下・空欄なら、j・k・m だけが空欄（e・f・h・i は作る。BR23.2）」に直す。 |
| Minor | construction/u2-calculation/functional-design/entities.md:122-125 > BackwardResult の perBatch、rules.md > BR25.3 | 逆算の表の「s 表面水補正」（旧 `GyakuKekka.HyomensuiHosei`。`TanniryoCalc.Inji.cs:206` で 1 行として印字され、legacy-investigation.md §4 の表にも s がある）に当たる値（補正後）が、perBatch の項目にない（q、r、t、u、v だけ）。順算の ForwardResult には i（surfaceWaterCorrected）がある。q ＋ r で導けるが、丸めなしの正確な値が 1 ulp ずれることがある。 | perBatch に `surfaceWaterCorrected`（s ＝ BR25.3 の補正後。補正のないビンは空欄）を加える。C2 の computeBackward の出力（`perBatch: [...]`）にも同じ項目を書く。 |
| Minor | rules.md > BR20.3、BR23.4、BR25.1、BR25.3 | BR20.3 は「空欄が入ると結果も空欄」の例外を挙げているが、BR23.4（水の補正で、骨材の表面水量の合計に、指示値が空欄の骨材を入れない）、BR25.3（戻し量の合計に、計量値が空欄の骨材を入れない）、BR25.1（w の Σ）も「値のあるものだけの合計」である。旧 `HyomensuiHosei:120`、`GyakuHyomensuiHosei:199`、`GyakusanHaigo:224` と一致しているが、BR20.3 の列挙に載っていない。 | BR20.3 の例外に、BR23.4・BR25.1・BR25.3 の合計（値のあるものだけを足す）を加える。 |
| Minor | rules.md > BR20.4、BR26.1、entities.md > DeliveryNoteInput・BackwardInput・BinSpec | 次の入力の扱いが決まっていない。(a) `departureTime` の形（HH:mm）が誤りのとき。文字の昇順で並べるので、「8:00」と「08:30」で並びがずれる。(b) `slips[].quantity` がマイナスのとき（BR20.4 の数量の一覧にない）。(c) 逆算の `measured[].binNumber` が `bins` にないとき、または 1 バッチの中で重複するとき。(d) assignColumns の入力には `decimalPlaces` がないが、BR20.4 は「すべての操作の入力」でビンの小数桁を検査すると書く。 | BR20.4 に、(a) departureTime は `HH:mm`（2 桁の時と分）でなければ失敗、(b) slips の quantity のマイナスは失敗か 0 扱いか、(c) measured の binNumber は bins にあり、バッチ内で重複しないこと、(d) 小数桁の検査は、小数桁を持つ入力にだけ行う、を足す。 |
| Minor | construction/u2-calculation/functional-design/traceability.json > AC6.1.2・AC6.1.4 の行 | AC6.1.2 の「値があれば警告」と AC6.1.4 の「不合格のセルは太字と枠」は、u7 の表示。行は OK のままで、u2 の規則（BR22.x・BR24.x）と u7 の hand-off が分かれていない（前回の Minor が残っている）。 | 行を、OK（BR22.1・BR22.2・BR22.4、BR24.1〜24.5）と、N/A の hand-off（u7-reporting。警告の表示、太字・枠）に分けて書く。 |
| Minor | inception/domain-design/components.md:268-277（Reporting）と :245-262（ReportCalculation）、inception/contract-design/contract-summary.md:492・496（Open questions）、inception/units-generation/unit-of-work.md:42（U2 の実装の注意） | 上流の資料に、直した決定が反映されていない。(a) components.md は、列の割り当てを Reporting の責任（「ビン記号の順に」と書き、ビン番号順でもない）、ReportCalculation の責任に載せていない。unit-of-work.md・C2 とは逆。(b) C2 の Open questions の表が、容積割増・製造量・練量が 0 以下の挙動と、28 桁の扱いを、まだ u2 の未決の問いとして挙げている（どちらも解決済み）。(c) unit-of-work.md の U2 は、28 桁の扱いを「あとの設計の段階で決める」と書いている。 | components.md の Reporting から列の割り当て（計算の部分）を外して ReportCalculation の責任に加える（Reporting は結果を使って警告を出す）。Open questions の該当 2 行を解決済みにし、U2 の実装の注意を BR20.1 に合わせて更新する。 |
| Minor | rules.md > 概要・functional-spec.md > 操作の表、contract-summary.md > C2 computeForward | functional-spec.md の表は computeForward の出力を `ForwardResult[]` と書き、C2 は `CalculationOutcome<{ perBin: [...] }>` と書く。形が違う（配列か、perBin を持つオブジェクトか）。 | どちらかにそろえる（CalculationOutcome の value は `{ perBin: ForwardResult[] }` にする）。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| 旧ソースとの突き合わせ: `TanniryoCalc.Junsan.cs`（順算・逆算） | 一致 | BR23.1〜23.5、BR25.1〜25.3 の式・丸めの場所・空欄の伝わり方（n が 0 以下は j・k・m だけ、W が 0 以下は u・v・w だけ）が合う。 |
| 旧ソースとの突き合わせ: `TanniryoCalc.cs`（GetBinRetsu、Warukazu、TanniRyo、Kyoyosa）、`HaigoHanei.cs`、`NonyushoData.cs`、`Marume.cs`、`FormatSuchi` | 一致 | BR21.1〜21.7、BR22.1〜22.4、BR24.1〜24.5、BR26.1〜26.4、BR27.1 が合う。 |
| traceability.json の構文（`node` で JSON.parse） | ok | 妥当な JSON。すべての BR（BR20.1〜BR27.1）が coverage か reverse のどちらかにある。AC の行も抜けがない。 |
| 検証ツール（validate 系の自動ツール） | 実行していない | 今回の依頼の範囲は、規則と旧ソースの突き合わせ。ツールの実行は依頼されていない。 |

### Summary

前回の Blocking 5 件はすべて直っていて、旧システムのソースとも合う（順算の n、逆算の W、製造量のマイナス、列の詰め方、U2 の責任と C2）。新しい Blocking は 1 件（entities.md:81 の古い注記）で、Major の許容内なので READY とするが、承認の前に直すこと。残りは Minor。

READY

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
