# 取り決め（契約）のまとめ — 出荷処理の Web システム刷新

元になった資料: `unit-of-work.md`、`unit-of-work-dependency.md`、`components.md`、`decisions.md`（ADR-004・007・008）、`requirements.md`、`contract-design-questions.md` の回答（Q1〜Q4）、`mockups.md`、`stories.md`。

## 決まっていること

- 1 つのアプリ（データベースは 1 つ）なので、ユニットの間の取り決めは、同じプログラムの中の呼び出し。入力・出力・エラーの形を、言語に依存しない形（表と項目の名前）で定める。（Q1: A）
- ブラウザとアプリの間は、HTTP の取り決めとして OpenAPI で定める。画面の作り方によらず、突き合わせのテストからも同じ操作を呼べる。（Q2: A）
- 版は付けない。変えるときは、使う側のユニットと取り決めのテストを、同じ変更の中で直す。項目を足すだけの変更は、使う側が知らない項目を無視するので安全。（Q3: A）
- エラーは、共通の「結果」の形 1 つ。（Q4: A）
- 取り決めは、提供するユニットが持つ。
- 項目の型・桁・取りうる値の最終形は、Functional Design で決める。ここでは、名前と、渡す内容を決める。

## 取り決めの一覧

| # | 提供するユニット | 使う側 | 方法 | 持ち主 |
|---|---|---|---|---|
| C0 | u1-foundation | u3〜u7 | 共通の「結果」の形（共有の型）。u2 は使わない（C2 は自分の形を持つ）。u8 は HTTP（C8）の本文として読むだけで、コードの上では使わない | u1 |
| C1 | u1-foundation | u3-master | 同じプログラムの中の呼び出し（権限の判定） | u1 |
| C2 | u2-calculation | u3-master、u7-reporting、u8-dev-tools | 同じプログラムの中の呼び出し（数値の計算）。u2 は、何も必要としない（C0 にも依存しない） | u2 |
| C10 | u1-foundation | u3〜u7（画面） | 共通の画面の枠（部品の取り決め） | u1 |
| C3 | u3-master | u4、u6、u7、u8 | 同じプログラムの中の呼び出し（マスタ・設定の参照） | u3 |
| C4 | u4-shipping-plan | u5、u7 | 同じプログラムの中の呼び出し（予定の参照） | u4 |
| C5 | u5-shipping-record | u6、u7 | 同じプログラムの中の呼び出し（伝票の参照） | u5 |
| C6 | u6-dynamic-load | u7 | 同じプログラムの中の呼び出し（バッチの読み出し） | u6 |
| C7 | u3、u4、u5（受け付ける側） | u4→u3、u6→u3、u5→u4、u6→u5（見張りを登録する側。どれも、宣言済みの依存の矢印の向き） | 登録の仕組み（使用中の確認。ADR-007） | 受け付ける側のユニット |
| C8 | u1〜u7（それぞれの操作） | External: ブラウザ（画面）。突き合わせのテスト（u8） | HTTP（OpenAPI） | 提供するユニット。共通の部分は u1 |
| C9 | u3、u4、u5、u6（表の持ち主） | u8-dev-tools（取り込み） | 共有のデータの形（shared-schema） | 表の持ち主のユニット |

「External: ブラウザ」は、システムの外のプログラム（利用者のブラウザ）が使う境界という意味。C9 は、アプリの外の道具（u8）が、同じデータベースに書き込む境界。

## C0 共通の「結果」の形

```yaml
shared-schema:
  name: Result
  owner: u1-foundation
  description: 取り決めのすべての呼び出しが返す、成功か失敗かの形。
  fields:
    ok: boolean                       # 成功なら true
    value: any                        # 成功のときの中身（取り決めごとに決まる）。失敗のときは空
    errors:                           # 失敗のときの一覧（成功なら空）
      - kind: enum                    # 下の種類
        field: string                 # どの項目か（項目に結びつかないときは空）
        message: string               # 利用者に知らせる文（日本語）
        details: object               # 付け足しの値（件数・既存の番号など。種類ごとに決まる）
    warnings:                         # 成功でも知らせたいこと（空でもよい）。形は errors と同じ
      - { kind: string, field: string, message: string, details: object }
  error_kinds:
    - invalid_input                   # 入力の誤り（必須・桁・文字の種類・範囲）
    - duplicate                       # 重複（details: 既存の番号）
    - in_use                          # 使用中のため削除できない（details: 使われている件数と、使っているものの種類）
    - forbidden                       # 権限がない
    - unauthenticated                 # ログインしていない／期限切れ
    - not_found                       # 対象が見つからない（ほかで削除された、など）
    - conflict                        # 状態が合わない（反映していない配合の登録、番号の範囲外など）
    - unexpected                      # 想定外の失敗（詳細はサーバーの記録にだけ残す）
  rules:
    - 呼び出す側は、知らない error_kinds を unexpected と同じに扱う。
    - 画面に出す文（message）は、`mockups.md` と `stories.md` の文に合わせる。
    - 項目ごとのエラーは、field に項目名（`components.md` の attributes の名前）を入れる。
    - unauthenticated のとき、無操作で期限が切れた場合は、details に reason = expired を入れる（それ以外のときは reason は付けない。u1 の Functional Design で追加）。
    - C0 の型は u1 が持つ。u2-calculation は、u1 に依存しないため、この型を使わず、C2 で自分の形（CalculationOutcome）を持つ。呼び出す側（u3、u7）が、C2 の失敗を `invalid_input` に直して返す。
```

