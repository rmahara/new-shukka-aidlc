# 業務の規則 — u2-calculation

元になった資料: `stories.md`（US2.2・US6.1・US6.2）、`legacy-investigation.md` §3.2〜§3.7・§4.4・§5.5、`contract-summary.md`（C2）、`functional-design-questions.md`（Q1・Q2）。

式は、旧システムの調査メモのとおり。KETA は、そのビンの小数桁（0〜4）。W は容積割増、n は練量。

```yaml
rules:
  - id: BR20.1
    statement: 数値は、すべて 10 進数で扱い、割り算の精度は 28 桁にする。2 進の小数（浮動小数点）は使わない。
    category: calculation
    applies_to: すべての計算
    trigger: 計算の実行
    logic: 「28 桁」は、有効数字 28 桁（小数点以下の桁数ではない）。10 進の計算の部品は、精度（有効数字）28 桁、丸めは「0 から遠ざかる向き」（ROUND_HALF_UP）に設定し、割り算は、式に書いた順（左から）に 1 回ずつ行う。丸めの行（BR20.2 の表）以外は丸めず、28 桁のまま持つ（足し算・引き算・掛け算は、桁が足りる限り正確）。最後に、表示の桁で丸め直す（BR27.1）。入力の数値は、文字（10 進の文字）で受け取り、2 進の数に変えない。
    violation: 該当なし
    source: NFR1、Q1（A）
  - id: BR20.2
    statement: 四捨五入は「0 から遠ざかる向き」で、決められた場所だけで丸める。
    category: calculation
    applies_to: すべての計算
    trigger: 丸めの場所の計算
    logic: "丸めの場所（桁）: 配合表単位量への反映（KETA）、順算の丸め f・設定値 k（KETA）、〔A〕〔B〕（KETA+1）、差（差の桁 0〜2）、逆算の t・v・w（KETA）、納入書の水セメント比・水結合材比（1）。それ以外は丸めない。負の数も、絶対値の大きい側へ丸める。"
    violation: 該当なし
    source: NFR1、legacy-investigation.md §3.2
  - id: BR20.3
    statement: 空欄（null）と 0 を区別する。空欄が入ると、その値を使う結果も空欄になる。ただし、表面水率の空欄は 0 として扱う。
    category: calculation
    applies_to: すべての計算
    trigger: 計算の実行
    logic: 空欄が入った式の結果は空欄（BR21.5・BR26.1・BR26.3・BR24.3 に書いた「合計」と、BR23.4・BR25.1・BR25.3 の骨材の合計・戻し量・加重平均の合計 Σ は除く。これらは、値のあるものだけを足す）。合計は、値のあるものだけの合計（どれも空欄なら空欄）。ただし次は、空欄を 0 として足す: BR21.5（単位量の合計）、BR26.1（累計。製造量が空欄の伝票は 0 として足す。このため、全部空欄でも累計は 0）。BR26.3 のセメントが空欄のとき（水結合材比）。−0 は 0 に直す。
    violation: 該当なし
    source: NFR1、C2 の rules、legacy-investigation.md §3.5・§3.6
  - id: BR20.4
    statement: 入力に誤り（あり得ない値）があるときは、その計算全体を失敗にして、数値を返さない。
    category: validation
    applies_to: すべての操作の入力
    trigger: 計算の始め
    logic: IF ビンの小数桁が 0〜4 の整数でない、区分が 1〜6 でない、ビン番号が重複、比率が 0〜100 の外、数量（単位量・設定値の合計・計量値の合計・計量値・指示値・表面水率）がマイナス、差の桁が 0〜2 の整数でない、基準がマイナス、伝票の識別子（slipKey）が重複、累計台数（runningCount）が整数でない、伝票の製造量がマイナス、発時刻が `HH:mm` の形でない（空欄は可）、逆算の計量値のビン番号が bins にない・同じバッチ内で重複、assignColumns のビンに区分がない THEN 失敗にする（CalculationOutcome.ok = false。誤りの場所を field に、直し方を message に書いた Problem を、すべて集めて返す）。
    violation: ok = false と problems（誤りの一覧）。数値は返さない。
    source: Q2（A）、C2
  - id: BR20.5
    statement: 容積割増・練量・製造量が 0 以下（または空欄）のときは、失敗にせず、該当する結果を空欄にする（旧システムと同じ）。
    category: calculation
    applies_to: 順算・判定・逆算
    trigger: 計算の始め
    logic: BR23.1、BR23.2、BR24.1、BR25.2 に従う。容積割増・練量・製造量は、マイナスの値も、失敗にせず、空欄と同じ扱いにする（BR20.4 の失敗の条件に入れない）。
    violation: 空欄の結果（ok = true）
    source: legacy-investigation.md §3.5・§3.6・§5.5-7
  - id: BR20.6
    statement: 入力の並びを変えても、結果は同じになる。
    category: constraint
    applies_to: すべての操作
    trigger: 計算の実行
    logic: ビンは、ビン番号で決まる順に扱う（入力の並びには依存しない）。伝票の並びは、BR26.1 の規則で決める。
    violation: 該当なし
    source: C2 の rules

  - id: BR21.1
    statement: 全ビンの単位量が空欄のときは、エラーにせず、全ビンの配合表単位量を空欄にする。
    category: calculation
    applies_to: reflectMixUnitQuantities
    trigger: 反映
    logic: IF 入力の全ビンの unitQuantity が空欄 THEN すべての tableUnitQuantity を空欄にして返す（比率は見ない）。
    violation: なし
    source: AC2.2.4、legacy-investigation.md §3.3-1
  - id: BR21.2
    statement: 区分の中に比率が 1 つもないときは、入力した単位量を、そのまま配合表単位量にする。
    category: calculation
    applies_to: reflectMixUnitQuantities
    trigger: 反映（区分ごと。区分番号順）
    logic: IF その区分の全ビンの ratio が空欄 THEN 各ビンの tableUnitQuantity ＝ unitQuantity（丸めない）。
    violation: なし
    source: legacy-investigation.md §3.3-2-1
  - id: BR21.3
    statement: 区分に比率があって、単位量が全部空欄のときは、その区分の全ビンを空欄にする（比率の合計は見ない）。
    category: calculation
    applies_to: reflectMixUnitQuantities
    trigger: 反映（区分ごと）
    logic: IF 比率のあるビンがあり、かつ、その区分の全ビンの unitQuantity が空欄 THEN その区分の全ビンの tableUnitQuantity を空欄にする。
    violation: なし
    source: AC2.2.4、legacy-investigation.md §3.3-2-2
  - id: BR21.4
    statement: 区分内の比率の合計は、ちょうど 100 でなければならない。
    category: validation
    applies_to: reflectMixUnitQuantities
    trigger: 反映（区分ごと）
    logic: 合計 ＝ 比率が入っているビンの合計（空欄は 0）。10 進の厳密な比較（33.3＋33.3＋33.4 ＝ 100 は通る）。IF 合計 ≠ 100 THEN 失敗にする。
    violation: Problem（field ＝ 区分、message ＝ 「〈区分名〉の比率の合計が 100 になっていません（合計 N）。比率を直してください。」）。複数の区分が誤りなら、すべて集める。
    source: AC2.2.3、legacy-investigation.md §3.3-2-3
  - id: BR21.5
    statement: 配分の元になる合計は、その区分の全ビンの単位量の合計とする（比率のないビンに入れた値も含む）。
    category: calculation
    applies_to: reflectMixUnitQuantities
    trigger: 反映（区分ごと）
    logic: 合計 gokei ＝ その区分の全ビンの unitQuantity の合計（空欄は 0 として足す）。
    violation: なし
    source: legacy-investigation.md §3.3-2-4
  - id: BR21.6
    statement: 比率のあるビンは、ビン番号順に配分する。最後の比率ビンは、丸めず「合計 − 割当済み」にする。
    category: calculation
    applies_to: reflectMixUnitQuantities
    trigger: 反映（区分ごと）
    logic: 最後以外 ＝ Round(gokei × ratio ÷ 100, そのビンの KETA)。最後の比率ビン ＝ gokei − これまでの割当の合計（丸めない。ビンの桁より小数が多くなることがある）。
    violation: なし
    source: AC2.2.2、legacy-investigation.md §3.3-2-5（例: 843 を 40/35/25 → 337、295、211）
  - id: BR21.7
    statement: 比率のあるビンがある区分では、比率のないビンの配合表単位量は空欄にする（旧システムと同じ）。
    category: calculation
    applies_to: reflectMixUnitQuantities
    trigger: 反映（区分ごと）
    logic: IF その区分に比率のあるビンがあり、かつ、このビンの ratio が空欄 THEN tableUnitQuantity を空欄にする。
    violation: なし
    source: AC2.2.4、legacy-investigation.md §3.3-2-6、§5.1 Q3

  - id: BR22.1
    statement: ビンは、区分ごとの列の範囲の中で、ビン番号の小さい順に ①②③ へ詰める。
    category: calculation
    applies_to: assignColumns
    trigger: 帳票・納入書の列の割り当て
    logic: 列の数は、セメント 1、混和材 2、水 1、細骨材 3、粗骨材 3、混和剤 3。入力のビンは、usedInMix（配合表単位量があるビンなら true）を持つ。まず usedInMix が true のビンを、次に false のビン（配合にないのに、動荷重に値があるビン）を、それぞれビン番号の小さい順に並べ、この順で、区分ごとに先頭から ①②③ へ入れる。例: 細骨材が S1 と S3 の配合（S2 は動荷重だけ）なら 細骨材① ＝ S1、細骨材② ＝ S3、細骨材③ ＝ S2。使用を外したビン、マスタにないビン、区分が 1〜6 でないビンは、呼ぶ側が渡さない（旧システムは列に入れず、警告だけを出す。BR22.4）。
    violation: なし
    source: AC6.1.2、legacy-investigation.md §3.4
  - id: BR22.2
    statement: 区分の列数を超えるビンは、列に入れず、unplaced として返す。
    category: calculation
    applies_to: assignColumns
    trigger: 列の割り当て
    logic: IF その区分で、BR22.1 の並びの順に数えて列数を超える THEN placements に入れず、unplaced に reason ＝ 「列数を超えています」で入れる。呼ぶ側が、警告（「帳票に出していません」）に使う。
    violation: なし（失敗にしない）
    source: AC6.1.2、legacy-investigation.md §3.4・§4.3
  - id: BR22.4
    statement: 呼ぶ側（u7）は、placements に入ったビンだけを、順算・判定・逆算に渡す。列に入らないビンは、計・〔A〕〔B〕に入らない。
    category: policy
    applies_to: assignColumns の使い方
    trigger: 帳票の計算
    logic: 順算・判定・逆算の入力の bins は、assignColumns の placements に入ったビンに限る。unplaced のビン、使用を外したビン、マスタにないビン、区分が 1〜6 でないビンは、渡さない（値があれば、呼ぶ側が警告に出す）。
    violation: なし（呼ぶ側の約束。u2 は、渡されたビンだけを計算する）
    source: AC6.1.2、legacy-investigation.md §3.4・§4.3
  - id: BR22.3
    statement: 区分 4・5（骨材）には、列とは別に「計」の行がある。
    category: policy
    applies_to: assignColumns、judge
    trigger: 計の行の扱い
    logic: 計の行は、区分 4 が細骨材計、区分 5 が粗骨材計。値は、BR24.3 で作る。
    violation: なし
    source: legacy-investigation.md §3.4

  - id: BR23.1
    statement: 容積割増が 0 以下（または空欄）のときは、順算の結果は、全部空欄にする。
    category: calculation
    applies_to: computeForward
    trigger: 順算の始め
    logic: IF W が空欄、または 0 以下 THEN 全ビンの全結果（e〜m）を空欄にして返す（ok ＝ true。e・f が空欄なので、あとの値も作れない）。
    violation: 空欄の結果
    source: legacy-investigation.md §3.5、§5.5-7
  - id: BR23.2
    statement: 練量が 0 以下（または空欄）のバッチは、練量に頼る結果（容量変更・設定値・設定値単位量）だけを空欄にする。
    category: calculation
    applies_to: computeForward
    trigger: 順算（バッチごと）
    logic: IF n が空欄、または 0 以下 THEN j・k・m を空欄にする。e・f・h・i は、練量に頼らないので、BR23.3・BR23.4 のとおり作る（W が正のとき）。
    violation: 一部が空欄の結果（ok ＝ true）
    source: legacy-investigation.md §3.5
  - id: BR23.3
    statement: 容積保証と丸め。出荷指示配合値が空欄のビンは、そのビンの結果をすべて空欄にする。
    category: calculation
    applies_to: computeForward
    trigger: 順算（ビンごと）
    logic: s ＝ 指示値。e ＝ s × W（丸めない）。f ＝ Round(s × W, KETA)。IF s が空欄 THEN e〜m をすべて空欄にする。
    violation: なし
    source: AC6.1.3（指示値 173.0、W 1.015、桁 1 → f ＝ 175.6）、legacy-investigation.md §3.5-1〜3
  - id: BR23.4
    statement: 表面水の補正。骨材は表面水率の分を足し、水は、骨材の表面水量の合計を引く。
    category: calculation
    applies_to: computeForward
    trigger: 順算（バッチごと）
    logic: g ＝ 表面水率（空欄は 0）。骨材（区分 4・5）: i ＝ f × (1 ＋ g ÷ 100)、表面水量 ＝ f × g ÷ 100（このバッチの骨材の表面水量を合計する）。水（区分 3）: i ＝ f − 骨材の表面水量の合計。セメント・混和材・混和剤は補正なし（i は空欄）。補正値 h ＝ i − f（補正のあるビンだけ）。
    violation: なし
    source: AC6.1.3、legacy-investigation.md §3.5-4
  - id: BR23.5
    statement: 容量変更・設定値・設定値単位量。
    category: calculation
    applies_to: computeForward
    trigger: 順算（ビンごと）
    logic: j ＝ (i があれば i、なければ f) × n（丸めない）。k ＝ Round(j, KETA)。m ＝ k ÷ n ÷ W（丸めない。表示の桁は呼ぶ側が KETA+1 にする）。
    violation: なし
    source: AC6.1.3、legacy-investigation.md §3.5-5〜7

  - id: BR24.1
    statement: 〔A〕〔B〕の割る数は「製造量 × 容積割増」。どちらかが 0 以下（または空欄）なら、〔A〕〔B〕は空欄にする。
    category: calculation
    applies_to: judge
    trigger: 判定の始め
    logic: 割る数 ＝ quantity × W。IF quantity または W が空欄、または 0 以下 THEN すべてのビン・計の a・b・差・合否を空欄にする（ok ＝ true）。製造量は、伝票の製造量（練量の合計ではない）。
    violation: 空欄の結果
    source: AC6.1.4、legacy-investigation.md §3.6
  - id: BR24.2
    statement: ビンごとの〔A〕〔B〕は、合計を割る数で割り、KETA+1 桁に丸める。
    category: calculation
    applies_to: judge
    trigger: 判定（ビンごと）
    logic: a ＝ Round(settingTotal ÷ 割る数, KETA + 1)。b ＝ Round(measuredTotal ÷ 割る数, KETA + 1)。合計が空欄なら、a または b は空欄。settingTotal・measuredTotal は、呼ぶ側（u7）が、バッチごとの設定値・計量値を、ビンごとに合計して渡す（どのバッチにも値がないビンは空欄）。u2 は、バッチごとの値を足さない。
    violation: なし
    source: AC6.1.4、legacy-investigation.md §3.6
  - id: BR24.3
    statement: 細骨材計・粗骨材計の〔A〕〔B〕は、丸めた後の各骨材のビンの値の合計にする。
    category: calculation
    applies_to: judge
    trigger: 判定（区分 4・5）
    logic: 計の a ＝ 区分内の各ビンの a（丸めた値）の合計（空欄は足さない。全部空欄なら空欄）。b も同じ。
    violation: なし
    source: legacy-investigation.md §3.6、§5.5-6
  - id: BR24.4
    statement: 差（%）は、セメント・混和材・水・混和剤のビン個別と、細骨材計・粗骨材計だけで計算する。
    category: calculation
    applies_to: judge
    trigger: 判定
    logic: 差 ＝ Round((b − a) ÷ a × 100, 差の桁)。IF a が空欄または 0、または b が空欄 THEN 差は空欄。骨材のビン個別の差は、計算しない（空欄）。−0 は 0 に直す。
    violation: なし
    source: AC6.1.4、legacy-investigation.md §3.6
  - id: BR24.5
    statement: 合否は、丸めた後の差が、基準の ±範囲に入っていれば合格（境界は合格）。
    category: calculation
    applies_to: judge
    trigger: 判定
    logic: k ＝ その区分の基準（criteria.thresholds。未指定は 0）。IF 差が空欄 THEN 判定なし（passed は空欄）。ELSE passed ＝ (−k ≤ 差 ≤ +k)。k が 0 のときは、差が 0 のときだけ合格（判定なしにはしない）。計の行の区分は 4 または 5。
    violation: なし
    source: AC6.1.4、legacy-investigation.md §3.6、§5.1 Q11

  - id: BR25.1
    statement: 逆算は、バッチごとに計量値から配合値を戻し、バッチを練量で加重して平均する。
    category: calculation
    applies_to: computeBackward
    trigger: 逆算
    logic: 各バッチ・各ビン（計量値があるもの）: q ＝ 計量値 ÷ 練量（丸めない）。BR25.3 の補正のあと、t ＝ Round(補正後（なければ q）, KETA)。u ＝ t ÷ W（丸めない）。v ＝ Round(u, KETA)。最後に、ビンごと w ＝ Round(Σ(v × 練量) ÷ Σ練量, KETA)（値のあるバッチだけ）。
    violation: なし
    source: AC6.1.5、legacy-investigation.md §3.7
  - id: BR25.2
    statement: 容積割増が 0 以下（または空欄）なら、容積保証 u 以降（u・v・w）だけを空欄にする（q・r・t は作る）。練量が 0 以下（または空欄）のバッチは、そのバッチの全部の値を空欄にして、w の計算に入れない。
    category: calculation
    applies_to: computeBackward
    trigger: 逆算（バッチごと）
    logic: IF W が空欄または 0 以下 THEN u・v・w を空欄にする（q・r・t は、BR25.1・BR25.3 のとおり作る）。IF バッチの n が空欄または 0 以下 THEN そのバッチの q〜v をすべて空欄にして、w の計算（Σ）に入れない。
    violation: 空欄の結果
    source: legacy-investigation.md §3.7、§5.5-7
  - id: BR25.3
    statement: 逆算の表面水の補正。骨材は表面水率で割り戻し、水は、骨材から除いた量を足す。
    category: calculation
    applies_to: computeBackward
    trigger: 逆算（バッチごと）
    logic: 骨材（区分 4・5）: 補正後 ＝ q ÷ (1 ＋ 表面水率 ÷ 100)（空欄は 0）。戻し量 ＝ Σ(q − 補正後)（このバッチの、計量値のある骨材）。水（区分 3）: 補正後 ＝ q(水) ＋ 戻し量。補正値 r ＝ 補正後 − q（骨材はマイナス、水はプラス）。セメント・混和材・混和剤は補正なし。
    violation: なし
    source: AC6.1.5、legacy-investigation.md §3.7-2

  - id: BR26.1
    statement: 納入書の累計は、同じ予定の伝票を発時刻順に並べ、先頭から、この伝票までの製造量の合計にする。
    category: calculation
    applies_to: computeDeliveryNoteItems
    trigger: 納入書の計算
    logic: 並べ方 ＝ 発時刻（文字の昇順）、同時刻は累計台数（runningCount。昇順）。累計 ＝ 並べた先頭から targetSlipKey の伝票までの quantity の合計（その伝票を含む）。IF targetSlipKey の伝票が slips にない THEN 空欄。表示は小数 2 桁（BR27.1）。
    violation: なし
    source: AC6.2.2（08:00 の 4.00 と 08:30 の 3.50 → 2 台目は 7.50）、legacy-investigation.md §4.4
  - id: BR26.2
    statement: 呼び方から、コンクリートの種類の記号とセメントの種類の記号を取り出す。
    category: calculation
    applies_to: computeDeliveryNoteItems
    trigger: 納入書の計算
    logic: 呼び方を、半角の空白・全角の空白・タブで分け、空の語は捨てる。コンクリートの種類の記号 ＝ 最初の語。セメントの種類の記号 ＝ 語が 3 つ以上のとき、最後の語（それ以外は空）。呼び方が空欄なら、どちらも空。（記号が取れなくても失敗にしない）
    violation: なし
    source: AC6.2.3（「普通 21-15-20 N」→ 「普通」・「N」）、legacy-investigation.md §4.4
  - id: BR26.3
    statement: 水セメント比と水結合材比を計算する。
    category: calculation
    applies_to: computeDeliveryNoteItems
    trigger: 納入書の計算
    logic: 水 ＝ 水（区分 3）の列の配合表単位量。セメント ＝ セメント（区分 1）の列の値。混和材の合計 ＝ 混和材（区分 2）の ①② の列の値の合計。水セメント比 ＝ Round(水 ÷ セメント × 100, 1)。IF 水が空欄、またはセメントが空欄、または 0 THEN 空欄。水結合材比 ＝ Round(水 ÷ (セメント ＋ 混和材の合計) × 100, 1)。IF 水が空欄、または混和材がない（空欄または合計 0）、または割る数が 0 THEN 空欄（セメントだけでは出さない）。セメントが空欄のときは、0 として足す。
    violation: なし
    source: AC6.2.4、legacy-investigation.md §4.4
  - id: BR26.4
    statement: 配合表の値は、ビンの小数桁の固定桁の文字にして返す。列は BR22.1 の割り当てに従う。
    category: calculation
    applies_to: computeDeliveryNoteItems
    trigger: 納入書の計算
    logic: 各ビンの displayText ＝ formatDecimal(tableUnitQuantity, そのビンの decimalPlaces)。slot は BR22.1 で決める。列に入らないビンは、mixTable に入れない。
    violation: なし
    source: AC6.2.4、legacy-investigation.md §4.4

  - id: BR27.1
    statement: 表示用の文字は、もう一度「0 から遠ざかる向き」で丸め、固定の桁にする（桁区切りなし、末尾の 0 を残す。−0 は 0）。
    category: calculation
    applies_to: formatDecimal
    trigger: 表示用の文字への直し
    logic: formatDecimal(値, 桁) ＝ Round(値, 桁) を、小数点以下 桁 の文字にする。値が空欄なら空の文字。桁が 0 のときは、小数点なし。
    violation: 桁が 0〜4 の整数でないときは失敗（BR20.4）
    source: AC6.1.3、AC6.2.4、legacy-investigation.md §3.2（FormatSuchi）
```

## 人が読む要約

| 規則 | 要点 |
|---|---|
| BR20.1〜20.6 | 10 進数・28 桁・0 から遠ざかる丸め・空欄と 0 の区別・誤りは全体を失敗・0 以下の容積割増/練量は空欄 |
| BR21.1〜21.7 | 配合表単位量への反映（比率の合計 100、最後の比率ビンは「合計−割当済み」、比率なしビンは空欄） |
| BR22.1〜22.3 | ビンの列への割り当て（区分ごとに ①②③、列数を超えたら unplaced、骨材は計の行） |
| BR23.1〜23.5 | 順算（容積保証・丸め・表面水補正・容量変更・設定値・設定値単位量） |
| BR24.1〜24.5 | 〔A〕〔B〕・差・合否（割る数・KETA+1・計は丸めた後の合計・差の桁・境界は合格） |
| BR25.1〜25.3 | 逆算（バッチごとに戻し、練量で加重平均） |
| BR26.1〜26.4 | 納入書の計算項目（累計・記号・水セメント比・水結合材比・配合表の文字） |
| BR27.1 | 表示用の文字への直し |
