# エンティティ — u3-master

元になった資料: `components.md`（MasterData・Settings）、`contract-summary.md`（C0・C1・C2・C3・C7・C8・C9）、`legacy-investigation.md` §1.2〜§1.4・§2.1・§2.4・§3.3、`stories.md`（US1.2・US2.1〜US2.4）、`functional-design-questions.md`（Q1・Q2）。

u3 が保存するのは、契約・配合・配合のビン別の値・計量ビン・会社名と工場名・合否判定基準と差の桁です。数値の小数は、旧システムと同じく、10 進数（`decimal`。保存は文字）で持ちます。空欄（null）と 0 を区別します。型は論理的なもので、言語やデータベースの型は、あとの段階で決めます。

「桁」の書き方: 整数 N 桁・小数 M 桁は、整数部が N 桁以内、小数部が M 桁以内、マイナス・全角・指数・カンマは使えない（旧システムの `^[0-9]{1,N}(\.[0-9]{1,M})?$` と同じ。調査メモ §1.0）。

```yaml
entities:
  - name: Bin
    owner: MasterData
    description: 計量ビン。材料を入れる入れ物 1 つ。帳票の列の割り当てと、配合表単位量の丸めの桁を決める。
    attributes:
      - { name: binNumber, type: integer, required: true, unique: true, min: 1, max: 13, note: "帳票の列が 13 ビン分のため。登録後は変えられない" }
      - { name: category, type: integer, required: true, allowed: [1, 2, 3, 4, 5, 6], note: "1 セメント、2 混和材、3 水、4 細骨材、5 粗骨材、6 混和剤" }
      - { name: materialName, type: text, required: true, max_length: 20, note: "そのビンに入れている実際の材料名（帳票の列名「粗骨材①」とは別）" }
      - { name: binSymbol, type: text, required: true, unique: true, max_length: 5, note: "半角英数字。ほかのビンと重複不可（大文字小文字を同一視）" }
      - { name: decimalPlaces, type: integer, required: true, min: 0, max: 4, default: 0, note: "計量値の小数桁。丸めの桁の基準" }
      - { name: isInUse, type: boolean, required: true, default: true, note: "「使用する」。外したビンは配合の画面に出ない。区分ごとのビンの数の上限には数える" }
    constraints:
      - 区分ごとのビンの数の上限は、セメント 1・混和材 2・水 1・細骨材 3・粗骨材 3・混和剤 3。使用を外したビンも数える。
      - ビン記号は、大文字小文字を同一視して一意。
    relationships:
      - { from: MixBinLine, to: Bin, cardinality: many-to-one }

  - name: Contract
    owner: MasterData
    description: 契約（現場）。出荷予定が属する。
    attributes:
      - { name: contractCode, type: text, required: true, unique: true, max_length: 10, note: "半角英数字とハイフン（^[0-9A-Za-z-]+$）。重複は大文字小文字を同一視。登録後は変えられない" }
      - { name: contractorName, type: text, required: true, max_length: 50, note: "施工者名" }
      - { name: siteName, type: text, required: true, max_length: 50, note: "現場名" }
      - { name: siteAddress, type: text, required: false, max_length: 100, note: "現場住所" }
      - { name: phone, type: text, required: false, max_length: 20, note: "半角数字とハイフンのみ" }
      - { name: remarks, type: text, required: false, max_length: 200 }
    constraints:
      - 契約コードは、登録済みの契約では変更できない。
    relationships:
      - { from: ShippingPlanEntry, to: Contract, cardinality: many-to-one, note: "u4 が持つ。u3 は、使用中の件数を見張りで数える" }

  - name: Mix
    owner: MasterData
    description: 配合。呼び方・容積割増などの見出しの値。ビン別の値は MixBinLine が持つ。
    attributes:
      - { name: mixNumber, type: text, required: true, unique: true, max_length: 10, note: "半角英数字とハイフン。重複は大文字小文字を同一視。登録後は変えられない" }
      - { name: mixName, type: text, required: true, max_length: 30, note: "呼び方（例「普通 21-15-20 N」）。納入書で語に分解する" }
      - { name: designStrength, type: integer, required: false, max_digits: 3, note: "呼び強度（N/mm²）" }
      - { name: slump, type: integer, required: false, max_digits: 3, note: "スランプ（cm）" }
      - { name: maxAggregateSize, type: integer, required: false, max_digits: 3, note: "粗骨材の最大寸法（mm）" }
      - { name: cementType, type: text, required: false, max_length: 30, note: "セメントの種類" }
      - { name: volumeSurcharge, type: decimal, required: true, min_exclusive: 0, integer_digits: 1, decimal_digits: 3, default: "1.015", note: "容積割増。0 より大きい。新規の入力欄の初期値 1.015" }
      - { name: fineAggregateRatio, type: decimal, required: false, min: 0, max: 100, integer_digits: 3, decimal_digits: 1, note: "細骨材率（%）。納入書に出すだけ。計算には使わない" }
      - { name: remarks, type: text, required: false, max_length: 200, note: "納入書の備考 2 行目になる" }
    constraints:
      - 配合番号は、登録済みの配合では変更できない。
    relationships:
      - { from: Mix, to: MixBinLine, cardinality: one-to-many, note: "配合を消すと、ビン別の値も一緒に消える" }
      - { from: ShippingPlanEntry, to: Mix, cardinality: many-to-one, note: "u4 が持つ" }

  - name: MixBinLine
    owner: MasterData
    description: 配合のビン 1 つ分の値（比率・単位量・配合表単位量）。使用中のビンについてだけ持つ。
    attributes:
      - { name: mixNumber, type: text, required: true, references: Mix.mixNumber }
      - { name: binNumber, type: integer, required: true, references: Bin.binNumber }
      - { name: ratio, type: decimal, required: false, min_exclusive: 0, max: 100, integer_digits: 3, decimal_digits: 1, note: "比率（%）。空欄可。旧システムの KONGO_HIRITSU" }
      - { name: unitQuantity, type: decimal, required: false, min: 0, integer_digits: 5, decimal_digits: "そのビンの小数桁（decimalPlaces）まで", note: "画面で入力した単位量。空欄可。旧システムの HAIGO_RYO" }
      - { name: tableUnitQuantity, type: decimal, required: false, note: "配合表単位量。「配合表単位量に反映」の結果（u2）。帳票・納入書・計算が使う。旧システムの TANNI_RYO" }
    constraints:
      - 主キーは、配合番号とビン番号の組。
      - 比率・単位量・配合表単位量が、すべて空欄の行は、作らない。
      - 使用を外したビンの行は、配合を保存するときに消す。
      - 保存する配合表単位量は、保存する比率・単位量を u2 の反映に通した結果と、10 進の数値として一致していること（丸めない全桁の文字で持つ。BR12.4）。例外: 修正で、使用中のすべてのビンの比率・単位量が保存済みと同じときは、送られた配合表単位量を使わず、保存済みの値を残す。
    relationships:
      - { from: MixBinLine, to: Mix, cardinality: many-to-one }
      - { from: MixBinLine, to: Bin, cardinality: many-to-one }

  - name: CompanySetting
    owner: Settings
    description: 帳票に印字する会社名・工場名。アプリ全体で 1 件。
    attributes:
      - { name: settingKey, type: text, required: true, unique: true, default: "company", note: "1 件だけなので、固定の値" }
      - { name: companyName, type: text, required: false, max_length: 50, note: "会社名。納入書の製造会社名と、単位量計量印字記録の右上" }
      - { name: factoryName, type: text, required: false, max_length: 50, note: "工場名。納入書" }
    constraints:
      - 会社名と工場名は、どちらも空欄にできる（片方が空でも、両方空でも保存できる）。
    relationships: []

  - name: ReportCriteria
    owner: Settings
    description: 単位量計量印字記録の合否判定基準（区分ごとの ±%）と、差の小数桁。アプリ全体で 1 件。
    attributes:
      - { name: settingKey, type: text, required: true, unique: true, default: "report-criteria" }
      - { name: cementThreshold, type: decimal, required: true, min: 0, default: "0", note: "区分 1 セメント" }
      - { name: admixtureThreshold, type: decimal, required: true, min: 0, default: "0", note: "区分 2 混和材" }
      - { name: waterThreshold, type: decimal, required: true, min: 0, default: "0", note: "区分 3 水" }
      - { name: fineAggregateThreshold, type: decimal, required: true, min: 0, default: "0", note: "区分 4 細骨材" }
      - { name: coarseAggregateThreshold, type: decimal, required: true, min: 0, default: "0", note: "区分 5 粗骨材" }
      - { name: chemicalThreshold, type: decimal, required: true, min: 0, default: "0", note: "区分 6 混和剤" }
      - { name: differenceDigits, type: integer, required: true, min: 0, max: 2, default: 0, note: "差（%）の小数桁" }
    constraints:
      - 基準は 0 以上。整数 3 桁・小数 2 桁以内。[assumption]
      - まだ保存されていないときは、すべて 0・差の桁 0 を返す（Q2: A）。
    relationships: []

  - name: UsageReport
    owner: MasterData
    description: 契約・配合・ビンが「どこで何件使われているか」の答え。削除・更新の前に使う（C7）。保存はしない。
    attributes:
      - { name: total, type: integer, required: true, min: 0 }
      - { name: byUsedBy, type: "UsedByCount[]", required: true, note: "使っているものの種類ごとの件数。0 件の種類は含めない。優先度の高い順（動荷重・出荷実績・出荷予定・配合表）" }
    constraints:
      - 件数 0 の種類は、結果に含めない。
    relationships: []
```

