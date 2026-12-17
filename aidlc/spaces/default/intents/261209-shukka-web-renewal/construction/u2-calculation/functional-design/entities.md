# エンティティ — u2-calculation

元になった資料: `components.md`（ReportCalculation）、`contract-summary.md`（C2）、`legacy-investigation.md` §3・§4.4、`stories.md`（US2.2・US6.1・US6.2）、`functional-design-questions.md`（Q1・Q2）。

u2 は、データを保存しない計算の部品です。ここでの「エンティティ」は、保存するものではなく、計算の入力と結果の形（値の型）です。型は論理的なもので、言語の型は、あとの段階で決める。数値は、すべて 10 進数（`decimal`）で、空欄（null）と 0 を区別する。

```yaml
entities:
  - name: MaterialCategory
    owner: ReportCalculation
    description: 材料の区分。ビンが属する。旧システムの区分番号をそのまま使う。
    attributes:
      - { name: code, type: integer, required: true, allowed: [1, 2, 3, 4, 5, 6], note: "1 セメント、2 混和材、3 水、4 細骨材、5 粗骨材、6 混和剤" }
      - { name: columnCount, type: integer, required: true, note: "帳票の列数。セメント 1、混和材 2、水 1、細骨材 3、粗骨材 3、混和剤 3（合計 13 列。ほかに細骨材計・粗骨材計の 2 列）" }
    constraints:
      - 区分 4・5 だけが骨材（表面水の補正の対象。「計」の列を持つ）。区分 3 は水（表面水の補正を受ける）。
    relationships: []

  - name: BinSpec
    owner: ReportCalculation
    description: 計算に渡す、ビン 1 つの定義（u3 が持つ計量ビンマスタから、呼ぶ側が写す）。
    attributes:
      - { name: binNumber, type: integer, required: true, unique: true, min: 1, max: 13 }
      - { name: category, type: integer, required: true, references: MaterialCategory.code }
      - { name: decimalPlaces, type: integer, required: true, min: 0, max: 4, note: "ビンの計量値の小数桁（KEIRYO_KETA）。丸めの桁の基準" }
    constraints:
      - 1 回の計算に渡すビン番号は、重複しない。
    relationships:
      - { from: BinSpec, to: MaterialCategory, cardinality: many-to-one }

  - name: CalculationOutcome
    owner: ReportCalculation
    description: 計算の結果の入れ物（C2）。u1 の Result は使わない（u2 は u1 に依存しない）。
    attributes:
      - { name: ok, type: boolean, required: true }
      - { name: value, type: any, required: false, note: "成功のときだけ。空欄の値を含みうる" }
      - { name: problems, type: "Problem[]", required: false, note: "失敗のときだけ。1 件以上" }
    constraints:
      - ok が true のとき problems は空、false のとき value はない。
    relationships:
      - { from: CalculationOutcome, to: Problem, cardinality: one-to-many }

  - name: Problem
    owner: ReportCalculation
    description: 計算を失敗にした理由 1 件。呼ぶ側（u3・u7）が invalid_input の errors に直す（field と message はそのまま）。
    attributes:
      - { name: field, type: text, required: true, note: "例: bins[1].decimalPlaces、category 4" }
      - { name: message, type: text, required: true, note: "利用者に見せてよい日本語の文" }
    constraints: []
    relationships: []

  - name: ReflectInput
    owner: ReportCalculation
    description: 配合表単位量への反映の入力（US2.2）。配合の使用中のビンを、全部渡す。
    attributes:
      - { name: bins, type: "ReflectBin[]", required: true, note: "ReflectBin ＝ BinSpec ＋ ratio（比率 %。空欄あり）＋ unitQuantity（入力した単位量。空欄あり）" }
    constraints:
      - ratio は 0 以上 100 以下。unitQuantity は 0 以上。
    relationships:
      - { from: ReflectInput, to: BinSpec, cardinality: one-to-many }

  - name: ReflectResult
    owner: ReportCalculation
    description: 反映の結果。ビンごとの配合表単位量（空欄あり）。
    attributes:
      - { name: tableUnitQuantities, type: "[{ binNumber, tableUnitQuantity }]", required: true, note: "入力のビンと同じ数。比率なしのビン・単位量なしの区分は、空欄" }
    constraints: []
    relationships: []

  - name: ForwardInput
    owner: ReportCalculation
    description: 順算の入力。1 バッチ分（呼ぶ側が、バッチごとに呼ぶ）。
    attributes:
      - { name: bins, type: "ForwardBin[]", required: true, note: "ForwardBin ＝ BinSpec ＋ instructionValue（出荷指示配合値。なければ配合計画値。空欄あり）＋ surfaceWaterRate（表面水率 %。骨材のみ。空欄は 0 として扱う）" }
      - { name: volumeSurcharge, type: decimal, required: false, note: "容積割増 W。0 以下・空欄なら、結果は全部空欄（BR23.1）" }
      - { name: batchVolume, type: decimal, required: false, note: "練量 n（m³）。0 以下・空欄なら、j・k・m だけ空欄（e・f・h・i は作る。BR23.2）" }
    constraints: []
    relationships: []

  - name: ForwardResult
    owner: ReportCalculation
    description: 順算の結果。ビンごとに、ビン番号（binNumber）と 7 つの値。丸めない値は、丸めずに返す。
    attributes:
      - { name: binNumber, type: integer, required: true }
      - { name: volumeGuaranteed, type: decimal, required: false, note: "e ＝ 指示値 × W（丸めない）" }
      - { name: rounded, type: decimal, required: false, note: "f ＝ Round(指示値 × W, KETA)" }
      - { name: surfaceWaterCorrection, type: decimal, required: false, note: "h ＝ i − f（骨材はプラス、水はマイナス。ほかは空欄）" }
      - { name: surfaceWaterCorrected, type: decimal, required: false, note: "i（骨材・水のみ。ほかは空欄）" }
      - { name: capacityChanged, type: decimal, required: false, note: "j ＝ (i があれば i、なければ f) × n（丸めない）" }
      - { name: settingValue, type: decimal, required: false, note: "k ＝ Round(j, KETA)" }
      - { name: settingUnitQuantity, type: decimal, required: false, note: "m ＝ k ÷ n ÷ W（丸めない）" }
    constraints: []
    relationships: []

  - name: JudgeInput
    owner: ReportCalculation
    description: 〔A〕〔B〕・差・合否の入力。伝票 1 枚分。（C2 の「区分ごと」を、「ビンごと」に直した。BR24 の理由）
    attributes:
      - { name: bins, type: "JudgeBin[]", required: true, note: "JudgeBin ＝ BinSpec ＋ settingTotal（設定値合計。空欄あり）＋ measuredTotal（計量値合計。空欄あり）" }
      - { name: quantity, type: decimal, required: false, note: "製造量（伝票の製造量。練量の合計ではない）" }
      - { name: volumeSurcharge, type: decimal, required: false }
      - { name: criteria, type: "{ thresholds: { 1..6: decimal }, differenceDigits: integer }", required: true, note: "合否判定基準 6 つ（区分ごと。未指定は 0 として扱う）と差の桁（0〜2）" }
    constraints:
      - differenceDigits は 0 以上 2 以下の整数。thresholds は 0 以上。
    relationships: []

  - name: JudgeResult
    owner: ReportCalculation
    description: 判定の結果。ビンごとの〔A〕〔B〕と、細骨材計・粗骨材計の行。
    attributes:
      - { name: perBin, type: "[{ binNumber, category, a, b, differencePercent, passed }]", required: true, note: "骨材のビン個別は差・合否を持たない（空欄）" }
      - { name: aggregates, type: "[{ category(4|5), a, b, differencePercent, passed }]", required: true, note: "細骨材計・粗骨材計。丸めた後の各骨材の合計" }
    constraints:
      - passed は、差が空欄のとき空欄（判定なし）。
    relationships: []

  - name: BackwardInput
    owner: ReportCalculation
    description: 逆算の入力。バッチごとの計量値と練量。（C2 の形を、バッチ単位に直した。BR25 の理由）
    attributes:
      - { name: bins, type: "BinSpec[]", required: true }
      - { name: batches, type: "[{ batchVolume, measured: [{ binNumber, value, surfaceWaterRate }] }]", required: true, note: "value 空欄のビンは、そのバッチでは使わない" }
      - { name: volumeSurcharge, type: decimal, required: false }
    constraints: []
    relationships: []

  - name: BackwardResult
    owner: ReportCalculation
    description: 逆算の結果。バッチごとの途中の値と、ビンごとの逆算した配合値。
    attributes:
      - { name: perBatch, type: "[{ batchIndex, perBin: [{ binNumber, capacityChanged(q), surfaceWaterCorrection(r), surfaceWaterCorrected(s), rounded(t), volumeGuaranteed(u), roundedGuaranteed(v) }] }]", required: true }
      - { name: backwardMixValues, type: "[{ binNumber, backwardMixValue(w) }]", required: true, note: "値のあるバッチだけで計算。値のあるバッチがなければ空欄" }
    constraints: []
    relationships: []

  - name: ColumnAssignment
    owner: ReportCalculation
    description: ビンを帳票の列に割り当てた結果（帳票と納入書が同じ規則を使う）。入力は、ビンの一覧（binNumber、category、usedInMix）。usedInMix は、配合表単位量があるビンなら true、配合にないのに動荷重に値があるビンなら false。
    attributes:
      - { name: placements, type: "[{ binNumber, category, slot(1..columnCount) }]", required: true, note: "区分の中で、配合のビン（ビン番号順）、その後ろに動荷重だけのビン（ビン番号順）の順に ①②③ へ詰める（BR22.1）" }
      - { name: unplaced, type: "[{ binNumber, reason }]", required: true, note: "列数を超えたビン。呼ぶ側が警告に使う" }
    constraints:
      - 使用を外したビン、マスタにないビン、区分が 1〜6 でないビンは、呼ぶ側が渡さない（BR22.1）。順算・判定・逆算には、placements に入ったビンだけを渡す（BR22.4）。
    relationships: []

  - name: DeliveryNoteInput
    owner: ReportCalculation
    description: 納入書の計算項目の入力。
    attributes:
      - { name: targetSlipKey, type: text, required: true, note: "納入書を出す伝票" }
      - { name: slips, type: "[{ slipKey, quantity, departureTime(HH:mm), runningCount }]", required: true, note: "同じ予定（出荷日・出荷No・枝番）の伝票すべて。runningCount は累計台数（同時刻の並びの決め手）" }
      - { name: mixName, type: text, required: false, note: "呼び方" }
      - { name: mixTableValues, type: "[{ binNumber, category, tableUnitQuantity, decimalPlaces }]", required: true, note: "配合表単位量があるビンだけ" }
    constraints: []
    relationships: []

  - name: DeliveryNoteItems
    owner: ReportCalculation
    description: 納入書の計算項目。
    attributes:
      - { name: cumulativeQuantity, type: decimal, required: false, note: "累計。対象の伝票がなければ空欄" }
      - { name: concreteTypeSymbol, type: text, required: false }
      - { name: cementTypeSymbol, type: text, required: false }
      - { name: waterCementRatio, type: decimal, required: false, note: "Round(…, 1)" }
      - { name: waterBinderRatio, type: decimal, required: false, note: "Round(…, 1)" }
      - { name: mixTable, type: "[{ binNumber, category, slot, tableUnitQuantity, displayText }]", required: true, note: "displayText は、ビンの小数桁で固定桁にした文字（BR27.1）" }
    constraints: []
    relationships: []
```

