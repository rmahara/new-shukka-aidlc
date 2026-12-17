# データの形（エンティティ）— u6-dynamic-load

元になった資料: `components.md`（DynamicLoad の Batch・BatchLine）、`legacy-investigation.md` §1.7・§2.1（T_DOKAJU）・§2.3（採番とキー）、`contract-summary.md`（C3・C5・C6・C7・C9）、`requirements.md`（FR4・NFR2）、u5 の `entities.md`（伝票の形）、u3 の `entities.md`（計量ビンの形）。

このユニットが持つ表は 2 つ。バッチ（Batch。1 回の練り混ぜの記録）と、バッチのビン別の明細（BatchLine）。伝票は u5 のもの、ビンは u3 のもので、ここでは参照するだけ。

旧システムは、動荷重を 1 つの表（T_DOKAJU。ビンごとの行）に持ち、バッチ単位の値（当日累計バッチ数・計量時刻・練量）を全ビンの行に同じ値で重ねて持っていた。新しい設計では、バッチ単位の値を Batch に 1 回だけ持ち、ビンごとの値を BatchLine に持つ（components.md のとおり）。

```yaml
entities:
  - name: Batch
    description: バッチ。1 つの伝票に属する、1 回の練り混ぜの記録。帳票（単位量計量印字記録）の「バッチごとの列」の元になる。
    owner: u6-dynamic-load
    key: [shipDate, shipNo, branchNo, slipNo, batchNo]
    attributes:
      - { name: shipDate,         type: date,    required: true, unique: key, references: "Slip.shipDate（u5）", constraint: "伝票から入る。登録後は変えられない" }
      - { name: shipNo,           type: integer, required: true, unique: key, references: "Slip.shipNo（u5）", constraint: "伝票から入る。登録後は変えられない" }
      - { name: branchNo,         type: integer, required: true, unique: key, references: "Slip.branchNo（u5）", constraint: "伝票から入る。登録後は変えられない" }
      - { name: slipNo,           type: integer, required: true, unique: key, references: "Slip.slipNo（u5）", constraint: "伝票から入る。登録後は変えられない" }
      - { name: batchNo,          type: integer, required: true, unique: key, min: 1, max: 99, constraint: "バッチ数。その伝票の中の番号。初期値は伝票の最大 + 1 で、利用者が変えられる（重複だけ禁止）。登録後は変えられない" }
      - { name: dailyBatchCount,  type: integer, required: true, unique: "(shipDate, dailyBatchCount)", min: 1, max: 999, constraint: "当日累計バッチ数。その出荷日の製造順の通し番号（伝票をまたぐ）。初期値はその日の最大 + 1 で、利用者が変えられる（重複だけ禁止）。修正で変えられる" }
      - { name: weighTime,        type: time,    required: true, constraint: "計量時刻。HH:mm（00:00〜23:59）。修正で変えられる" }
      - { name: batchVolume,      type: decimal（保存は小数 2 桁の文字）, required: true, min: "0（0 は含まない）", max: "99.99", constraint: "練量（m³）。整数 2 桁・小数 2 桁以内。0 より大きい。文字列で持つ（数値型にしない）。修正で変えられる" }
    entity_constraints:
      - "(shipDate, dailyBatchCount) は重複しない（その日の通し番号は 1 つのバッチだけ）。"
      - "(shipDate, shipNo, branchNo, slipNo) は、u5 の伝票として存在していること。バッチがある伝票は、削除できない（u5 の伝票の削除の規則。見張りは BR53.3）。"
      - "削除したバッチの番号は、振り直さない。削除した番号が最大のときだけ、次の登録の初期値が同じ番号になる（初期値は「いまある最大 + 1」。BR51.3）。"
      - "1 つのバッチには、ビン別の明細（BatchLine）が 1 行以上ある（設定値と計量値が入っているビンが 1 つ以上。BR52.2）。"
    relationships:
      - { to: Slip,      cardinality: "多対 1", direction: "Batch → Slip（u5）。バッチは必ず伝票に結びつく" }
      - { to: BatchLine, cardinality: "1 対 1..*", direction: "Batch ← BatchLine。明細はバッチと一緒に作られ、一緒に消える" }

  - name: BatchLine
    description: バッチのビン別の明細。あるバッチで、あるビンから、どれだけ量る設定で、どれだけ量れたか、骨材の表面水率はいくつだったか、の 1 行。設定値が入っているビンの行だけを持つ。
    owner: u6-dynamic-load
    key: [shipDate, shipNo, branchNo, slipNo, batchNo, binNumber]
    attributes:
      - { name: shipDate,         type: date,    required: true, unique: key, references: "Batch.shipDate", constraint: "バッチから入る" }
      - { name: shipNo,           type: integer, required: true, unique: key, references: "Batch.shipNo", constraint: "バッチから入る" }
      - { name: branchNo,         type: integer, required: true, unique: key, references: "Batch.branchNo", constraint: "バッチから入る" }
      - { name: slipNo,           type: integer, required: true, unique: key, references: "Batch.slipNo", constraint: "バッチから入る" }
      - { name: batchNo,          type: integer, required: true, unique: key, references: "Batch.batchNo", constraint: "バッチから入る" }
      - { name: binNumber,        type: integer, required: true, unique: key, references: "Bin.binNumber（u3）", min: 1, max: 13, constraint: "計量ビン。マスタにあるビンだけ。使用中のビン、またはそのバッチにすでに登録済みのビンだけ入れられる（BR52.1）" }
      - { name: settingValue,     type: decimal（保存は 10 進の文字）, required: true, min: "0", constraint: "設定値（kg）。整数 5 桁まで。小数はそのビンの小数桁まで。計量値と対で入る（両方入力）。ある行は必ず値を持つ" }
      - { name: measuredValue,    type: decimal（保存は 10 進の文字）, required: true, min: "0", constraint: "計量値（kg）。整数 5 桁まで。小数はそのビンの小数桁まで。設定値と対で入る" }
      - { name: surfaceWaterRate, type: decimal（保存は 10 進の文字）, required: false, min: "0", max: "99.9", constraint: "表面水率（%）。整数 2 桁・小数 1 桁以内。骨材（細骨材・粗骨材）のビンの行だけ入れられる。空欄可（空欄は帳票で 0 として扱う。u7 の仕事）" }
    entity_constraints:
      - "同じバッチの中で、同じビンの行は 1 つだけ。"
      - "設定値・計量値は、数値型にせず、10 進の文字で持つ（丸めない。全桁そのまま）。保存した桁より少ない小数桁にビンが変わっても、保存した値は丸めない（BR52.3）。"
      - "設定値が空のビンの行は持たない（保存のときに入れない。BR52.5）。"
    relationships:
      - { to: Batch, cardinality: "多対 1", direction: "BatchLine → Batch。明細は 1 つのバッチに属する" }
      - { to: Bin,   cardinality: "多対 1", direction: "BatchLine → Bin（u3）。明細は 1 つの計量ビンを指す。動荷重の明細が 1 行でもあれば、そのビンは使用中とみなされ、削除できない（BR53.2）" }
```