## C1 権限の判定（u1 → u3）

```yaml
shared-schema:
  name: AuthorizationCheck
  owner: u1-foundation
  provider: u1-foundation
  consumer: u3-master
  operation: requireAdmin
  input: { }                          # 現在の利用者は、呼び出しの文脈から取る
  output: Result<void>
  failures: [unauthenticated, forbidden]
  note: 管理者だけができる操作（マスタ・設定の登録・変更・削除）の前に、u3 が呼ぶ。出荷・帳票の操作は、権限による違いがないので呼ばない。（ADR-008）
```

## C2 数値の計算（u2 → u3、u7、u8）

数値は、すべて 10 進数。四捨五入は「0 から遠ざかる向き」。入力が足りない・不正のときは、`invalid_input` を返す。計算は、保存・画面を知らず、同じ入力から同じ数値を返す。

10 進の入力は、文字列で渡す。書式は `-?(0|[1-9][0-9]*)(\.[0-9]+)?`（指数表記・先頭の + ・先頭の不要な 0〔`007`〕は失敗）、有効数字 28 桁以内、40 文字以内（u2 の tech-stack-decisions.md、コード生成で追記）。

```yaml
shared-schema:
  name: Calculation
  owner: u2-calculation
  provider: u2-calculation
  consumers: [u3-master, u7-reporting, u8-dev-tools]
  outcome_shape:                               # u2 自身の結果の形（C0 の Result は使わない。u2 は u1 に依存しない）
    CalculationOutcome:
      ok: boolean
      value: any                               # 成功のときの中身
      problems:                                # 失敗のときの一覧
        - { field: string, message: string }
  operations:
    - name: reflectMixUnitQuantities           # 配合表単位量への反映（US2.2）
      input:
        bins: [{ binNumber, category, decimalPlaces, ratio, unitQuantity }]   # 配合の使用中のビン
      output: CalculationOutcome<{ tableUnitQuantities: [{ binNumber, tableUnitQuantity }] }>
      failures: problems を返す                # 例: 区分内の比率の合計が 100 でない
    - name: computeForward                     # 順算（US6.1）
      input:                                   # 1 バッチ分（u2 の機能設計で、ビンごとにまとめた）
        bins: [{ binNumber, category, decimalPlaces, instructionValue, surfaceWaterRate }]
        volumeSurcharge: decimal
        batchVolume: decimal
      output: CalculationOutcome<{ perBin: [{ binNumber, volumeGuaranteed, rounded, surfaceWaterCorrection, surfaceWaterCorrected, capacityChanged, settingValue, settingUnitQuantity }] }>
      failures: 誤った入力は problems。容積割増・練量が 0 以下は、失敗にせず、該当する結果だけを空欄にする（u2 の規則 BR23.1・BR23.2）
    - name: judge                              # 〔A〕〔B〕・差・合否の判定（US6.1）。u2 の機能設計で、区分ごと→ビンごとに直した（旧システムは列ごとに丸め、計は丸めた後の合計）
      input:
        bins: [{ binNumber, category, decimalPlaces, settingTotal, measuredTotal }]
        quantity: decimal
        volumeSurcharge: decimal
        criteria: { thresholds: { perCategory: decimal }, differenceDigits: integer }
      output: CalculationOutcome<{ perBin: [{ binNumber, category, a, b, differencePercent, passed }], aggregates: [{ category(4|5), a, b, differencePercent, passed }] }>
    - name: computeBackward                    # 逆算（US6.1）。u2 の機能設計で、バッチごとの入力に直した（練量で加重するため）
      input:
        bins: [{ binNumber, category, decimalPlaces }]
        batches: [{ batchVolume, measured: [{ binNumber, value, surfaceWaterRate }] }]
        volumeSurcharge: decimal
      output: CalculationOutcome<{ perBatch: [...], backwardMixValues: [{ binNumber, backwardMixValue }] }>
    - name: assignColumns                      # ビンの列への割り当て（u2 の機能設計で追加。帳票と納入書が共有）
      input: { bins: [{ binNumber, category, usedInMix }] }   # usedInMix ＝ 配合表単位量があるビン。配合のビンを先に、動荷重だけのビンを後ろに詰める
      output: CalculationOutcome<{ placements: [{ binNumber, category, slot }], unplaced: [{ binNumber, reason }] }>
    - name: formatDecimal                      # 表示用の文字への直し（u2 の機能設計で追加。丸めの規則を 1 か所に集める）
      input: { value: decimal, digits: integer }
      output: string
    - name: computeDeliveryNoteItems           # 納入書の計算項目（US6.2）
      input:
        targetSlipKey: string                                # 納入書を出す伝票（u2 の機能設計で追加）
        slips: [{ slipKey, quantity, departureTime, runningCount }]      # 同じ予定の伝票。累計のため（runningCount は同時刻の並びの決め手。u2 の機能設計で追加）
        mixName: string
        mixTableValues: [{ binNumber, category, tableUnitQuantity, decimalPlaces }]
      output: CalculationOutcome<{ cumulativeQuantity, concreteTypeSymbol, cementTypeSymbol, waterCementRatio, waterBinderRatio, mixTable: [{ binNumber, category, slot, tableUnitQuantity, displayText }] }>
      failures: problems を返す                # 例: 呼び方から種類の記号を取れないとき（空欄にする規則は Functional Design）
  rules:
    - 丸める桁は、ビンの小数桁（〔A〕〔B〕は小数桁＋1）。式は `legacy-investigation.md` §3 のとおり。
    - 空欄（null）と 0 を区別する。
    - 入力の並びを変えても、結果は同じになる。
    - 呼び出す側（u3、u7）は、problems を `invalid_input` の errors に直す（field と message はそのまま）。
```

