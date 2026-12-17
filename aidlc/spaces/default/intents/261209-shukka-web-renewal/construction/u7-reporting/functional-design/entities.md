# データの形（エンティティ）— u7-reporting

元になった資料: `components.md`（Reporting）、`legacy-investigation.md` §3.4・§4.2〜§4.4（帳票の列・行・ヘッダー・納入書の項目）、`contract-summary.md`（C2・C3・C4・C5・C6・C8）、`requirements.md`（FR5・FR6・NFR1・NFR9）、`unit-of-work.md`（U7）、u2 の `entities.md`（計算の入力と結果の形）、u3〜u6 の `entities.md`（読み出す元の形）。

**このユニットは、表を持たない。** 新しい保存先の表も、削除の見張りも、番号の採番もない。帳票は、伝票・バッチ・配合・ビン・設定を、読み出して、そのつど組み立てる。組み立てた帳票は、保存しない（再発行の履歴は持たない。`requirements.md` の範囲外）。

下の 7 つは、保存するデータではなく、「帳票の中身」（C8 の `/api/reports/*` が返す値の形。画面・印刷・突き合わせのテスト（u8）が使う）。C8 の説明が「帳票の中身（行・列・ページ・警告）の項目の形は u7 が決める」としていた点を、ここで決める。

```yaml
entities:
  - name: UnitWeighingReport
    description: 単位量計量印字記録の中身。条件に合う全伝票を、1 回の読み出しで組み立てたもの。0 件のときは slips が空。
    owner: u7-reporting
    persistence: none（保存しない。読み出して組み立てるだけ）
    key: []
    attributes:
      - { name: shipDateFrom,    type: date,    required: true, constraint: "条件。出荷日（開始）。両端を含む" }
      - { name: shipDateTo,      type: date,    required: true, constraint: "条件。出荷日（終了）" }
      - { name: shipNoFrom,      type: string,  required: false, constraint: "条件。001・001-01・001-01-02 の形。空欄は条件にしない" }
      - { name: shipNoTo,        type: string,  required: false, constraint: "条件。同じ形" }
      - { name: printCriteria,   type: boolean, required: true, constraint: "「合否判定基準を印字する」。false のとき、基準の行を作らない（ページ数も変わる）。保存しない" }
      - { name: differenceDigits, type: integer, required: true, min: 0, max: 2, constraint: "差の小数桁。保存済みの設定（u3）から読む。伝票が 0 件の帳票では、読まず、0 とする（BR61.2）" }
      - { name: companyName,     type: string,  required: true, constraint: "会社名（右上に印字）。未設定なら空の文字（u3 の既定）。伝票が 0 件の帳票では、読まず、空の文字とする（BR61.2）" }
      - { name: formulaLines,    type: "string[]", required: true, constraint: "計算式の説明 22 行（固定の文字。rules.md BR63.5）。slips が空でも返す" }
      - { name: slips,           type: "SlipSheet[]", required: true, constraint: "出荷日・出荷No・枝番・伝票No の順（BR61.2）。0 件なら空" }
      - { name: slipCount,       type: integer, required: true, constraint: "slips の件数" }
      - { name: pageCount,       type: integer, required: true, constraint: "全ページ数（伝票ごとのページ数の合計。BR64.1）。画面の「n / 全ページ」" }
      - { name: warnings,        type: "string[]", required: true, constraint: "帳票に出さなかったビンの警告の文（1 行 1 件。行頭に「出荷日 出荷No の伝票No: 」を付ける。BR62.3）。なければ空。画面にだけ出し、印刷しない" }
    entity_constraints:
      - "slips が空のとき、warnings も空で、pageCount は 0。"
      - "1 件でも組み立てられない伝票があれば、帳票全体を返さず、失敗にする（BR60.4）。部分的な帳票は返さない。"
    relationships:
      - { to: SlipSheet, cardinality: "1 対 0..*", direction: "UnitWeighingReport ← SlipSheet" }

  - name: SlipSheet
    description: 1 つの伝票の単位量計量印字記録（A4 縦で、1 ページ以上）。ヘッダー・列・行・ページの分け方を持つ。
    owner: u7-reporting
    persistence: none
    key: [shipDate, shipNo, branchNo, slipNo]
    attributes:
      - { name: shipDate,         type: date,    required: true, references: "Slip.shipDate（u5）" }
      - { name: shipNo,           type: integer, required: true, references: "Slip.shipNo（u5）" }
      - { name: branchNo,         type: integer, required: true, references: "Slip.branchNo（u5）" }
      - { name: slipNo,           type: integer, required: true, references: "Slip.slipNo（u5）" }
      - { name: header,           type: "HeaderItem[]", required: true, constraint: "ヘッダー 4 行 12 項目（HeaderItem。BR63.5）" }
      - { name: columns,          type: "ReportColumn[]", required: true, constraint: "帳票に出す列だけ（割り当てたビン）。セメント・混和材①②・水・細骨材①②③・粗骨材①②③・混和剤①②③の順。計の列は含めない。0 列でもよい（BR62.2）" }
      - { name: batchTimes,       type: "string[]", required: true, constraint: "バッチごとの計量時刻（バッチ数の順）。ヘッダーの「時刻」は、これを空白 2 つでつなぐ" }
      - { name: rows,             type: "ReportRow[]", required: true, constraint: "順算 → 判定 → 逆算の順の印字行（BR63.1〜BR63.3）。バッチが 0 件でも、バッチごとでない行は作る" }
      - { name: pages,            type: "ReportPage[]", required: true, constraint: "ページの分け方（BR64.1）。1 件以上" }
    entity_constraints:
      - "columns の並びは、帳票の列の順（区分の順、区分の中は ①②③ の順）。rows の cells は、columns と同じ長さ・同じ順。"
      - "rows の中で、同じ種類のバッチごとの行は、バッチ数の小さい順に並ぶ。"
    relationships:
      - { to: ReportColumn, cardinality: "1 対 0..*", direction: "SlipSheet ← ReportColumn" }
      - { to: ReportRow,    cardinality: "1 対 1..*", direction: "SlipSheet ← ReportRow" }
      - { to: ReportPage,   cardinality: "1 対 1..*", direction: "SlipSheet ← ReportPage" }

  - name: HeaderItem
    description: ヘッダー 4 行の項目 1 つ。項目名を左、値をその右に書く（紙面の幅に対する割合で位置を決める）。
    owner: u7-reporting
    persistence: none
    key: [name]
    attributes:
      - { name: name,      type: string,  required: true, constraint: "項目名（旧システムの項目名。空白を含む。例 「現 場 名」「車    番」）" }
      - { name: row,       type: integer, required: true, min: 0, max: 3, constraint: "ヘッダーの行（0 始まり）" }
      - { name: left,      type: decimal, required: true, min: 0, max: 1, constraint: "左端（紙面の幅に対する割合）" }
      - { name: right,     type: decimal, required: true, min: 0, max: 1, constraint: "右端（同じ割合）" }
      - { name: valueText, type: string,  required: true, constraint: "値の文字（空欄は空の文字）" }

  - name: ReportColumn
    description: 帳票の列 1 つ（割り当てたビン 1 つ）。見出しは、材料名ではなく、区分と詰め順で決まる。
    owner: u7-reporting
    persistence: none
    key: [binNumber]
    attributes:
      - { name: binNumber,     type: integer, required: true, references: "Bin.binNumber（u3）" }
      - { name: category,      type: integer, required: true, min: 1, max: 6, constraint: "1 セメント・2 混和材・3 水・4 細骨材・5 粗骨材・6 混和剤" }
      - { name: slot,          type: integer, required: true, min: 1, max: 3, constraint: "区分の中の詰め順（u2 の assignColumns の結果）" }
      - { name: columnName,    type: string,  required: true, constraint: "列見出しの 1 段目。区分名＋丸数字（セメント・水は丸数字なし。例: 細骨材①）" }
      - { name: binSymbol,     type: string,  required: true, constraint: "列見出しの 2 段目。ビンの記号（u3）" }
      - { name: decimalPlaces, type: integer, required: true, min: 0, max: 4, constraint: "そのビンの計量値の小数桁（表示の桁の基準。BR63.4）" }

  - name: ReportRow
    description: 帳票の印字行 1 行。種類・見出し・単位・バッチ数・列ごとの文字を持つ。値は、すべて表示用の文字（丸め直し済み）。
    owner: u7-reporting
    persistence: none
    key: [kind, batchNo]
    attributes:
      - { name: kind,       type: enum, required: true, constraint: "planValue・instructionValue・volumeGuaranteed・rounded・surfaceWaterRate・surfaceWaterCorrectionValue・surfaceWaterCorrected・capacityChanged・settingValue・settingUnitQuantity・targetUnitQuantity・measuredValue・measuredTotal・averageUnitQuantity・difference・criterion・verdict・backCapacityChanged・backSurfaceWaterCorrectionValue・backSurfaceWaterCorrected・backRounded・backVolumeGuaranteed・backRoundedGuaranteed・backMixValue（24 種。行の見出しの記号 c〜w は、BR63.1〜BR63.3 の表）" }
      - { name: label,      type: string, required: true, constraint: "見出し（記号つき。例: 「e 容積保証（1.015）」）。バッチごとの行で、ブロックの 2 行目以降は空の文字（見出しの省略。BR63.4）" }
      - { name: subLabel,   type: string, required: true, constraint: "見出しの右に添える文字。順算の j 容量変更と逆算の q 容量変更の行だけ「(2.00m3)」（そのバッチの練量。旧システムの AddBatch の isNeri）。ほかは空の文字" }
      - { name: unit,       type: string, required: true, constraint: "「kg/m3」「kg」「%」。差・基準・合否の行は空の文字。全行に出す" }
      - { name: batchNo,    type: integer, required: false, constraint: "バッチごとの行ならバッチ数、ほかは null" }
      - { name: cells,      type: "string[]", required: true, constraint: "columns と同じ長さ。空欄は空の文字。結合する行（〔A〕〔B〕・差・基準・合否）の骨材は、結合範囲の最初の列に計の値を入れ、ほかの列は空の文字" }
      - { name: merged,     type: boolean, required: true, constraint: "骨材（細骨材・粗骨材）の列を区分ごとに結合する行なら true" }
      - { name: failedCells, type: "integer[]", required: true, constraint: "合否の行で「不合格」の列の位置。太字と枠で示す（色にだけ頼らない）。ほかの行は空" }
    entity_constraints:
      - "printCriteria が false のとき、criterion の行は作らない。"
      - "kind が difference・criterion・verdict の行は、差が出た列にだけ値が入る（BR63.2）。"

  - name: ReportPage
    description: 1 つの伝票の中の 1 ページ。どの行をどのページに置くか、縮小の倍率、計算式を置くかを持つ。
    owner: u7-reporting
    persistence: none
    key: [pageNo]
    attributes:
      - { name: pageNo,      type: integer, required: true, min: 1, constraint: "印刷全体の通し番号（P. n）。全伝票をまたいで 1 から" }
      - { name: pageInSlip,  type: integer, required: true, min: 1, constraint: "伝票の中の何ページ目か。2 以上のとき、タイトルに「（つづき）」を付ける（BR64.1）" }
      - { name: rowFrom,     type: integer, required: true, constraint: "このページに置く最初の行の位置（rows の添字。0 始まり）。行を置かないページ（計算式だけのページ）は rowFrom = rowTo + 1" }
      - { name: rowTo,       type: integer, required: true, constraint: "このページに置く最後の行の位置（含む）" }
      - { name: rowScale,    type: decimal, required: true, min: 0.8, max: 1, constraint: "行の高さと文字の縮小の倍率。伝票ごとに 1 つ（全ページ共通。BR64.1）。レイアウトの数値で、帳票の値ではないので、JSON の number で返す（NFR1.13 の (6) の例外。比べには使わず、突き合わせは許容つき）" }
      - { name: showFormula, type: boolean, required: true, constraint: "このページの下に、計算式の説明を置くなら true。伝票の中で 1 ページだけ true" }

  - name: DeliveryNote
    description: 納入書の中身。1 つの伝票の、A5 横・1 ページ。印字する文字は、すべて組み立て済み（空欄は空の文字）。
    owner: u7-reporting
    persistence: none
    key: [shipDate, shipNo, branchNo, slipNo]
    attributes:
      - { name: shipDate,          type: date,    required: true, references: "Slip.shipDate（u5）" }
      - { name: shipNo,            type: integer, required: true, references: "Slip.shipNo（u5）" }
      - { name: branchNo,          type: integer, required: true, references: "Slip.branchNo（u5）" }
      - { name: slipNo,            type: integer, required: true, references: "Slip.slipNo（u5）" }
      - { name: noText,            type: string, required: true, constraint: "「No.」。伝票No の数字（例 `2`）" }
      - { name: deliveryDateText,  type: string, required: true, constraint: "納入年月日。`yyyy年M月d日`（月日はゼロ埋めなし）" }
      - { name: addressee,         type: string, required: true, constraint: "宛先。施工者名 ＋ 半角空白 ＋「殿」" }
      - { name: companyFactoryName, type: string, required: true, constraint: "製造会社名・工場名。会社名と工場名を全角空白でつなぐ（どちらかが空ならもう一方だけ）" }
      - { name: siteName,          type: string, required: true, constraint: "納入場所（現場名）" }
      - { name: vehicleNumber,     type: string, required: true, constraint: "運搬車番号（車番）" }
      - { name: departureTime,     type: string, required: true, constraint: "納入時刻の「発」（発時刻 HH:mm）。「着」は印字しない空欄（現場で手書き）" }
      - { name: volumeText,        type: string, required: true, constraint: "納入容積。製造量を小数 2 桁で（単位「m³」は、紙面が添える）" }
      - { name: cumulativeText,    type: string, required: true, constraint: "累計。小数 2 桁。この伝票がなければ空の文字（BR65.3）" }
      - { name: concreteTypeSymbol, type: string, required: true, constraint: "コンクリートの種類による記号（呼び方の最初の語）" }
      - { name: designStrengthText, type: string, required: true, constraint: "呼び強度（配合マスタの値。なければ空の文字）" }
      - { name: slumpText,         type: string, required: true, constraint: "スランプ(cm)（同上）" }
      - { name: maxSizeText,       type: string, required: true, constraint: "粗骨材の最大寸法(mm)（同上）" }
      - { name: cementTypeSymbol,  type: string, required: true, constraint: "セメントの種類による記号（語が 3 つ以上のとき最後の語。それ以外は空の文字）" }
      - { name: mixTable,          type: "{ columnName, valueText }[13]", required: true, constraint: "配合表 13 列（セメント・混和材①②・水・細骨材①②③・粗骨材①②③・混和剤①②③）。ビンのない列は valueText が空の文字（見出しは出す）。BR65.4" }
      - { name: waterCementRatioText,  type: string, required: true, constraint: "水セメント比(%)。小数 1 桁。出せないとき空の文字" }
      - { name: waterBinderRatioText,  type: string, required: true, constraint: "水結合材比(%)。同上" }
      - { name: fineAggregateRatioText, type: string, required: true, constraint: "細骨材率(%)。配合マスタの値を小数 1 桁。なければ空の文字" }
      - { name: sludgeSolidRatioText,  type: string, required: true, constraint: "スラッジ固形分率(%)。常に空の文字" }
      - { name: remarks,           type: "string[2]", required: true, constraint: "備考。1 行目は固定文字「配合の種別: 標準配合」、2 行目は配合マスタの備考（なければ空の文字）" }
    entity_constraints:
      - "納入書は 1 伝票・1 ページ。複数の伝票をまとめた納入書は作らない（範囲外）。"
      - "印字する値は、保存したものから、そのつど組み立てる。履歴は持たない。"
```