## 保存先の決まり

- バッチの表の主キーは (出荷日, 出荷No, 枝番, 伝票No, バッチ数)。(出荷日, 当日累計バッチ数) に一意の制約を持つ（BR51.4 の裏付け）。バッチ数は 1〜99、当日累計バッチ数は 1〜999、練量は、文字の書式が小数 2 桁で 0 より大きいこと（CHECK。数値に直さず、文字のまま比べる形で書く）を表に持つ。
- バッチの表は、伝票への外部キー（出荷日・出荷No・枝番・伝票No。削除は RESTRICT）を持つ。バッチがある伝票を、保存先でも削除させない（u5 の見張りの裏付け。u5 の `entities.md` の申し送りに従う）。
- 明細の表の主キーは (出荷日, 出荷No, 枝番, 伝票No, バッチ数, ビン番号)。バッチへの外部キー（削除は CASCADE。バッチの削除と一緒に消える）と、ビンへの外部キー（削除は RESTRICT。使用中のビンを保存先でも削除させない）を持つ。ビン番号の索引を持つ（ビンの見張りが、件数を 1 回の問い合わせで数えるため）。
- 時刻は `HH:mm` の文字。並べ替えは、この文字の昇順（0 埋めなので、文字の順と時刻の順が一致する）。
- 練量は、小数 2 桁にそろえた文字（例 `2.00`）で保存し、返す（u5 の製造量と同じ作り）。設定値・計量値・表面水率は、入力された 10 進の文字を、先頭の不要な 0 だけ直して（`007` → `7`）保存し、返す。画面での桁そろえ（ビンの小数桁まで 0 を足して表示する）は、画面の仕事（BR54.4）。
- 取り込み（u8。C9）は、旧システムの動荷重の行（536 行）を、バッチ単位（66 バッチ）に集めて、この 2 つの表に入れる。バッチ単位の値（当日累計バッチ数・計量時刻・練量）は、旧システムでは全ビンの行に同じ値で重ねて持っていたので、集めるときに 1 つにする（u8 の仕事）。値が行ごとに違う・計量時刻が空・当日累計バッチ数が重なる、などの旧データの形は、この表（必須・一意制約）には入らない。取り込みは、そのバッチを知らせて取り込まず、残りは続け、件数を報告する（u8 の設計で最終決定。仮定）。

## 要点

- キーは、伝票のキー（出荷日・出荷No・枝番・伝票No）にバッチ数を足した 5 つ。明細は、これにビン番号を足した形でバッチに結びつく。
- バッチ数は伝票ごと、当日累計バッチ数は出荷日ごとの番号。どちらも初期値は最大 + 1 だが、利用者が変えられ、守るのは重複しないことだけ。
- 数量は 10 進数の文字列で持つ。数値型に直さない。
- バッチ単位の値は Batch に 1 回だけ持つ。ビン別の値は BatchLine に持ち、設定値のあるビンの行だけを持つ。
