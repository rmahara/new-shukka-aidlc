# データの形（エンティティ）— u4-shipping-plan

元になった資料: `components.md`（ShippingPlan・ShippingPlanEntry・InstructionMixValue）、`legacy-investigation.md` §1.5・§2.1（T_YOTEI・T_YOTEI_SHIJI）・§2.3（採番とキー）、`contract-summary.md`（C4・C7・C9）、`requirements.md`（FR2・FR9.1）、u3 の `entities.md`（契約・配合・ビンの形）。

このユニットが持つ表は 2 つ。出荷予定（ShippingPlanEntry）と、出荷指示配合値（InstructionMixValue）。契約・配合・ビンは u3 のもので、ここでは参照するだけ。伝票は u5 のもので、持たない。

```yaml
entities:
  - name: ShippingPlanEntry
    description: 出荷予定。ある出荷日に、ある契約が、ある配合を、どれだけ・何時から出荷する予定かの 1 行。実績（伝票）より前の計画で、伝票の元になる。
    owner: u4-shipping-plan
    key: [shipDate, shipNo, branchNo]
    attributes:
      - { name: shipDate,        type: date,    required: true, unique: key, min: "2000-01-01", max: "2099-12-31", constraint: "実在する日付。表記は yyyy-MM-dd。登録後は変えられない" }
      - { name: shipNo,          type: integer, required: true, unique: key, min: 1, max: 999, constraint: "出荷No。出荷日ごと・契約ごとに自動で振る。表記は 3 桁（001）。登録後は変えられない" }
      - { name: branchNo,        type: integer, required: true, unique: key, min: 1, max: 99, constraint: "枝番。同じ出荷日・同じ契約で、配合が違うものに振る。表記は 2 桁（01）。登録後は変えられない" }
      - { name: contractCode,    type: string,  required: true, references: "Contract.contractCode（u3）", constraint: "登録済みの契約。登録後は変えられない。保存するのは u3 が返す保存済みの綴り" }
      - { name: mixNumber,       type: string,  required: true, references: "Mix.mixNumber（u3）", constraint: "登録済みの配合。登録後は変えられない。保存するのは u3 が返す保存済みの綴り" }
      - { name: plannedQuantity, type: decimal, required: true, min: "0（0 は含まない）", max: "999.99", constraint: "m³。整数 3 桁・小数 2 桁以内。0 より大きい。文字列で持つ（数値型にしない）。変更できる" }
      - { name: startTime,       type: time,    required: true, constraint: "HH:mm（00:00〜23:59）。変更できる" }
      - { name: remarks,         type: string,  required: false, max: 200, default: "", constraint: "変更できる" }
    entity_constraints:
      - "(shipDate, contractCode, mixNumber) は重複しない（同じ出荷日・契約・配合の予定は 1 件だけ）。契約コード・配合番号は大文字小文字を区別して比べるのではなく、u3 が返す保存済みの綴りにそろえてから比べる。"
      - "同じ出荷日の中で、1 つの出荷No は 1 つの契約だけに使われる。採番（BR31.1）の規則から、2 つの契約が同じ出荷No を共有することは起きない（欠番ができても、新しい契約は最大値 + 1 を使う）。キーの一意の根拠は (shipDate, shipNo, branchNo) の主キー。"
      - "契約・配合は、登録のときに存在していること。登録後に削除されることはない（使用中は u3 が削除を拒否する。C7）。"
    relationships:
      - { to: Contract,    cardinality: "多対 1", direction: "ShippingPlanEntry → Contract（u3）" }
      - { to: Mix,         cardinality: "多対 1", direction: "ShippingPlanEntry → Mix（u3）" }
      - { to: InstructionMixValue, cardinality: "1 対 0..*", direction: "ShippingPlanEntry ← InstructionMixValue。予定を削除するときは、一緒に削除する" }
      - { to: Slip,        cardinality: "1 対 0..*", direction: "ShippingPlanEntry ← Slip（u5）。伝票が 1 件でもあれば、予定は削除できない" }

  - name: InstructionMixValue
    description: 出荷指示配合値。予定のビンごとの、指示の配合量（kg/m³）。行があるビンは、その値を指示値に使う。行がないビンは、配合計画値（配合表単位量）を指示値に使う（FR2.5）。入力する画面は作らない。
    owner: u4-shipping-plan
    key: [shipDate, shipNo, branchNo, binNumber]
    attributes:
      - { name: shipDate,         type: date,    required: true, unique: key, references: "ShippingPlanEntry.shipDate" }
      - { name: shipNo,           type: integer, required: true, unique: key, references: "ShippingPlanEntry.shipNo" }
      - { name: branchNo,         type: integer, required: true, unique: key, references: "ShippingPlanEntry.branchNo" }
      - { name: binNumber,        type: integer, required: true, unique: key, references: "Bin.binNumber（u3）" }
      - { name: instructionValue, type: decimal, required: true, constraint: "kg/m³。文字列で持つ（数値型にしない）。初期データの取り込みで入る。「行がない」ことが「配合計画値を使う」を意味するため、空の値の行は持たない（取り込みでは、空の行は入れない）" }
    entity_constraints:
      - "予定が削除されたら、その予定の行はすべて削除される（予定と同じ取引で）。"
      - "ビンは、削除の見張り（C7）の対象になる。この表に行があるビンは、使用中の計量ビンとして、削除を拒否される（出荷予定として数える）。"
    relationships:
      - { to: ShippingPlanEntry, cardinality: "多対 1", direction: "InstructionMixValue → ShippingPlanEntry" }
      - { to: Bin,               cardinality: "多対 1", direction: "InstructionMixValue → Bin（u3）" }
```

## 保存先の決まり

- 予定の表の主キーは (出荷日, 出荷No, 枝番)。(出荷日, 契約コード, 配合番号) に一意の制約を持つ（BR31.3 の裏付け）。出荷No は 1〜999、枝番は 1〜99、予定数量は 0 より大きい、の検査（CHECK）を表に持つ。
- 契約コード・配合番号・ビン番号は、u3 の表への外部キー（削除は RESTRICT。使用中の削除を、保存先でも防ぐ裏付け。u1 のデータベースは `foreign_keys = ON`）。
- 指示値の表は、予定への外部キー（`ON DELETE CASCADE`）を持つ。ただし削除の手順は、取引の中で、指示値の行を明示して削除してから予定を削除する（BR34.1）。CASCADE は、アプリ以外から消されたときの裏付け。
- 数量の文字の書式: 予定数量は、小数 2 桁にそろえた文字（例 `12.50`）で保存し、返す。指示値は、u3 の配合表単位量と同じ 10 進数の正規化（`DecimalCodec`）を通した文字で保存する（桁数は取り込んだ値のまま。ビンの小数桁には合わせ直さない）。

## 要点

- キーは、出荷日・出荷No・枝番の 3 つ。伝票（u5）は、これに伝票No を足した形のキーで、予定に結びつく。
- 数量は 10 進数の文字列で持つ（旧システムも文字で保存）。数値型に直さない。
- 指示値の行がない場合の扱い（配合計画値を使う）は、計算する側（u2・u7）が行う。このユニットは、行があればそのまま返し、なければ何も返さない（C4 の `getPlan`・`getPlans`）。
- 画面から指示値を入れる手段はない。入る経路は、初期データの取り込み（u8）だけ。