## C3 マスタ・設定の参照（u3 → u4、u6、u7、u8）

```yaml
shared-schema:
  name: MasterReference
  owner: u3-master
  provider: u3-master
  consumers: [u4-shipping-plan, u6-dynamic-load, u7-reporting, u8-dev-tools]
  operations:
    - { name: getContract,     input: { contractCode },          output: "Result<Contract>",      failures: [not_found] }
    - { name: getMix,          input: { mixNumber },             output: "Result<Mix + MixBinLine[]>", failures: [not_found] }
    - { name: listBins,        input: { onlyInUse?: boolean },   output: "Result<Bin[]>" }
    - { name: getBins,         input: { binNumbers },            output: "Result<Bin[]>" }
    - { name: getCompanySetting,  input: { },                    output: "Result<CompanySetting>" }
    - { name: getReportCriteria,  input: { },                    output: "Result<ReportCriteria>" }
    - { name: getMixesAndContracts, input: { mixNumbers, contractCodes }, output: "Result<{ mixes, contracts }>", note: u7 が、1 回でまとめて読むための操作（読む回数を減らす） }
  rules:
    - 参照は読み取りだけ。変更は、画面の操作（C8）からだけ。
    - 設定の保存済みの基準が未設定のときは、初期値を返す（値は Functional Design で決める）。
```

## C4 予定の参照（u4 → u5、u7）

```yaml
shared-schema:
  name: PlanReference
  owner: u4-shipping-plan
  consumers: [u5-shipping-record, u7-reporting]
  operations:
    - { name: getPlan,          input: { shipDate, shipNo, branchNo },  output: "Result<ShippingPlanEntry + InstructionMixValue[]>", failures: [not_found] }
    - { name: listPlansByDate,  input: { shipDate },                    output: "Result<ShippingPlanEntry[]>" }
    - { name: listPlanDates,    input: { },                             output: "Result<date[]>", note: 表示する出荷日の候補（予定がある日。降順） }
    - { name: getPlans,         input: { keys[] },                      output: "Result<ShippingPlanEntry[] + InstructionMixValue[]>", note: u7 がまとめて読む }
  rules:
    - 参照は読み取りだけ。
```

## C5 伝票の参照（u5 → u6、u7）

```yaml
shared-schema:
  name: SlipReference
  owner: u5-shipping-record
  consumers: [u6-dynamic-load, u7-reporting]
  operations:
    - { name: getSlip,          input: { shipDate, shipNo, branchNo, slipNo }, output: "Result<Slip>", failures: [not_found] }
    - { name: listSlipsByDate,  input: { shipDate },                          output: "Result<Slip[]>" }
    - { name: listSlipDates,    input: { },                                   output: "Result<date[]>", note: 実績がある日の候補（降順） }
    - { name: findSlips,        input: { shipDateFrom, shipDateTo, shipNoFrom?, shipNoTo? }, output: "Result<Slip[]>", note: "u7 が条件（出荷日の範囲と、出荷No の範囲。出荷No は 001・001-01・001-01-02 の形で、空欄可。端は含む）で集める。C8 の shipNoFrom・shipNoTo と同じ名前・同じ意味" }
    - { name: listSlipsOfPlan,  input: { shipDate, shipNo, branchNo },        output: "Result<Slip[]>", note: 納入書の累計のため（発時刻順、同時刻は累計台数順） }
  rules:
    - 参照は読み取りだけ。
```

## C6 バッチの読み出し（u6 → u7）

