# 部品の分け方（コンポーネントカタログ）— 出荷処理の Web システム刷新

元になった資料: `requirements.md`、`stories.md`（US1.1〜US8.2）、`team-practices.md`、`domain-design-questions.md` の回答（Q1〜Q5）、`mockups.md`（画面の構成）。決めた理由は `decisions.md`（ADR）に書いた。

この段階で決めないこと: 何台のサーバーに分けるか（Units Generation）、使う言語・ライブラリ・データベースの製品（あとの設計の段階）、項目の型と桁（Functional Design）。

## 部品のカタログ（機械が読む形）

```yaml
components:
  - name: Identity
    summary: ログインと、管理者・一般の権限の判定
    behaviour: >
      利用者名とパスワードで利用者を確認する。パスワードは元に戻せない形で保存し、ログや画面に出さない。
      ログアウトと、無操作 30 分での自動ログアウトを扱う。利用者は管理者 1 人と一般 1 人を初期データで用意し、
      パスワードは起動時の設定（環境変数）で決める。ほかの部品に、現在の利用者の権限（管理者か一般か）を答える。
    responsibilities:
      - 利用者の確認（ログイン・ログアウト・セッションの期限）
      - 権限の判定（管理者だけができる操作の判定の元になる）
    depends_on: []
    dependents:
      - component: MasterData
        interaction: マスタの登録・変更・削除を、管理者だけに許す
      - component: Settings
        interaction: 設定の変更を、管理者だけに許す
      - component: WebInterface
        interaction: ログインの画面と、ログインしていない場合の移動
    external_dependencies:
      - name: 利用者の保存先（データベース）
        kind: database
        purpose: 利用者名・権限・パスワードの保存
    entities:
      - name: User
        identifier: userName
        attributes: [userName, role, passwordHash]

  - name: MasterData
    summary: 契約（現場）・配合・計量ビンのマスタの管理
    behaviour: >
      契約・配合・計量ビンの登録・変更・削除を扱う（管理者だけ。一般は見るだけ）。
      重複（契約コード・配合番号・ビン記号は大文字小文字を同一視）と、桁・文字の種類を検査する。
      区分ごとのビンの数の上限（セメント 1・混和材 2・水 1・細骨材 3・粗骨材 3・混和剤 3）を守る。
      配合では、比率と単位量から配合表単位量を作る「反映」を、ReportCalculation に頼んで行い、
      反映していない配合は保存しない。出荷予定・出荷実績・動荷重で使われているマスタは、削除させない（削除の見張りで確かめる。ADR-007）。
    responsibilities:
      - 契約・配合・配合ごとのビン別の値・計量ビンの保存と検査
      - 配合表単位量への反映の結果の保存
      - 使用中のマスタの削除の拒否
    depends_on:
      - component: Identity
        interaction: 管理者かどうかを判定する
        style: sync
      - component: ReportCalculation
        interaction: 配合表単位量への反映の計算を頼む
        style: sync
    dependents:
      - component: ShippingPlan
        interaction: 予定の契約・配合を参照する
      - component: DynamicLoad
        interaction: 計量ビンを参照する
      - component: Reporting
        interaction: 配合・ビン・契約を読む
      - component: WebInterface
        interaction: マスタの 3 画面
    external_dependencies:
      - name: マスタの保存先（データベース）
        kind: database
        purpose: 契約・配合・ビンの保存
    entities:
      - name: Contract
        identifier: contractCode
        attributes: [contractCode, contractorName, siteName, phone]
      - name: Mix
        identifier: mixNumber
        attributes: [mixNumber, mixName, volumeSurcharge, remarks]
      - name: MixBinLine
        identifier: mixNumber + binNumber
        attributes: [mixNumber, binNumber, ratio, unitQuantity, tableUnitQuantity]
        references:
          - entity: Bin
            owned_by: MasterData
            relationship: 配合のビン別の値は、1 つの計量ビンを指す
      - name: Bin
        identifier: binNumber
        attributes: [binNumber, category, materialName, binSymbol, decimalPlaces, isInUse]

  - name: Settings
    summary: 会社名・工場名と、帳票の合否判定基準・差の桁の設定
    behaviour: >
      会社名・工場名を保存し、納入書と単位量計量印字記録に出す値を答える。
      合否判定基準 6 つ（セメント・混和材・水・細骨材・粗骨材・混和剤）と差の桁（0〜2）を保存する。
      変更と保存は管理者だけ。一般は保存済みの値を読むだけ。保存済みの基準が未設定のときの初期値を持つ。
    responsibilities:
      - 会社名・工場名の保存と提供
      - 合否判定基準・差の桁の保存と提供
    depends_on:
      - component: Identity
        interaction: 管理者かどうかを判定する
        style: sync
    dependents:
      - component: Reporting
        interaction: 会社名・工場名・基準・差の桁を読む
      - component: WebInterface
        interaction: 設定の画面と、帳票の条件の画面
    external_dependencies:
      - name: 設定の保存先（データベース）
        kind: database
        purpose: 設定の保存
    entities:
      - name: CompanySetting
        identifier: settingKey
        attributes: [settingKey, companyName, factoryName]
      - name: ReportCriteria
        identifier: settingKey
        attributes: [settingKey, cementThreshold, admixtureThreshold, waterThreshold, fineAggregateThreshold, coarseAggregateThreshold, chemicalThreshold, differenceDigits]

  - name: ShippingPlan
    summary: 出荷予定の登録・変更・削除・一覧
    behaviour: >
      出荷日・契約・配合・予定数量・開始時刻・備考で予定を登録する。出荷No・枝番を、保存の処理の中で振る
      （同じ出荷日・同じ契約があれば同じ出荷Noで枝番を進め、なければその日の最大＋1。999 を超えたらエラー。ADR-004）。
      同じ出荷日・契約・配合の重複を拒否する。修正できるのは予定数量・開始時刻・備考だけ。
      出荷指示配合値（ビン別の指示値）を持つ。実績（伝票）がある予定は削除させない（削除の見張り。ADR-007）。
    responsibilities:
      - 出荷予定と出荷指示配合値の保存と検査
      - 出荷No・枝番の採番
      - 伝票がある予定の削除の拒否
    depends_on:
      - component: MasterData
        interaction: 予定の契約・配合・ビンが存在するかを確かめる
        style: sync
    dependents:
      - component: ShippingRecord
        interaction: 伝票の元になる予定を参照する
      - component: Reporting
        interaction: 予定の指示値・予定数量を読む
      - component: WebInterface
        interaction: 出荷予定の画面
    external_dependencies:
      - name: 出荷予定の保存先（データベース）
        kind: database
        purpose: 予定と出荷指示配合値の保存
    entities:
      - name: ShippingPlanEntry
        identifier: shipDate + shipNo + branchNo
        attributes: [shipDate, shipNo, branchNo, contractCode, mixNumber, plannedQuantity, startTime, remarks]
        references:
          - entity: Contract
            owned_by: MasterData
            relationship: 予定は 1 つの契約に属する
          - entity: Mix
            owned_by: MasterData
            relationship: 予定は 1 つの配合を使う
      - name: InstructionMixValue
        identifier: shipDate + shipNo + branchNo + binNumber
        attributes: [shipDate, shipNo, branchNo, binNumber, instructionValue]
        references:
          - entity: ShippingPlanEntry
            owned_by: ShippingPlan
            relationship: 指示値は 1 つの予定に属する
          - entity: Bin
            owned_by: MasterData
            relationship: 指示値は 1 つの計量ビンを指す

  - name: ShippingRecord
    summary: 出荷実績（伝票）の登録・変更・削除・一覧
    behaviour: >
      その日の予定を選び、車番・製造量・発時刻で伝票を登録する。契約と配合は予定から入る。
      伝票No（予定ごとの最大＋1）と当日伝票累計台数（その日の最大＋1）を、保存の処理の中で振る（ADR-004）。
      製造量は 0 より大きく、整数 2 桁・小数 2 桁まで。修正できるのは車番・製造量・発時刻だけ。
      動荷重（バッチ）がある伝票は削除させない（削除の見張り。ADR-007）。
    responsibilities:
      - 伝票の保存と検査
      - 伝票No・当日伝票累計台数の採番
      - バッチがある伝票の削除の拒否
    depends_on:
      - component: ShippingPlan
        interaction: 伝票の元になる予定を読み、その日の予定の有無を確かめる
        style: sync
    dependents:
      - component: DynamicLoad
        interaction: バッチの元になる伝票を参照する
      - component: Reporting
        interaction: 伝票・製造量・発時刻・車番を読む
      - component: WebInterface
        interaction: 出荷実績の画面
    external_dependencies:
      - name: 出荷実績の保存先（データベース）
        kind: database
        purpose: 伝票の保存
    entities:
      - name: Slip
        identifier: shipDate + shipNo + branchNo + slipNo
        attributes: [shipDate, shipNo, branchNo, slipNo, dailySlipCount, vehicleNumber, quantity, departureTime]
        references:
          - entity: ShippingPlanEntry
            owned_by: ShippingPlan
            relationship: 伝票は 1 つの予定に属する

  - name: DynamicLoad
    summary: 動荷重（バッチごとの設定値・計量値・表面水率）の登録・変更・削除・一覧
    behaviour: >
      伝票ごとに、バッチの計量時刻・練量と、ビンごとの設定値・計量値・表面水率を保存する。
      当日累計バッチ数はその出荷日の中、バッチ数はその伝票の中で重複させない。採番の初期値は最大＋1（変更できる。ADR-004）。
      設定値と計量値は、行ごとに「両方入力」か「両方空欄」。表面水率は骨材の区分のビンだけ。
      更新は、そのバッチの行をいったんすべて消して、設定値のある行だけを入れ直す。削除に制限はない。
    responsibilities:
      - バッチとビン別の明細の保存と検査
      - 当日累計バッチ数・バッチ数の重複の防止
    depends_on:
      - component: ShippingRecord
        interaction: バッチの元になる伝票を読み、その日の伝票の有無を確かめる
        style: sync
      - component: MasterData
        interaction: 計量ビン（区分・小数桁）を参照する
        style: sync
    dependents:
      - component: Reporting
        interaction: バッチと明細を読む
      - component: WebInterface
        interaction: 動荷重の画面
    external_dependencies:
      - name: 動荷重の保存先（データベース）
        kind: database
        purpose: バッチと明細の保存
    entities:
      - name: Batch
        identifier: shipDate + shipNo + branchNo + slipNo + batchNo
        attributes: [shipDate, shipNo, branchNo, slipNo, batchNo, dailyBatchCount, weighTime, batchVolume]
        references:
          - entity: Slip
            owned_by: ShippingRecord
            relationship: バッチは 1 つの伝票に属する
      - name: BatchLine
        identifier: shipDate + shipNo + branchNo + slipNo + batchNo + binNumber
        attributes: [shipDate, shipNo, branchNo, slipNo, batchNo, binNumber, settingValue, measuredValue, surfaceWaterRate]
        references:
          - entity: Batch
            owned_by: DynamicLoad
            relationship: 明細は 1 つのバッチに属する
          - entity: Bin
            owned_by: MasterData
            relationship: 明細は 1 つの計量ビンを指す

  - name: ReportCalculation
    summary: 数値の計算だけを行う部品（配合表単位量への反映・順算・逆算・判定・納入書の計算項目）
    behaviour: >
      入力を受け取り、結果の数値だけを返す。データの保存も、画面も、ほかの部品も知らない。
      すべての計算は、10 進数で、四捨五入は「0 から遠ざかる向き」（0.5 は切り上げ、-0.5 は -1）。
      丸める桁は、ビンの小数桁（〔A〕〔B〕は小数桁＋1）。式は `legacy-investigation.md` §3 のとおり
      （配合表単位量への反映、順算の容積保証・表面水補正・容量変更・設定値・設定値単位量、〔A〕〔B〕・差・合否の判定、
      逆算、納入書の累計・コンクリートの種類・セメントの種類・水セメント比・水結合材比）。
      同じ入力からは、いつも同じ数値が出る。
    responsibilities:
      - 旧システムと同じ数値を出す計算の規則のすべて
      - 丸め・桁の扱いの一本化
    depends_on: []
    dependents:
      - component: MasterData
        interaction: 配合表単位量への反映の計算
      - component: Reporting
        interaction: 帳票の数値の計算
    external_dependencies: []
    entities: []

  - name: Reporting
    summary: 帳票の組み立て（単位量計量印字記録・納入書の中身を作る）
    behaviour: >
      出荷日の範囲・出荷No の範囲で、対象の伝票を集める（出荷No は 001・001-01・001-01-02 の形）。
      伝票・バッチ・配合・ビン・設定を読んで ReportCalculation に渡し、帳票の中身（行・列・ページ・警告）を作る。
      ビンを列に割り当てる（細骨材①②③のように、ビン記号の順に区分ごとの列へ）。列に入らないビンの値は、警告に出す。
      条件に合う伝票がなければ、0 件として返す。2 ページ目以降のタイトルには「（つづき）」を付ける。
      納入書の宛先（施工者名＋半角空白＋「殿」）・納入年月日の書式・会社名・工場名も組み立てる。
    responsibilities:
      - 帳票の対象の絞り込みと並べ方
      - 帳票の列の割り当てと警告
      - 帳票の中身（画面にも印刷にも使う形）の作成
    depends_on:
      - component: MasterData
        interaction: 配合・ビン・契約を読む
        style: sync
      - component: Settings
        interaction: 会社名・工場名・基準・差の桁を読む
        style: sync
      - component: ShippingPlan
        interaction: 予定の指示値・予定数量を読む
        style: sync
      - component: ShippingRecord
        interaction: 伝票を読む
        style: sync
      - component: DynamicLoad
        interaction: バッチと明細を読む
        style: sync
      - component: ReportCalculation
        interaction: 数値の計算を頼む
        style: sync
    dependents:
      - component: WebInterface
        interaction: 帳票の画面の表示・印刷
    external_dependencies: []
    entities: []

  - name: WebInterface
    summary: 画面（ログインからマスタ・出荷・帳票まで）と、キーボード・入力チェック・確認の動き
    behaviour: >
      全画面で、Enter は次の入力欄へ移るだけで登録は送信しない。登録ボタンは処理中だけ押せない。
      入力チェックの結果・確認のダイアログ・一覧の 3 つの状態（読み込み中・0 件・失敗）を出す。
      ログインしていなければログイン画面へ移し、ログイン後に元の画面へ戻す。無操作 30 分でログイン画面へ戻す。
      帳票は、紙面と同じ配置・列順で表示し、拡大率とページ送りを持ち、ブラウザの印刷機能で印刷できる。
      画面の幅は、スマートフォン（360px 以上）とパソコンの 2 段階。
    responsibilities:
      - 11 画面の表示と操作（`mockups.md`）
      - 入力の形式の検査の表示、確認、メッセージ
      - 帳票の用紙の形の表示と印刷
    depends_on:
      - component: Identity
        interaction: ログイン・ログアウトと権限による表示の切り替え
        style: sync
      - component: MasterData
        interaction: マスタの画面
        style: sync
      - component: Settings
        interaction: 設定の画面と、帳票の条件の画面
        style: sync
      - component: ShippingPlan
        interaction: 出荷予定の画面
        style: sync
      - component: ShippingRecord
        interaction: 出荷実績の画面
        style: sync
      - component: DynamicLoad
        interaction: 動荷重の画面
        style: sync
      - component: Reporting
        interaction: 帳票の画面
        style: sync
    dependents: []
    external_dependencies:
      - name: ブラウザ（画面の表示と印刷）
        kind: other
        purpose: 画面の表示とブラウザの印刷機能
    entities: []
```