## 人が読む要約

- 保存するものは 6 つ。契約（Contract）、配合（Mix）と配合のビン別の値（MixBinLine）、計量ビン（Bin）、会社名・工場名（CompanySetting）、合否判定基準と差の桁（ReportCriteria）。使用状況（UsageReport）は、答えるだけで保存しない。
- 配合のビン別の値は、使用中のビンについてだけ持つ。配合を消すと、ビン別の値も一緒に消える。
- `components.md` の属性より、項目が増えている（契約の現場住所・備考、配合の呼び強度・スランプ・粗骨材の最大寸法・セメントの種類・細骨材率）。これは `requirements.md` の FR1.1・FR1.2 と旧システム（調査メモ §1.2・§1.3）に合わせたもの。
- 設定は、旧システムでは「キーと値」の表（M_SETTEI）だった。新しい作りでは、会社名・工場名と、基準・差の桁の 2 件に分ける（ADR-005 のとおり、変わる理由が別）。
- 取り込み（C9）は、`ImportableTables` の表のうち、この一覧の 6 つを、元の値のまま入れる。比率が 0 の行は空欄として取り込む。

## Assumptions & Open Questions

- 契約・配合・ビン記号の重複を大文字小文字で同一視するのは、`components.md` の記述による。旧システムの契約コード・配合番号の重複判定が同じかは、調査メモに明記がない。[assumption]
- 会社名・工場名の上限 50 文字は、施工者名・現場名（50 文字）に合わせた仮の値。必須にはしない（片方・両方が空の納入書の動きが、AC2.4.4 で決まっているため）。[assumption]
- 基準の桁（整数 3 桁・小数 2 桁）は、旧システムの帳票条件画面の欄に合わせた仮の値。調査メモには、0 以上としか書いていない。[assumption]
- ビンの区分を、使用中のビンで変えられるかは、調査メモに明記がない。旧システムと同じく、変えられるものとして扱う（区分ごとの上限だけ守る）。[assumption]