```yaml
shared-schema:
  name: BatchReader
  owner: u6-dynamic-load
  consumers: [u7-reporting]
  operations:
    - { name: listBatchesOfSlips, input: { slipKeys[] }, output: "Result<{ batch: Batch, lines: BatchLine[] }[]>", note: 伝票のまとまりに対して、1 回で読む }
  rules:
    - 参照は読み取りだけ。
```

## C7 削除の見張り（ADR-007）

使用中のものを削除させない仕組み。上流のユニットは、見張りを受け付ける口だけを持ち、下流のユニットが、起動のときに、自分の見張りを登録する。依存の矢印は、逆向きに足さない。

```yaml
shared-schema:
  name: DeletionGuard
  description: 削除の前に、「使われているか」を答える見張りの取り決め。
  guard_port:                           # 見張りを受け付ける口（受け付ける側が持つ）
    register: { input: { targetKind, guard }, output: void }
    usage:                              # 使われている件数を返す（削除の前にも、更新の前にも使う）
      input: { targetKind, key }
      output: "Result<{ total: integer, byUsedBy: [{ usedBy, count }] }>"
    checkDelete:                        # 削除してよいかの確認（usage を使う）
      input: { targetKind, key }
      output: "Result<void>"
      failures: [in_use]                # details: { byUsedBy: [{ usedBy, count }]（件数が 0 のものは含めない。優先度の高い順） }
  guard:                                # 見張り（登録する側が作る）
    usedByCategories:                   # 見張りが数える種類。複数あってよい
      - { usedBy: string, priority: integer }     # priority が大きいほど、利用者への知らせの先頭に出す
    countUsages: { input: { key }, output: "[{ usedBy, count }]" }
  priority_order: [動荷重, 出荷実績, 出荷予定, 配合表]     # 下流ほど先。「実績を先に判定する」（AC2.1.4・AC2.2.6）はこの順で表す
  ports_and_registrations:
    - port_owner: u3-master
      targetKinds: [Contract, Mix, Bin]
      registered_by:
        - { unit: u4-shipping-plan, usage: "予定が契約・配合・指示値のビンとして使っている（出荷予定）。さらに、u4 自身の口（下の u4 の行）で、その予定を使う伝票の件数を数え、同じ見張りの結果に「出荷実績」として足す" }
        - { unit: u6-dynamic-load,  usage: "動荷重の明細がビンを使っている（動荷重。Bin だけ）" }
      note: 伝票は必ず予定に結びつくので、契約・配合を使う伝票は、u4 の見張りが数える。u5 が u3 の口に登録する必要はない（u5 → u3 の依存は作らない）。配合表での使用（配合表単位量）は、u3 自身が数える（配合表）。
    - port_owner: u4-shipping-plan
      targetKinds: [ShippingPlanEntry]
      registered_by:
        - { unit: u5-shipping-record, usage: 予定を使う伝票がある（出荷実績） }
    - port_owner: u5-shipping-record
      targetKinds: [Slip]
      registered_by:
        - { unit: u6-dynamic-load,    usage: 伝票を使うバッチがある（動荷重） }
  update_checks:                        # 更新の前に、usage を使う場面（見張りの口は、削除専用ではない）
    - { story: AC2.2.6 後半, target: Mix,  rule: 使用中の配合で、登録済みの配合表単位量を空欄にして登録するときは、in_use のエラーにして保存しない }
    - { story: AC2.3.5,      target: Bin,  rule: 使用中のビンで、計量値の小数桁を減らして登録するときは、成功にして warnings に警告を入れる。画面は、確認のダイアログの頭に警告を出し、既定を「いいえ」にする }
  rules:
    - 登録は、アプリの起動のときに 1 回行う。登録がないと、削除できてしまうため、起動時に、すべての登録が揃っていることを確かめる。
    - 口は、登録されたすべての見張りを呼び、種類ごとの件数を足し合わせる。件数が 0 の種類は、結果に含めない。結果は、優先度の高い順に並べる。利用者に知らせる文は、先頭の種類から作り、残りは details に持つ。
    - 見張りの確認と削除（または更新）は、同じ取引の中で行う（取引の言葉は、同じデータベースを使う前提の説明。製品は決めていない）。
    - 見張りは読み取りだけで、何も変更しない。
    - 依存の矢印は、見張りの登録のために、逆向きに足さない。登録する側は、必ず、宣言済みの依存の向き（u4→u3、u6→u3、u5→u4、u6→u5）で登録する。
```

## C8 ブラウザとアプリの間（HTTP、OpenAPI）

画面から出す操作の一覧。成功は 200、失敗は、C0 の `errors` と HTTP の状態で返す。HTTP の状態の対応は、`invalid_input` が 400、`unauthenticated` が 401、`forbidden` が 403、`not_found` が 404、`duplicate`・`in_use`・`conflict` が 409、`unexpected` が 500。ログインしていない呼び出しは、ログインと「自分の情報」以外、すべて 401。