## 部品の図

```mermaid
graph TD
  WebInterface --> Identity
  WebInterface --> MasterData
  WebInterface --> Settings
  WebInterface --> ShippingPlan
  WebInterface --> ShippingRecord
  WebInterface --> DynamicLoad
  WebInterface --> Reporting
  Reporting --> MasterData
  Reporting --> Settings
  Reporting --> ShippingPlan
  Reporting --> ShippingRecord
  Reporting --> DynamicLoad
  Reporting --> ReportCalculation
  DynamicLoad --> ShippingRecord
  DynamicLoad --> MasterData
  ShippingRecord --> ShippingPlan
  ShippingPlan --> MasterData
  MasterData --> Identity
  MasterData --> ReportCalculation
  Settings --> Identity
```

矢印は「呼ぶ」向き。循環はない。削除の見張り（使用中のマスタ・予定・伝票を消させない）は、矢印を逆向きに足さず、登録の仕組みで行う（ADR-007）。

## 部品の一覧

| 部品 | 目的 | 呼ぶ相手 | 呼ばれる側 | 持つエンティティ |
|---|---|---|---|---|
| Identity | ログインと権限 | なし | MasterData, Settings, WebInterface | User |
| MasterData | 契約・配合・計量ビン | Identity, ReportCalculation | ShippingPlan, DynamicLoad, Reporting, WebInterface | Contract, Mix, MixBinLine, Bin |
| Settings | 会社名・工場名、基準・差の桁 | Identity | Reporting, WebInterface | CompanySetting, ReportCriteria |
| ShippingPlan | 出荷予定 | MasterData | ShippingRecord, Reporting, WebInterface | ShippingPlanEntry, InstructionMixValue |
| ShippingRecord | 出荷実績（伝票） | ShippingPlan | DynamicLoad, Reporting, WebInterface | Slip |
| DynamicLoad | 動荷重（バッチ） | ShippingRecord, MasterData | Reporting, WebInterface | Batch, BatchLine |
| ReportCalculation | 数値の計算 | なし | MasterData, Reporting | なし |
| Reporting | 帳票の組み立て | MasterData, Settings, ShippingPlan, ShippingRecord, DynamicLoad, ReportCalculation | WebInterface | なし |
| WebInterface | 画面と操作 | Identity, MasterData, Settings, ShippingPlan, ShippingRecord, DynamicLoad, Reporting | なし | なし |