## コード生成で確定した型の補足

- `formatDecimal(value: string | null, digits: number)` の戻り値は `CalculationOutcome<string>`（成功のとき value は固定桁の文字、空欄は空の文字 `""`。失敗は field が `digits`・`value` の Problem）。
- 結果の 10 進の値は、文字列と null。丸める場所の値（BR20.2 の表）は、その桁の固定桁の文字（末尾の 0 を残す）、丸めない値は、末尾の 0 を足さない文字（指数表記なし。`-0` は `0`）。判定の計（細骨材計・粗骨材計）の a・b は、丸めた値の合計なので、後者の書き方。
- `ReflectResult.tableUnitQuantities` と `ForwardOutput.perBin`・`JudgeResult.perBin` は、ビン番号の昇順（入力の並びに依存しない。BR20.6）。`BackwardResult.perBatch[].batchIndex` は、入力の `batches` の位置（0 から数える）。
- `DeliveryNoteItems.cumulativeQuantity`・`waterCementRatio`・`waterBinderRatio` は、BR26.1・BR26.3 の桁（2・1・1）の固定桁の文字。記号の取れないときは、null ではなく空の文字。

## 人が読む要約

| エンティティ | 何を表すか | 保存するか |
|---|---|---|
| MaterialCategory・BinSpec | 材料の区分とビンの定義（桁・区分） | しない（呼ぶ側が渡す） |
| CalculationOutcome・Problem | 計算の成功・失敗の入れ物 | しない |
| ReflectInput / ReflectResult | 配合表単位量への反映の入出力 | しない（結果の保存は u3） |
| ForwardInput / ForwardResult | 順算（1 バッチ）の入出力 | しない |
| JudgeInput / JudgeResult | 〔A〕〔B〕・差・合否の入出力 | しない |
| BackwardInput / BackwardResult | 逆算の入出力 | しない |
| ColumnAssignment | ビンの列への詰め方 | しない |
| DeliveryNoteInput / DeliveryNoteItems | 納入書の計算項目の入出力 | しない |