```yaml
openapi: 3.0.3
info:
  title: 出荷処理 Web システムの操作（ブラウザとアプリの間）
  version: "1.0"
  description: 1 つのアプリが出す操作。持ち主は、パスごとに、提供するユニット（タグ名）。
tags:
  - { name: u1-foundation }
  - { name: u3-master }
  - { name: u4-shipping-plan }
  - { name: u5-shipping-record }
  - { name: u6-dynamic-load }
  - { name: u7-reporting }
paths:
  /api/auth/login:
    post:
      tags: [u1-foundation]
      summary: ログイン
      requestBody: { content: { application/json: { schema: { $ref: '#/components/schemas/LoginRequest' } } } }
      responses:
        '200': { description: 成功。セッションを開始する }
        '400': { description: 利用者名またはパスワードが違う、空など（invalid_input。どちらが違うかは知らせない。BR1.5。NFR Requirements で 401 から揃えた） }
  /api/auth/logout:
    post:
      tags: [u1-foundation]
      summary: ログアウト
      responses: { '200': { description: 成功 } }
  /api/auth/me:
    get:
      tags: [u1-foundation]
      summary: 現在の利用者名と権限（画面の切り替えと、無操作の期限の確認。ログインの状態の持ち方は、使う言語・ライブラリを決めたあとに決める）
      responses:
        '200': { description: "{ userName, role }" }
        '401': { description: ログインしていない／期限切れ }
  /api/contracts:
    get:  { tags: [u3-master], summary: 契約の一覧, responses: { '200': { description: Contract の一覧 } } }
    post: { tags: [u3-master], summary: 契約の登録（管理者）, responses: { '200': { description: 成功 }, '409': { description: 重複 } } }
  /api/contracts/{contractCode}:
    put:    { tags: [u3-master], summary: 契約の修正（管理者。契約コードは変えられない）, responses: { '200': { description: 成功 } } }
    delete: { tags: [u3-master], summary: 契約の削除（管理者。使用中は 409 の in_use）, responses: { '200': { description: 成功 }, '409': { description: 使用中 } } }
  /api/mixes:
    get:  { tags: [u3-master], summary: 配合の一覧（ビン別の値を含む）, responses: { '200': { description: Mix と MixBinLine の一覧 } } }
    post: { tags: [u3-master], summary: 配合の登録（管理者。配合表単位量が反映済みであること）, responses: { '200': { description: 成功 }, '409': { description: 重複／反映していない } } }
  /api/mixes/{mixNumber}:
    put:    { tags: [u3-master], summary: 配合の修正（管理者）, responses: { '200': { description: 成功 } } }
    delete: { tags: [u3-master], summary: 配合の削除（管理者。使用中は 409）, responses: { '200': { description: 成功 }, '409': { description: 使用中 } } }
  /api/mixes/reflect:
    post:
      tags: [u3-master]
      summary: 配合表単位量への反映（保存しない。計算結果だけを返す）
      responses: { '200': { description: "{ tableUnitQuantities }" }, '400': { description: 比率の合計が 100 でない、など } }
  /api/mixes/{mixNumber}/usage:
    get: { tags: [u3-master], summary: 配合の使用状況（C7 の usage。更新・削除の前の確認に使う）, responses: { '200': { description: "{ total, byUsedBy }" } } }
  /api/bins/{binNumber}/usage:
    get: { tags: [u3-master], summary: 計量ビンの使用状況（C7 の usage。小数桁を減らす警告と、削除の確認に使う）, responses: { '200': { description: "{ total, byUsedBy }" } } }
  /api/bins:
    get:  { tags: [u3-master], summary: 計量ビンの一覧, responses: { '200': { description: Bin の一覧 } } }
    post: { tags: [u3-master], summary: 計量ビンの登録（管理者）, responses: { '200': { description: 成功 }, '409': { description: ビン記号の重複／区分の上限 } } }
  /api/bins/{binNumber}:
    put:    { tags: [u3-master], summary: 計量ビンの修正（管理者。小数桁を減らすときの警告は画面で確認）, responses: { '200': { description: 成功 } } }
    delete: { tags: [u3-master], summary: 計量ビンの削除（管理者。使用中は 409）, responses: { '200': { description: 成功 }, '409': { description: 使用中 } } }
  /api/settings/company:
    get: { tags: [u3-master], summary: 会社名・工場名, responses: { '200': { description: CompanySetting } } }
    put: { tags: [u3-master], summary: 会社名・工場名の変更（管理者）, responses: { '200': { description: 成功 } } }
  /api/settings/report-criteria:
    get: { tags: [u3-master], summary: 合否判定基準・差の桁, responses: { '200': { description: ReportCriteria } } }
    put: { tags: [u3-master], summary: 合否判定基準・差の桁の変更・保存（管理者）, responses: { '200': { description: 成功 } } }
  /api/plans:
    get:
      tags: [u4-shipping-plan]
      summary: 出荷予定の一覧（shipDate で絞る。省略時は、今日があれば今日、なければ一番新しい日）
      parameters: [{ name: shipDate, in: query, schema: { type: string, format: date } }]
      responses: { '200': { description: ShippingPlanEntry の一覧 } }
    post:
      tags: [u4-shipping-plan]
      summary: 出荷予定の登録（出荷No・枝番を振る）
      responses: { '200': { description: "{ shipDate, shipNo, branchNo }" }, '409': { description: 重複（details に既存の番号）／出荷No が 999 を超える } }
  /api/plans/dates:
    get: { tags: [u4-shipping-plan], summary: 表示する出荷日の候補, responses: { '200': { description: 日付の一覧 } } }
  /api/plans/{shipDate}/{shipNo}/{branchNo}:
    put:    { tags: [u4-shipping-plan], summary: 予定の修正（予定数量・開始時刻・備考だけ）, responses: { '200': { description: 成功 } } }
    delete: { tags: [u4-shipping-plan], summary: 予定の削除（伝票があれば 409 の in_use）, responses: { '200': { description: 成功 }, '409': { description: 実績がある } } }
  /api/slips:
    get:
      tags: [u5-shipping-record]
      summary: 出荷実績（伝票）の一覧（shipDate で絞る。省略時は、実績がある最新の日、なければ今日）
      parameters: [{ name: shipDate, in: query, schema: { type: string, format: date } }]
      responses: { '200': { description: Slip の一覧 } }
    post:
      tags: [u5-shipping-record]
      summary: 伝票の登録（伝票No・当日伝票累計台数を振る）
      responses: { '200': { description: "{ slipNo, dailySlipCount }" }, '409': { description: 予定がない／採番の失敗 } }
  /api/slips/dates:
    get: { tags: [u5-shipping-record], summary: 実績がある日の候補, responses: { '200': { description: 日付の一覧 } } }
  /api/slips/{shipDate}/{shipNo}/{branchNo}/{slipNo}:
    put:    { tags: [u5-shipping-record], summary: 伝票の修正（車番・製造量・発時刻だけ）, responses: { '200': { description: 成功 } } }
    delete: { tags: [u5-shipping-record], summary: 伝票の削除（バッチがあれば 409 の in_use）, responses: { '200': { description: 成功 }, '409': { description: 動荷重がある } } }
  /api/batches:
    get:
      tags: [u6-dynamic-load]
      summary: 動荷重のバッチの一覧（shipDate で絞る。省略時は、実績がある最新の日）
      parameters: [{ name: shipDate, in: query, schema: { type: string, format: date } }]
      responses: { '200': { description: Batch の一覧 } }
    post:
      tags: [u6-dynamic-load]
      summary: バッチの登録（明細を含む）
      responses: { '200': { description: 成功 }, '409': { description: 当日累計バッチ数・バッチ数の重複 } }
  /api/batches/{shipDate}/{shipNo}/{branchNo}/{slipNo}/{batchNo}:
    get:    { tags: [u6-dynamic-load], summary: バッチと明細, responses: { '200': { description: Batch と BatchLine の一覧 } } }
    put:    { tags: [u6-dynamic-load], summary: バッチの修正（明細は入れ替え。バッチ数・伝票は変えられない）, responses: { '200': { description: 成功 } } }
    delete: { tags: [u6-dynamic-load], summary: バッチの削除（制限なし）, responses: { '200': { description: 成功 } } }
  /api/reports/unit-weighing:
    get:
      tags: [u7-reporting]
      summary: 単位量計量印字記録の中身（行・列・ページ・警告）。画面にも、突き合わせのテストにも使う
      parameters:
        - { name: shipDateFrom, in: query, required: true, schema: { type: string, format: date } }
        - { name: shipDateTo,   in: query, required: true, schema: { type: string, format: date } }
        - { name: shipNoFrom,   in: query, schema: { type: string } }
        - { name: shipNoTo,     in: query, schema: { type: string } }
        - { name: printCriteria, in: query, schema: { type: boolean, default: true }, description: "合否判定基準を印字するか。省略は true。印字の有無で行数とページ数が変わるため（u7 の設計で追加。2026-12 にユーザーが承認）" }
      responses:
        '200': { description: "帳票の中身（Result の value）。条件に合う伝票が 0 件のときは、ok: true で、value の伝票の一覧が空。画面は、これを見て「条件に合う出荷実績がありません。」を出し、プレビューを開かない" }
        '400': { $ref: '#/components/responses/InvalidInput' }
  /api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}:
    get:
      tags: [u7-reporting]
      summary: 納入書の中身
      responses: { '200': { description: 納入書の中身 }, '404': { description: 伝票が見つからない } }
components:
  responses:                           # すべての操作に共通の失敗の応答。本文は C0 の Result（ok: false と errors）
    InvalidInput:    { description: 入力の誤り（invalid_input）, content: { application/json: { schema: { $ref: '#/components/schemas/Result' } } } }
    Unauthenticated: { description: ログインしていない／期限切れ（unauthenticated）, content: { application/json: { schema: { $ref: '#/components/schemas/Result' } } } }
    Forbidden:       { description: 権限がない（forbidden）, content: { application/json: { schema: { $ref: '#/components/schemas/Result' } } } }
    NotFound:        { description: 対象が見つからない（not_found）, content: { application/json: { schema: { $ref: '#/components/schemas/Result' } } } }
    Conflict:        { description: 重複・使用中・状態の不一致（duplicate、in_use、conflict）, content: { application/json: { schema: { $ref: '#/components/schemas/Result' } } } }
    Unexpected:      { description: 想定外の失敗（unexpected）, content: { application/json: { schema: { $ref: '#/components/schemas/Result' } } } }
  schemas:
    LoginRequest:
      type: object
      required: [userName, password]
      properties: { userName: { type: string }, password: { type: string } }
    Result:
      type: object
      required: [ok]
      properties:
        ok: { type: boolean }
        value: {}
        errors:
          type: array
          items:
            type: object
            properties:
              kind: { type: string, enum: [invalid_input, duplicate, in_use, forbidden, unauthenticated, not_found, conflict, unexpected] }
              field: { type: string }
              message: { type: string }
              details: { type: object }
```

