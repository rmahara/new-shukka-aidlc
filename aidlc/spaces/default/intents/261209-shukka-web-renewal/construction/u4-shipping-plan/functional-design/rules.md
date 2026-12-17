# 業務の規則 — u4-shipping-plan

元になった資料: `stories.md`（US3.1・US3.2）、`legacy-investigation.md` §1.5・§2.3・§5.1（Q1・Q5）・§5.2、`contract-summary.md`（C0・C3・C4・C7・C8）、`requirements.md`（FR2.1〜FR2.5・FR7.2）、旧システムの出荷予定の画面（`FrmYotei.cs` の採番・重複・更新・削除の処理を読んで確認した）。

規則の番号は、BR30〜BR36（u1 は BR1〜BR3、u2 は BR20〜BR27、u3 は BR10〜BR16）。メッセージの文は、旧システムの文に合わせる。

```yaml
rules:
  - id: BR30.1
    statement: 出荷予定の登録・修正・削除と一覧は、ログインした利用者なら、管理者でも一般でもできる。
    category: authorization
    applies_to: 出荷予定のすべての操作
    trigger: 操作の受け付け
    logic: IF ログインしていない THEN unauthenticated にして、何もしない。IF ログインしている THEN 権限の種類は問わない（一般の利用者は、出荷予定を使える。FR7.2）。u1 の操作の定義の `required` を使う（`required-admin` ではない）。
    violation: unauthenticated（HTTP 401）。データは変わらない。
    source: FR7.2、AC1.2.1、C1

  - id: BR30.2
    statement: 入力の検査は、欄ごとの誤りをすべて集めて返す。メッセージは旧システムの文に合わせる。
    category: validation
    applies_to: 登録・修正の入力
    trigger: 登録・修正の操作（ログインの確認のあと）
    logic: 前後の空白を除いてから検査する。出荷日（必須。実在する日付で、年は 2000〜2099。表記は yyyy-MM-dd）、契約コード（必須）、配合番号（必須）、予定数量（必須。整数 3 桁・小数 2 桁以内の数値。0 より大きい。マイナス・全角・指数・カンマは受けない）、開始時刻（必須。HH:mm の 00:00〜23:59）、備考（200 文字以内）。形は「〈項目〉を入力してください。」「〈項目〉は N 文字以内で入力してください。」「〈項目〉は整数 N 桁、小数 M 桁以内の数値で入力してください。」「予定数量は 0 より大きい値を入力してください。」などの旧システムの文を使う。誤りは、項目ごとに、field つきで、すべて集めて invalid_input にする。1 つでも誤りがあれば、何も保存しない。共通の検査の部品は u1 の InputChecks を使う。修正では、出荷日・契約・配合は検査しない（宛先の値だけを使う。BR33.1）。
    violation: invalid_input（HTTP 400）。入力済みの内容は、画面で消さない。
    source: AC3.1.1、FR2.1、legacy-investigation.md §1.5（欄の表）、C10（InputChecks）

  - id: BR30.3
    statement: 登録する予定の契約・配合は、登録済みのものだけ。
    category: validation
    applies_to: 予定の新規登録
    trigger: 新規登録の操作
    logic: IF 契約コードが契約マスタにない（前後の空白を除き、大文字小文字を同一視して照合する。u3 の C3 `getContract`）THEN invalid_input（field は contractCode）にする。同じく配合番号が配合にない THEN invalid_input（field は mixNumber）にする。予定に保存する契約コード・配合番号は、u3 が返す保存済みの綴りにそろえる。確認と保存は、同じ取引の中で行う（BR31.3）。
    violation: invalid_input（HTTP 400。field に contractCode または mixNumber）。保存しない。
    source: FR2.1、legacy-investigation.md §1.5（契約・配合は登録済みのコンボから選ぶ）、C3

  - id: BR31.1
    statement: 出荷No・枝番は、登録のときに、次の規則で自動で振る。利用者は指定できない。
    category: calculation
    applies_to: 予定の新規登録
    trigger: 新規登録の操作（重複の確認のあと。BR32.1）
    logic: IF 同じ出荷日・同じ契約の予定がすでにある THEN 出荷No ＝ その契約の予定の出荷No の最小値、枝番 ＝ その出荷No の枝番の最大値 + 1。IF 同じ出荷日・同じ契約の予定がない THEN 出荷No ＝ その出荷日の出荷No の最大値 + 1（その日に予定がなければ 1）、枝番 ＝ 1。途中の枝番を削除したあとも、最小値・最大値の規則はそのまま使う（欠番を埋めない。例: 001-01 を削除して 001-02 が残っていれば、次は 001-03。現行どおり再現する。調査メモ Q5）。表記は、出荷No を 3 桁・枝番を 2 桁にそろえる（001-01）。
    violation: 該当なし（上限は BR31.2）
    source: AC3.1.1、AC3.1.2、FR2.1、legacy-investigation.md §2.3・§5.1（Q5）

  - id: BR31.2
    statement: 出荷No は 999 まで、枝番は 99 までとし、超える登録はエラーにする。
    category: constraint
    applies_to: 予定の新規登録
    trigger: 採番（BR31.1）の結果が上限を超えるとき
    logic: IF 新しい契約の出荷No が 999 を超える THEN 「出荷日 X の出荷No は 999 まで使っているため、新しい契約の予定を追加できません。」にする。IF 同じ契約の枝番が 99 を超える THEN 「出荷日 X の出荷No NNN の枝番は 99 まで使っているため、この契約の予定を追加できません。」にする。
    violation: conflict（HTTP 409。契約の取り決めの「出荷No が 999 を超える」）。保存しない。
    source: AC3.1.5、FR2.1、legacy-investigation.md §2.3

  - id: BR31.3
    statement: 重複の確認・採番・保存は、1 つの取引の中で行い、同時に登録しても番号が重ならない。
    category: constraint
    applies_to: 予定の新規登録
    trigger: 新規登録の保存
    logic: 重複の確認・採番・保存を、u1 の書き込みの取引（`BEGIN IMMEDIATE` による直列化）の中で行う。画面で調べたあとに、別のタブ・別の利用者が割り込んでも、取引の中でもう一度調べる。保存先は、キー（出荷日・出荷No・枝番）と、(出荷日・契約・配合) に一意の制約を持ち、取引の外で破られたとき（アプリ以外からの書き込み）は、duplicate にする。
    violation: duplicate（HTTP 409）。何も変わらない。取引が失敗したときは、想定外の失敗（unexpected）。何も変わらない。
    source: AC3.1.3、legacy-investigation.md §5.2（番号採番・重複チェックは取引の中でもう一度行う）、ADR-004

  - id: BR32.1
    statement: 同じ出荷日・同じ契約・同じ配合の予定は、2 件目を登録できない。既存の出荷No を知らせる。
    category: validation
    applies_to: 予定の新規登録
    trigger: 新規登録の操作
    logic: IF 同じ出荷日・契約・配合の予定がすでにある THEN duplicate にして、既存の出荷No-枝番を details に入れる。文は旧システムと同じ「出荷日 X に、同じ契約・配合の出荷予定（出荷No 001-01）がすでにあります。その予定を直すときは、一覧から選んでください。」。新規と更新は、操作（登録か修正か）で決める（存在の確認だけで決めない）。
    violation: duplicate（HTTP 409。details に既存の出荷No と枝番）。保存しない。
    source: AC3.1.3、FR2.1、legacy-investigation.md §1.5

  - id: BR33.1
    statement: 登録済みの予定で変えられるのは、予定数量・開始時刻・備考だけ。
    category: constraint
    applies_to: 予定の修正
    trigger: 修正の操作
    logic: 宛先（出荷日・出荷No・枝番）だけでキーを決め、本文に出荷日・契約・配合があっても無視する。IF 宛先の予定がない（ほかの利用者が削除したかもしれない）THEN not_found にする。IF 宛先の予定がある THEN 予定数量・開始時刻・備考だけを更新する。更新は、予定の確認と同じ取引の中で行う。
    violation: not_found（HTTP 404。「出荷日 X の出荷No NNN-NN の予定がありません（ほかの利用者が削除したかもしれません）。」）
    source: AC3.1.4、FR2.2、legacy-investigation.md §1.5

  - id: BR33.2
    statement: 実績（伝票）がある予定でも、予定数量と開始時刻は変えられる。
    category: policy
    applies_to: 予定の修正
    trigger: 修正の操作
    logic: 修正の前に、伝票の有無を調べない。実績がある予定でも、BR33.1 の項目は変えられる。
    violation: 該当なし
    source: AC3.1.4、FR2.2

  - id: BR34.1
    statement: 実績（伝票）が 1 件でもある予定は、削除できない。件数を知らせる。
    category: constraint
    applies_to: 予定の削除
    trigger: 削除の操作
    logic: IF その予定を使う伝票が 1 件でもある（u5 が登録した見張りで数える。BR34.3）THEN in_use にする（details は C7 と同じ `{ byUsedBy: [{ usedBy: "出荷実績", count: N }] }`）。文は「この予定には出荷実績（N 件）があるため、削除できません。」。確認は、削除の取引の中で、もう一度行う（確認から削除までの間に、ほかの利用者が伝票を足すことがあるため）。IF 伝票がない THEN 予定と、その予定の出荷指示配合値をすべて、同じ取引で削除し「削除しました。」。画面の確認は、既定を「いいえ」にする。IF 宛先の予定がない THEN not_found にする。
    violation: in_use（HTTP 409。details に件数）。削除しない。
    source: AC3.2.3、AC3.2.4、FR2.3、legacy-investigation.md §1.5、C7

  - id: BR34.2
    statement: u4 は、起動のときに、u3 の削除の見張りの口へ見張りを登録する。契約・配合・ビンが、予定で使われていれば、削除を拒否させる。
    category: constraint
    applies_to: 契約・配合・計量ビンの削除と、使用状況の読み出し（u3 の操作）
    trigger: アプリの起動
    logic: u3 の `DeletionGuard`（`registrant: "u4"`）を、Contract・Mix・Bin の 3 種類に登録する。見張りは同期の関数で、同じデータベースの接続を使い、読むだけ。key は u3 の key（契約コード・配合番号・ビン番号の文字）。(1) 契約・配合: 予定の件数を 1 回の問い合わせで数え「出荷予定」として返す。さらに、その契約・配合の予定のキーを 1 回の問い合わせで集め、BR34.3 の口の `countMany`（まとめて数える）に渡し、返った件数の合計を「出荷実績」として足す。伝票は必ず予定に結びつくため、u5 が u3 の口に登録する必要はない。問い合わせの回数は、予定の数によらず一定（予定ごとに数えない。N+1 にしない）。(2) ビン: 出荷指示配合値でそのビンを使う行の件数を「出荷予定」として数える（旧システムは見ていなかったが、行のあるビンを削除すると指示値が宙に浮くため、数える。u3 の決定と同じ。仮定）。件数が 0 の種類は、u3 の口が除く。in_use の details の形は C7 のとおり（`{ byUsedBy: [{ usedBy, count }] }`。優先度の高い順）。u3 の起動の確認は、`EXPECTED_REGISTRANTS` の表で Contract: [u4]・Mix: [u4]・Bin: [u4, u6] を期待し、組み込みの一覧（`BUILT_IN_UNITS`）に `u4` を足すのは、u4 のコード生成の作業とする。
    violation: 登録が欠けたときは、起動を失敗にする（u3 の GuardCheckError）。
    source: AC2.1.4、AC2.2.6、C7、ADR-007

  - id: BR34.3
    statement: u4 は、予定の使用状況を数える口（ShippingPlanEntry の見張りの口）を持ち、u5 が起動のときに登録する。
    category: constraint
    applies_to: u5 の伝票の見張りの登録と、u4 の BR34.1・BR34.2
    trigger: アプリの起動と、削除・使用状況の読み出し
    logic: 口の形は u3 の口と同じ作り（登録する側が見張りを作る）で、u4 が持つ。見張り: `registrant`（`u5`）・`countUsages(planKey)`（1 件の予定を使う伝票の件数を「出荷実績」として返す）・`countMany(planKeys)`（予定のキーの一覧に対する件数の合計を、1 回の問い合わせ（500 件ずつの分割）で返す）。`planKey` は予定のキーの文字で、`{出荷日 yyyy-MM-dd}/{出荷No}/{枝番}`（数字は 0 埋めしない。例 `2026-12-01/1/1`）。作る関数と読む関数（`formatPlanKey`・`parsePlanKey`）は u4 が公開し、u5 はそれを使う。口は、登録されたすべての見張りを呼び、件数を足し合わせ、0 件を除いて返す。u4 は、自分の起動の確認（`PLAN_PORT_EXPECTED` の表。期待する登録者は `u5`）を持ち、組み込みの一覧に `u5` が入っているのに登録がなければ、起動を失敗にする。u3 の `EXPECTED_REGISTRANTS` は、この口の登録者を持たないため、u4 の表を別に持つ。u5 を作るまでは、組み込みの一覧に `u5` がなく、登録者がないことを許す（その間、実績の件数は常に 0。仮定）。
    violation: 登録が欠けたときは、起動を失敗にする（u5 が組み込まれたあと）。
    source: C7、ADR-007

  - id: BR35.1
    statement: 一覧は、出荷日・出荷No・枝番の順に並べる。開いたときの表示日は、今日の予定があれば今日、なければ一番新しい日。
    category: policy
    applies_to: 予定の一覧と、表示する出荷日の候補
    trigger: 画面を開く・表示する出荷日を選ぶ
    logic: 一覧は、出荷日・出荷No・枝番の数値の昇順（出荷No・枝番は数値で並べる）。候補の日は、予定がある出荷日の新しい順。IF 出荷日を指定しない THEN 今日の予定があれば今日、なければ一番新しい日の一覧を返す。「今日」は、サーバーを動かしている PC の現地の日付（UTC ではない。旧システムも PC の日付）。日付の取得は、差し替えられる部品（`today()`）にして、テストで日付を決められるようにする。IF 予定が 1 件もない THEN 「予定がありません。上の入力欄から登録してください。」を出し、次の操作（登録）を知らせる。一覧の行には、契約の施工者名・現場名、配合の呼び方を、u3 の C3（まとめて読む `getMixesAndContracts`）で足す。予定の件数が増えても、読む回数が増えないようにする。
    violation: 該当なし
    source: AC3.2.1、AC3.2.2、AC3.2.5、FR2.4、legacy-investigation.md §1.5

  - id: BR35.2
    statement: 登録・修正のあとは、その予定を選んだ状態で表示し、削除のあとは、新規入力の状態に戻す。
    category: policy
    applies_to: 画面の動き（S-2）
    trigger: 登録・修正・削除の成功
    logic: 登録・修正が成功したら、表示する出荷日をその予定の出荷日にし（新しい日なら候補に足し）、一覧のその予定の行を選び、入力欄に表示する。そのとき出荷日・契約・配合は読み取りだけにする（BR33.1）。登録の知らせは「登録しました（出荷日 X　出荷No 001-01）。」（修正は「登録しました。」の形）。削除が成功したら、候補の日を作り直し（その日の予定がなくなったら、BR35.1 の初めの日にする）、入力欄を新規入力に戻す。「表示する出荷日」を変えたときも、入力欄を新規入力に戻し、入力欄の出荷日の初期値を、選んでいる日にする（変えてもよい）。
    violation: 該当なし
    source: AC3.1.1、AC3.2.2、AC3.2.4、legacy-investigation.md §1.5（`SelectYotei`・`ShowSakujoGo`・`ClearInput`）

  - id: BR36.1
    statement: 予定の参照（C4）は読むだけで、u5・u7 から呼ばれる。
    category: policy
    applies_to: getPlan・listPlansByDate・listPlanDates・getPlans
    trigger: 下流のユニットの呼び出し
    logic: getPlan は、キーで 1 件と、その予定の出荷指示配合値の行を返す（なければ not_found）。listPlansByDate は、1 日の予定を並び順（BR35.1）で返す。listPlanDates は、予定がある出荷日を新しい順で返す。getPlans は、キーの一覧に対し、予定と指示値の行を、少ない回数でまとめて返す（キーの数が多いときは、500 件ずつに分ける。N+1 にしない）。見つからないキーは、エラーにせず、結果に含めない（呼ぶ側が、返ったキーと突き合わせる）。指示値の行がないビンは、行を返さない（計画値に置き換えるのは、計算する側。FR2.5）。参照は、何も変更しない。
    violation: not_found（getPlan のみ）
    source: AC3.1.6、FR2.5、C4

  - id: BR36.2
    statement: 出荷指示配合値は、画面から入力できない。入る経路は初期データの取り込みだけで、予定の削除でだけ消える。
    category: policy
    applies_to: InstructionMixValue
    trigger: すべての操作
    logic: このユニットに、指示値を登録・修正する操作は作らない。削除は、予定の削除（BR34.1）に含める。取り込み（u8）は、アプリを止めて、データベースに直接書く（C9）。
    violation: 該当なし
    source: AC3.1.6、FR2.5、FR9.1、US8.1
```

