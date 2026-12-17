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
| N1 | Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/rules.md > BR63.4（表の桁。m・〔A〕・〔B〕は KETA ＋ 1、すべて u2 の formatDecimal で丸め直す）と BR60.4 | u3 は計量値の小数桁を 0〜4 まで登録させる（src/server/master/validateMasterInput.ts）。BR63.4 は m・〔A〕・〔B〕を「KETA ＋ 1」桁で formatDecimal に渡すと決めている。しかし u2 の formatDecimal は桁が 0〜4 でないと失敗を返す（src/calc/formatDecimal.ts の DIGITS_MESSAGE）。小数桁 4 のビンが 1 つでも帳票に入ると、KETA ＋ 1 ＝ 5 で失敗し、BR60.4 により、条件に合う全伝票の帳票が invalid_input で作れなくなる。u2 の settingUnitQuantity と骨材の計（aggregates の a・b）は丸めない値で返るので、u7 が自分で丸め直す必要があり、避けられない。サンプルの桁が小さいと u8 の突き合わせでは見つからない。また、contract-summary の C2 は formatDecimal の出力を string としているが、実装は CalculationOutcome\<string\> を返す。これも設計に書かれていない。 | 5 桁の扱いを決めて書く。案は、(a) u2 の formatDecimal の桁を 0〜5 に広げる（u2 の規則・テストの変更。承認を取る）、(b) u7 が KETA ＋ 1 の桁だけ自前の 10 進の丸め（0 から遠ざかる向き）で出す、(c) judge が返す per-bin の a・b は丸め済みなので再丸めを省き、残りを (a) か (b) で補う。決めたうえで、formatDecimal の戻りが Outcome であること、失敗したら BR60.4 に落ちることも書く。桁 4 のビンの帳票を、テストの対象に明記する。 |
| N2 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/entities.md > ReportRow.subLabel と rules.md > BR63.4（見出しの右の練量） | subLabel は「容量変更（j）の行だけ「(2.00m3)」」と書かれているが、旧システムは逆算の q 容量変更の行にも同じ「(練量m3)」を付ける（legacy TanniryoCalc.Inji.cs の AddGyakusan。AddBatch の isNeri が true）。仕様どおりに作ると、q の行の見出しが旧システムと食い違う。「旧システムの文と並びのとおり」という主張（BR63.5）と、全件の突き合わせ（FR9.3）の前提が崩れる。 | subLabel の説明と BR63.4 を、j と q の両方の行に練量を付ける、に直す。行の一覧の表（functional-spec.md）の q の行にも、右に「(練量m3)」を足す。 |
| N3 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/rules.md > BR62.3 と BR62.1 | 警告の対象が旧システムと違う。(1) 旧システムの「区分の列に入りきらない」警告は、配合で使うビンがあふれた場合も、動荷重の値がなくても出す（legacy MakeKeikoku が AfureBinNo を絞らない）。仕様は動荷重の明細にあるビンだけ。AC6.1.2 は「値があれば」なので仕様のほうが要件に沿うが、差であることが書かれていない。(2) 区分が 1〜6 でない使用中のビンは、旧システムでは警告が出ない。仕様は「未使用」の文を出す（実際は未使用ではない）。(3) 旧システムは (1) をあふれた順に出すが、仕様は小さい順。 | 差を意図した判断として、functional-spec.md の前提に 1 行ずつ書く。(2) は嘘の文を避け、警告を出さないか、別の文にする。(3) は、小さい順でよいと明記する。 |
| N4 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/rules.md > BR61.2 と functional-spec.md > 前提・未確認（出荷No の範囲指定） | 「旧システムは、伝票のキーの文字の順で並べたので、伝票No が 100 以上のときだけ順が違いうる [assumption]」は事実と違う。旧システムの並びは ORDER BY SHUKKA_BI, SHUKKA_NO, EDABAN, RUIKEI_DAISU（INTEGER 列。数値の順）で、新システム（u5 findSlips の ORDER BY）と同じ。違いは出荷No の絞り込み（旧は文字の前方比較、新は 3 つ組の数値の範囲）だけ。誤った前提が、読む人に、存在しない差を信じさせる。 | 並びの差の記述を消し、絞り込みの差（伝票No が 100 以上のときの文字比較と数値比較）だけを残す。 |
| N5 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/rules.md > BR64.1（計算式の置き場）と BR64.1 のブロックの置き方 | (1) 旧システムは、計算式だけのページの上端を列見出しの上端（紙の上から 141）に置く（TanniryoLayout.MakeShiki の pageTop は midashiRect.Top）。仕様は「表の領域の上端から」で、領域の上端を 171 と定義しているので、30 食い違う。ページ数は変わらない。(2) 旧システムは、ページの先頭でなくて入りきらないブロックを、1 ページより大きくても、まず次のページの先頭へ送る。仕様の「1 ページに入らないほど大きいブロックだけは、ページの下端まで置いて次に続ける」は、現在位置から続けるとも読める。実際に届くのはバッチ 89 以上で、現実的でない。(3) 計算式 22 行の 2 列の並べ方（1 列目に 1〜11 行目、2 列目に 12〜22 行目）が書かれていない。 | (1) は 141（列見出しの上端）と書くか、171 と決めて差として記録する。(2) 大きいブロックも、先頭でなければ次のページの先頭から始めると書く。(3) 並べ方を 1 文で書く。 |
| N6 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/functional-spec.md > 利用者の判断が要る点 と 前提・未確認（「つづき」） | 見出しは「判断が本当に要る点は、なかった」だが、すぐ下で A（レイアウトの厳密さ。requirements.md の Open question 4 は未解決のまま）を仮置きで決めている。前提・未確認の「つづき」の項は「確認する」と書くだけで、誰がいつ確認するかがない。評価は次のとおり。A の推奨（数値・行・列・ページの分けは厳密、文字の幅と mm の位置は近似）は妥当。旧システムの文字の幅の見積りは、フォントの大きさを変えるだけで、行数・ページの分けには影響しない（TanniryoLayout.Keisan。縮小は行数だけで決まる）。ただし旧アプリの印刷結果が未入手で、位置の一致は検証できない。B の「つづき」は、FR の「2 ページ以上になる伝票で 2 ページ目以降」が伝票の中の意味を決めているので、尋ねる必要はない。 | 見出しの文を「A を仮置きで決めた。ゲートで承認を求める」に直す。B は「FR の文面により、伝票の中の 2 ページ目以降とする」と書き、「確認する」を消す。A は、位置の突き合わせは旧アプリの印刷結果が手に入ってから、と期限つきで残す。 |
| N7 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/rules.md > BR61.1（範囲外の番号は同じ field の誤り）と BR65.3 / src/calc/validate.ts の LIMITS | (1) u5 の findSlips が返す invalid_input には field がない（src/server/slip/reference.ts）。BR61.1 は「同じ field の誤りにする」と書くが、開始・終了のどちらかを u7 が知る手段が書かれていない。(2) u2 の納入書の計算は slips を 200 件までしか受けない（LIMITS.slips）が、同じ予定の伝票は伝票No の上限 999 まで増える。超えると BR60.4 で納入書が作れない。(3) 帳票の GET は、出荷日の範囲に上限がなく、伝票の件数・ページ数の上限が書かれていない。 | (1) 範囲外の判定を u7 が自分で行うか、どちらの欄に付けるかを決めて書く。(2) 上限を超えるときの動きを書く（実際には起きないという前提でも、その旨を前提に書く）。(3) 件数の上限か、上限を置かないと決めた理由を書く。 |
| N8 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/functional-design/rules.md > BR60.2 と BR61.3、functional-spec.md > 提供する操作（printCriteria）、entities.md > SlipSheet.header | (1) BR60.2 は「u7 のすべての操作は読むだけ」「ほかのユニットの値を変えない」と言うが、BR61.3 は S-5 の「プレビュー」が u3 の設定を保存する。GET に限ると読み取れるが、文が矛盾して見える。(2) printCriteria の追加は、frozen の C8（contract-summary）の変更になるが、承認の道筋がない。省略時は true なので、u8 の呼び出しは壊れない。(3) HeaderItem[] は、項目の形がなく、entities の「6 つの形」に入っていない。(4) 旧システムの差の桁の誤りの文は「0～2」（全角の～）だが、BR61.1 は「0〜2」。「旧システムの文に合わせる」と書いているので、字が違う。 | (1) BR60.2 の applies_to を GET の 2 操作に限り、画面の保存は BR61.3 の別の話と書く。(2) C8 の差分として、ゲートで承認を求める旨を書く。(3) HeaderItem の項目（名前・行・左右の割合・値）を entities に足す。(4) 文字を旧システムのものにそろえるか、u3 の文に合わせるかを決める。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| rules.md の yaml ブロックの解析（node の yaml） | OK。規則 25 件（BR60.1〜BR66.3）。id の重複なし | 規則番号は BR60〜BR66 で、他ユニットの範囲（BR1〜3・10〜16・20〜27・30〜36・40〜46・50〜55）と重ならず、他ユニットの番号の混入もない |
| entities.md の yaml ブロックの解析 | OK。エンティティ 6 件 | 構造は読める。HeaderItem だけ未定義（N8） |
| traceability.json の被覆 | AC6.1.1〜AC6.1.7・AC6.2.1〜AC6.2.5 の 12 件がすべて OK。BR60.3 を含む全 25 規則が、被覆か reverse のどちらかに載っている | 被覆は妥当。AC6.1.7 の「10 秒」の測り方（サーバーの応答か、ブラウザの表示まで）は未定だが、規則の根拠（読み出しを 1 回ずつ）は確かめた |
| 旧システムとの照合（TanniryoLayout.cs・TanniryoPrint*.cs・TanniryoCalc*.cs・NonyushoData.cs・FrmTanniryoJoken.cs・TanniryoJokenCheck.cs） | 次は一致。A4 827×1169、余白 40・35、タイトル帯 36、ヘッダー 4×16＋6、列見出し 30、表の領域 171〜1134（空き 963）、行高 13.5、縮小の下限 0.8、計算式の高さ 14＋11×11＝135、表の下に 8 空けて入らなければ次のページ、バッチ 3 つまで 1 ページ・4 つ以上で計算式が次のページ、行数 8＋15×バッチ数（＋基準 1）、計算式 22 行の文面、警告 3 種の文面と種類の順、ヘッダーの 12 項目と位置、納入書の配合表（配合のビンだけ）・累計・記号・各比、不合格の太字と枠 | 数値の規則は旧コードのとおり。差は N2・N3・N5 に挙げた |
| u2・u3・u4・u5・u6 の実装との照合 | assignColumns・computeForward・judge・computeBackward・computeDeliveryNoteItems の入力の形、基準 6 つの区分の割り当て（1〜6）、C3・C4・C5・C6 の口、/reports/delivery-note?shipDate=…の経路（u5 の deliveryNoteTarget）、GET の report-criteria が一般にも開いていること、PUT が管理者だけであること、メニューの「単位量計量印字記録」は一致 | u7 が計算しないという主張は、桁の丸め直し（N1）以外は u2 の実装で成り立つ |

### Summary

数値の規則（ページ分けの 963・13.5・0.8・135、列の割り当て、警告の文面と順、納入書の配合表と累計）は旧コードと契約に合い、規則番号・yaml・被覆も整っている。ただし、表示の丸め直しで KETA＋1 を u2 の formatDecimal（桁は 4 まで）に渡す設計は、小数桁 4 のビンがあると帳票全体が失敗する欠陥で、先に直す必要がある（N1）。ほかに、q 行の「(練量m3)」の抜け（N2）と、軽い差・記述の誤り（N3〜N8）がある。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