- すべての操作は、共通の失敗の応答（`components.responses` の 400・401・403・404・409・500）を、個別に書かれていなくても返しうる。本文は、すべて C0 の `Result`。
- すべての成功・失敗の本文は、C0 の `Result` の形。上の OpenAPI の要約は、操作の名前・入力・出力・失敗の種類を定める。項目ごとの型・桁・取りうる値は、Functional Design で、各ユニットが確定する。
- 帳票のプレビューで、管理者が基準を保存する動き（US6.1 の AC6.1.6）は、画面が、`PUT /api/settings/report-criteria` のあとに、`GET /api/reports/unit-weighing` を呼ぶ形で実現する。（帳票の中身を作る操作は、保存しない）[assumption]
- 画面の作り方（サーバーが画面を作るか、ブラウザ側のプログラムが作るか）によっては、画面を返すパスが別に増える。それは、使う言語・ライブラリを決めたあとに足す。この一覧は、操作の部分だけを定める。[assumption]

## C9 取り込みのためのデータの形（u3、u4、u5、u6 → u8）

u8 は、旧アプリのサンプルデータを、同じデータベースに取り込む。取り込みは、元の番号（出荷No・枝番・伝票No・累計）を、そのまま保つ必要があり、自動の採番を通さない。そのため、表の持ち主のユニットが持つ、データの形（表と、キーとなる項目）を取り決める。