## エンティティの持ち主

| エンティティ | 持ち主 | 識別子 | 項目の名前 | 参照 |
|---|---|---|---|---|
| User | Identity | userName | userName, role, passwordHash | なし |
| Contract | MasterData | contractCode | contractCode, contractorName, siteName, phone | なし |
| Mix | MasterData | mixNumber | mixNumber, mixName, volumeSurcharge, remarks | なし |
| MixBinLine | MasterData | mixNumber + binNumber | mixNumber, binNumber, ratio, unitQuantity, tableUnitQuantity | Bin（MasterData） |
| Bin | MasterData | binNumber | binNumber, category, materialName, binSymbol, decimalPlaces, isInUse | なし |
| CompanySetting | Settings | settingKey | settingKey, companyName, factoryName | なし |
| ReportCriteria | Settings | settingKey | settingKey, 基準 6 つ, differenceDigits | なし |
| ShippingPlanEntry | ShippingPlan | shipDate + shipNo + branchNo | shipDate, shipNo, branchNo, contractCode, mixNumber, plannedQuantity, startTime, remarks | Contract, Mix（MasterData） |
| InstructionMixValue | ShippingPlan | shipDate + shipNo + branchNo + binNumber | …, instructionValue | ShippingPlanEntry, Bin |
| Slip | ShippingRecord | shipDate + shipNo + branchNo + slipNo | …, dailySlipCount, vehicleNumber, quantity, departureTime | ShippingPlanEntry |
| Batch | DynamicLoad | 伝票の識別子 + batchNo | …, dailyBatchCount, weighTime, batchVolume | Slip |
| BatchLine | DynamicLoad | バッチの識別子 + binNumber | …, settingValue, measuredValue, surfaceWaterRate | Batch, Bin |