## 読み出す元（他のユニットの形。ここでは持たない）

| 元 | 持ち主 | 使う項目 | 読み出しの口 |
|---|---|---|---|
| Slip | u5 | キー・契約コード・配合番号・車番・製造量・発時刻 | C5（`findSlips`・`getSlip`・`listSlipsOfPlan`・`listSlipDates`） |
| Batch・BatchLine | u6 | バッチ数・計量時刻・練量／ビン番号・設定値・計量値・表面水率 | C6（`listBatchesOfSlips`） |
| ShippingPlanEntry・InstructionMixValue | u4 | 出荷指示配合値（ビン別） | C4（`getPlans`） |
| Mix・MixBinLine・Contract | u3 | 呼び方・呼び強度・スランプ・最大寸法・容積割増・細骨材率・備考・配合表単位量／施工者名・現場名 | C3（`getMixesAndContracts`） |
| Bin | u3 | 区分・材料名・ビン記号・小数桁・使用中 | C3（`listBins`） |
| CompanySetting・ReportCriteria | u3 | 会社名・工場名／基準 6 つ・差の桁 | C3（`getCompanySetting`・`getReportCriteria`） |

## 保存先の決まり

- なし（表を足さない。外部キーも索引も足さない）。u3〜u6 の表を、読むだけ。
- u8 の突き合わせは、HTTP（C8）の `/api/reports/unit-weighing` と `/api/reports/delivery-note/...` の戻り値（上の形）を読む。値は、画面に出す文字と同じ（丸め直し済みの固定桁の文字）。

## 要点

- 帳票の中身は、保存しない 7 つの形（UnitWeighingReport・SlipSheet・HeaderItem・ReportColumn・ReportRow・ReportPage・DeliveryNote）。
- 数値は、すべて表示用の文字（固定桁）で返す。画面は、数値に直さず、そのまま並べる（NFR1。2 進の浮動小数点を使わない）。
- 列は、帳票に出すビンだけ。行は、順算 → 判定 → 逆算の順。ページの分け方は、行の高さの規則で、サーバーが決める。