```yaml
shared-schema:
  name: ImportableTables
  consumer: u8-dev-tools
  rules:
    - 取り込みは、アプリを止めて行う。取り込む順番は、参照する先から先に入れる（Bin → Contract、Mix → MixBinLine → ShippingPlanEntry → InstructionMixValue → Slip → Batch → BatchLine）。
    - 外部キーの制約は、旧アプリでは無効だった。取り込む前に、参照の整合（親があること）を u8 が確かめ、取り込み後の件数を、旧アプリの件数と比べる。
    - 比率が 0 の行は、空欄として取り込む。文字として保存された小数は、10 進数として読む。
    - 実在の取引先名や単価が混ざっていないことを、取り込む前に確かめる。（`project.md` の決まり）
  tables:
    - { owner: u3-master,          entity: Bin,                  key: [binNumber] }
    - { owner: u3-master,          entity: Contract,             key: [contractCode] }
    - { owner: u3-master,          entity: Mix,                  key: [mixNumber] }
    - { owner: u3-master,          entity: MixBinLine,           key: [mixNumber, binNumber] }
    - { owner: u3-master,          entity: CompanySetting,       key: [settingKey] }
    - { owner: u3-master,          entity: ReportCriteria,       key: [settingKey] }
    - { owner: u4-shipping-plan,   entity: ShippingPlanEntry,    key: [shipDate, shipNo, branchNo] }
    - { owner: u4-shipping-plan,   entity: InstructionMixValue,  key: [shipDate, shipNo, branchNo, binNumber] }
    - { owner: u5-shipping-record, entity: Slip,                 key: [shipDate, shipNo, branchNo, slipNo] }
    - { owner: u6-dynamic-load,    entity: Batch,                key: [shipDate, shipNo, branchNo, slipNo, batchNo] }
    - { owner: u6-dynamic-load,    entity: BatchLine,            key: [shipDate, shipNo, branchNo, slipNo, batchNo, binNumber] }
  column_names: components.md の entities の attributes の名前に従う。確定は Functional Design。
  numbering_columns: 取り込みは、元の値をそのまま入れる。対象は shipNo・branchNo・slipNo・dailySlipCount・batchNo・dailyBatchCount。自動の採番を通さない。
  not_imported: 利用者（User。管理者 1 人・一般 1 人は、アプリが初期データとして作る。パスワードは起動時の設定で決める。u1 が持つので、取り込みの対象外）。
```