項目の型・桁・取りうる値・件数の関係（1 対多など）は、Functional Design で決める。

## 外部への依存（データベースなど）

| 部品 | 依存先 | 種類 | 目的 |
|---|---|---|---|
| Identity | 利用者の保存先 | database | 利用者・権限・パスワードの保存 |
| MasterData | マスタの保存先 | database | 契約・配合・ビンの保存 |
| Settings | 設定の保存先 | database | 設定の保存 |
| ShippingPlan | 出荷予定の保存先 | database | 予定と指示値の保存 |
| ShippingRecord | 出荷実績の保存先 | database | 伝票の保存 |
| DynamicLoad | 動荷重の保存先 | database | バッチと明細の保存 |
| WebInterface | ブラウザ | other | 画面の表示と印刷 |

保存先は、論理的に分けて書いた。実際に 1 つのデータベースにまとめるか、保存先の製品は何かは、あとの設計の段階で決める。番号の振り方（最大＋1）は、同じ取引（トランザクション）の中で行う必要があるため、同じデータベースを使う前提が強い。

## 理由（なぜ別の部品にしたか）

| 部品 | 別にした理由 |
|---|---|
| Identity | 利用者と権限は、業務のデータと変わる理由・頻度が違う（旧アプリにない新しい要件）。ほかの部品は、「管理者か」の判定だけを頼る |
| MasterData | 契約・配合・ビンは、管理者が整える「基準のデータ」。変わる頻度が低く、出荷のデータとは、持ち主も権限も違う |
| Settings | 会社名・工場名、基準・差の桁は、帳票の見た目や判定にだけ効く設定。マスタと保存の仕方・権限は似ているが、変わる理由（帳票の方針）が別（ADR-005） |
| ShippingPlan | 予定は、実績より前の計画。採番の規則（出荷No・枝番）と重複の規則が固有 |
| ShippingRecord | 伝票は、実際の出荷の記録。採番（伝票No・当日伝票累計台数）と、予定への依存が固有 |
| DynamicLoad | バッチは、伝票より細かい計量の記録。画面・規則（当日累計バッチ数の重複禁止、明細の入れ替え）が別（ADR-003） |
| ReportCalculation | 数値が旧システムと同じことが最重要の要件。計算だけを、データと画面から切り離して、単独で確かめられるようにする（ADR-002） |
| Reporting | 帳票の対象の絞り込み・列の割り当て・警告は、計算の規則とは別の関心事。画面の見た目からも切り離す |
| WebInterface | 画面と操作（Enter の動き・確認・状態）は、業務の規則と変わる理由が別 |

