# データの形（エンティティ）— u5-shipping-record

元になった資料: `components.md`（ShippingRecord・Slip）、`legacy-investigation.md` §1.6・§2.1（T_JISSEKI）・§2.3（採番とキー）、`contract-summary.md`（C4・C5・C7・C9）、`requirements.md`（FR3・NFR2）、u4 の `entities.md`（予定の形）。

このユニットが持つ表は 1 つ。伝票（Slip。旧システムの出荷実績）。予定は u4 のもので、ここでは参照するだけ。バッチ（動荷重）は u6 のもので、持たない。

```yaml
entities:
  - name: Slip
    description: 伝票（出荷実績）。ある予定に対して、ある車が、どれだけ・何時に出荷したかの 1 行。納入書と帳票の元になる。
    owner: u5-shipping-record
    key: [shipDate, shipNo, branchNo, slipNo]
    attributes:
      - { name: shipDate,        type: date,    required: true, unique: key, references: "ShippingPlanEntry.shipDate（u4）", constraint: "予定から入る。登録後は変えられない" }
      - { name: shipNo,          type: integer, required: true, unique: key, references: "ShippingPlanEntry.shipNo（u4）", constraint: "予定から入る。登録後は変えられない" }
      - { name: branchNo,        type: integer, required: true, unique: key, references: "ShippingPlanEntry.branchNo（u4）", constraint: "予定から入る。登録後は変えられない" }
      - { name: slipNo,          type: integer, required: true, unique: key, min: 1, max: 999, constraint: "伝票No（旧システムの累計台数）。その予定の何台目か。予定ごとに自動で振る。表記は数字そのもの（例 2）。登録後は変えられない" }
      - { name: contractCode,    type: string,  required: true, constraint: "登録のときに、予定の値を写す。以後、予定と同じ値のまま（予定の契約は変えられない）" }
      - { name: mixNumber,       type: string,  required: true, constraint: "登録のときに、予定の値を写す。以後、予定と同じ値のまま" }
      - { name: dailySlipCount,  type: integer, required: true, unique: "(shipDate, dailySlipCount)", min: 1, max: 9999, constraint: "当日伝票累計台数。その出荷日の通し番号（予定をまたぐ）。自動で振る。登録後は変えない" }
      - { name: vehicleNumber,   type: string,  required: true, min: 1, max: 10, constraint: "車番。文字種の制限はない。変更できる" }
      - { name: quantity,        type: decimal（保存は小数 2 桁の文字）, required: true, min: "0（0 は含まない）", max: "99.99", constraint: "製造量（m³）。整数 2 桁・小数 2 桁以内。0 より大きい。文字列で持つ（数値型にしない）。変更できる" }
      - { name: departureTime,   type: time,    required: true, constraint: "発時刻。HH:mm（00:00〜23:59）。変更できる" }
    entity_constraints:
      - "(shipDate, dailySlipCount) は重複しない（その日の通し番号は 1 つの伝票だけ）。"
      - "(shipDate, shipNo, branchNo) は、u4 の予定として存在していること。伝票がある予定は、削除できない（u4 の予定の削除の規則）。"
      - "削除した伝票の番号は、振り直さない。削除した番号が最大のときだけ、次の登録で同じ番号が再び振られる（旧システムと同じ。BR41.3）。"
    relationships:
      - { to: ShippingPlanEntry, cardinality: "多対 1", direction: "Slip → ShippingPlanEntry（u4）。伝票は必ず予定に結びつく" }
      - { to: Batch,             cardinality: "1 対 0..*", direction: "Slip ← Batch（u6）。バッチが 1 つでもあれば、伝票は削除できない" }
```

## 保存先の決まり

- 伝票の表の主キーは (出荷日, 出荷No, 枝番, 伝票No)。(出荷日, 当日伝票累計台数) に一意の制約を持つ（BR41.4 の裏付け）。伝票No は 1〜999、当日伝票累計台数は 1〜9999、製造量は、文字の書式が小数 2 桁で 0 より大きいこと（CHECK。数値に直さず、文字のまま比べる形で書く）を表に持つ。バッチ（u6）の表は、伝票への外部キー（削除は RESTRICT）を持つ（u6 への申し送り）。
- 予定への外部キー（出荷日・出荷No・枝番。削除は RESTRICT）。伝票がある予定を、保存先でも削除させない（u4 の見張りの裏付け）。契約コード・配合番号は、予定の値の写しで、外部キーは持たない（予定を通して、契約・配合は守られている）。
- 製造量は、小数 2 桁にそろえた文字（例 `4.00`）で保存し、返す（u4 の予定数量と同じ作り）。
- 時刻は `HH:mm` の文字。並べ替えは、この文字の昇順（00:00〜23:59 は 0 埋めの文字なので、文字の順と時刻の順が一致する）。

## 要点

- キーは、予定のキー（出荷日・出荷No・枝番）に伝票No を足した 4 つ。バッチ（u6）は、これにバッチ数を足した形で伝票に結びつく。
- 伝票No は予定ごと、当日伝票累計台数は出荷日ごとの番号。どちらも、登録の取引の中で振る。
- 数量は 10 進数の文字列で持つ。数値型に直さない。
- 契約・配合は伝票に写す（旧システムと同じ）。一覧や帳票が、予定を引かずに読めるため。