## 規則の一覧（要約）

| ID | 内容 | 種類 |
|---|---|---|
| BR30.1 | 一般の利用者も、出荷予定を使える（ログインは必要） | authorization |
| BR30.2 | 欄ごとの検査（出荷日・数量・時刻・備考） | validation |
| BR30.3 | 契約・配合は登録済みのものだけ | validation |
| BR31.1 | 出荷No・枝番の採番（MIN・MAX+1。欠番は埋めない） | calculation |
| BR31.2 | 出荷No 999・枝番 99 の上限 | constraint |
| BR31.3 | 重複の確認・採番・保存は 1 つの取引の中 | constraint |
| BR32.1 | 同じ出荷日・契約・配合は重複（既存の番号を知らせる） | validation |
| BR33.1 | 修正は予定数量・開始時刻・備考だけ | constraint |
| BR33.2 | 実績があっても予定数量・開始時刻は修正できる | policy |
| BR34.1 | 実績のある予定は削除できない（指示値は一緒に削除） | constraint |
| BR34.2 | u3 の削除の見張りへの登録（契約・配合・ビン） | constraint |
| BR34.3 | 予定の使用状況の口（u5 が登録） | constraint |
| BR35.1 | 一覧の並びと、開いたときの表示日 | policy |
| BR35.2 | 登録後・削除後の画面の動き | policy |
| BR36.1 | 予定の参照（C4）は読むだけ・まとめて読む | policy |
| BR36.2 | 指示値は画面から入力しない | policy |