## C10 共通の画面の枠（u1 → u3〜u7 の画面）

u3〜u7 は、画面を作るときに、u1 が持つ共通の枠と部品を使う。同じプログラムの中の呼び出しとして、次の部品を取り決める。見た目の部品の対応は `design-system-mapping.md`、動きは `interaction-spec.md`。

```yaml
shared-schema:
  name: ScreenFrame
  owner: u1-foundation
  consumers: [u3-master, u4-shipping-plan, u5-shipping-record, u6-dynamic-load, u7-reporting]
  parts:
    - { name: PageFrame,       gives: 上部の帯（画面名・利用者名・「メニューへ」・「ログアウト」）と、メッセージ欄の置き場所 }
    - { name: MessageArea,     gives: 成功・エラー・警告を、アイコンと文字つきで出す。Result の errors・warnings をそのまま受け取る }
    - { name: ConfirmDialog,   gives: 確認のダイアログ。既定の選択（登録は「はい」、削除は「いいえ」）を、呼び出す側が指定する }
    - { name: ListStates,      gives: 一覧の 3 つの状態（読み込み中・0 件・失敗と再読み込み）の表示 }
    - { name: FieldError,      gives: 欄ごとのエラー表示。Result の errors の field と、欄の名前を結びつける }
    - { name: EnterNavigation, gives: Enter で次の入力欄へ移る動き（登録は送信しない。最後の欄では「登録」ボタンへ移る） }
    - { name: SubmitGuard,     gives: 登録ボタンを、処理中だけ押せなくする }
    - { name: LeaveWarning,    gives: 入力の途中で別の画面へ移るときの確認 }
    - { name: InputChecks,     gives: "共通の入力の検査（日付 yyyy-MM-dd・年 2000〜2099、時刻 HH:mm、コード、数値）。同じプログラムの中の部品で、外に出す操作ではない。失敗は C0 の invalid_input（field つき）で返す。Functional Design（u1）で追加" }
  rules:
    - 部品の中身（実装の形）は、使う言語・ライブラリを決めたあとの設計で決める。ここでは、名前と、渡す内容だけを定める。
```

## 取り決めの持ち主の決まり

- 取り決めは、提供するユニットが持つ。変えるときは、持ち主が、使う側のユニットと、取り決めのテストを、同じ変更の中で直す。（Q3: A）
- 項目を足すだけの変更は、安全として扱う。使う側は、知らない項目を無視する。項目を消す・名前を変える・意味を変える変更は、使う側を同時に直す。
- すべての取り決めは、`Result`（C0）の形で失敗を返す。`unexpected` の詳細は、サーバーの記録にだけ残し、画面には、一般的な文だけを出す。
- 同じプログラムの中の呼び出しには、時間切れ（タイムアウト）と、やり直し（リトライ）を設けない。ブラウザからの操作（C8）は、画面側で、登録ボタンを処理中だけ押せなくする。（Q7 の決定。FR8.2）
- 番号の振り方（ADR-004）は、各ユニットの保存の処理の中で行う。番号の重複を、データの保存先でも防ぐ（一意になる仕組み）。具体的な仕組みは、使うデータベースを決めたあとに決める。[assumption]

## Open questions

| Contract | Question | Blocks |
|---|---|---|
| C0 | `message` の文の持ち方（取り決めの中の固定の文か、種類と付け足しの値から画面が作るか） | u1、u3〜u7 の画面 |
| C2 | 容積割増・製造量・練量が 0 以下のとき、基準が 0 のとき、-0 の扱いなど、境界の挙動（`requirements.md` の FR5.3・FR5.4・FR5.6） | u2 |
| C7 | 優先度の順（動荷重・出荷実績・出荷予定・配合表）が、すべての削除・更新の文で足りるか | u3、u4、u5、u6 |
| C10 | 共通の画面の枠の、実装の形（使う言語・ライブラリが決まったあと） | u1、u3〜u7 の画面 |
| C8 | `Result` の `warnings` を、画面がどう出すか（確認のダイアログの頭。AC2.3.5） | u1、u3 |
| C2 | 10 進数の桁数（除算の精度。旧アプリは 28 桁）の扱いと、丸めの途中の持ち方 | u2 |
| C3 | 保存済みの合否判定基準が未設定のときの初期値 | u3、u7 |
| C7 | 見張りの登録の形（インターフェースか、設定による登録か）と、起動時の確認の方法 | u3、u4、u5、u6 |
| C8 | 画面の作り方で、画面を返すパスを足す必要があるか。認証の仕方（セッションか、ほかか） | u1 |
| C8 | 番号の重複を防ぐ一意の制約と、同時の登録の直列化の方法（NFR2） | u4、u5、u6 |
| C9 | 取り込みを、アプリを止めて行う前提でよいか。表の名前・項目の名前の確定 | u8 |
| C8 | 帳票の中身（行・列・ページ・警告）の項目の形 | u7 |