### 代替案（採らなかった分け方）

- 帳票の計算を、Reporting の中に入れる案: 部品は 1 つ少ないが、計算だけの確認がしにくくなる。（Q1、ADR-002）
- 動荷重を、ShippingRecord に含める案: 部品は少ないが、1 つが大きくなる。（Q2、ADR-003）
- 番号の振り方を、共通の部品にする案: 規則は 1 か所になるが、各部品の保存と同じ取引の中で呼ぶ必要がある。（Q3、ADR-004）
- 設定を、MasterData に含める案。（Q4、ADR-005）
- 取り込みを、アプリの部品にする案。（Q5、ADR-006）

## Assumptions & Open Questions

- 項目の名前は、英語のキャメルケースの仮の名前。確定は Functional Design。[assumption]
- 保存先を 1 つにまとめるかは、あとの設計の段階で決める。採番の取引のため、まとめる前提が強い。[assumption]
- WebInterface の中を、さらに画面ごとの部品に分けるかは、ここでは決めない。[assumption]
- 「保存済みの基準が未設定のときの初期値」は、Settings が持つ。値は、Functional Design で決める。（`stories.md` の前提と、Refined Mockups のレビュー指摘 R-05 の続き）[assumption]
- Mix の `remarks`（配合マスタの備考）は、納入書の備考 2 行目の元として足した。（Refined Mockups のレビューの指摘。`requirements.md` の FR6.1）[assumption]