## Sources

- [Q1] 割り算の精度は 28 桁（BR20.1）。[Q2] 誤った入力は、計算全体を失敗にする（BR20.4）。
- `contract-summary.md` C2 の操作と形。ただし、判定の入力（区分ごと→ビンごと）、逆算の入力（バッチごと）、順算の入力（1 バッチ）は、旧システムの式に合わせて、この設計で直した（`## Assumptions & Open Questions`）。
- `legacy-investigation.md` §3.1〜§3.7（計算）、§4.4（納入書）、§3.10（固定値）。

## Assumptions & Open Questions

- C2 の `judge`・`computeBackward`・`computeForward` の入力の形を、旧システムの式（〔A〕〔B〕は列ごと、逆算はバッチごとの加重）に合わせて直した。呼ぶ側（u3・u7・u8）の設計で、この形を使う。`contract-summary.md` の C2 も、同じ形に更新する。[assumption]
- 列の割り当て（ColumnAssignment）は、帳票と納入書の両方が使う純粋な計算なので、u2 に置く。ユニットの定義（`unit-of-work.md`）と取り決め（C2）も、この設計に合わせて更新した（U7 の責任から外し、U2 の責任に加えた）。[assumption]
- 表示用の文字への直し（`formatDecimal`。BR27.1）も、u2 に置く。丸めの規則を、1 か所に集めるため。`unit-of-work.md` の U2 の責任に加えた。[assumption]
