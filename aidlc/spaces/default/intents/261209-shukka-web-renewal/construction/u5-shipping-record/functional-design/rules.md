# 業務の規則 — u5-shipping-record

元になった資料: `stories.md`（US4.1・US4.2）、`legacy-investigation.md` §1.6・§2.1・§2.3・§5.2（Q7）、`contract-summary.md`（C0・C3・C4・C5・C7・C8）、`requirements.md`（FR3.1〜FR3.4・FR7.2・NFR2）、旧システムの出荷実績の画面（`FrmJisseki.cs`・`FrmJisseki.Db.cs` の採番・更新・削除の処理）。

規則の番号は、BR40〜BR46（u1 は BR1〜BR3、u2 は BR20〜BR27、u3 は BR10〜BR16、u4 は BR30〜BR36）。メッセージの文は、旧システムの文に合わせる。

```yaml
rules:
  - id: BR40.1
    statement: 伝票の登録・修正・削除と一覧は、ログインした利用者なら、管理者でも一般でもできる。
    category: authorization
    applies_to: 伝票のすべての操作
    trigger: 操作の受け付け
    logic: IF ログインしていない THEN unauthenticated にして、何もしない。IF ログインしている THEN 権限の種類は問わない（一般の利用者は、出荷実績を使える。FR7.2）。u1 の操作の定義の `required` を使う。
    violation: unauthenticated（HTTP 401）。データは変わらない。
    source: FR7.2、AC1.2.1、C1

  - id: BR40.2
    statement: 入力の検査は、欄ごとの誤りをすべて集めて返す。メッセージは旧システムの文に合わせる。
    category: validation
    applies_to: 登録・修正の入力
    trigger: 登録・修正の操作（ログインの確認のあと）
    logic: 前後の空白を除いてから検査する。車番（必須。10 文字以内）、製造量（必須。整数 2 桁・小数 2 桁以内の数値。0 より大きい。マイナス・全角・指数・カンマは受けない）、発時刻（必須。HH:mm の 00:00〜23:59）。登録では、さらに、予定のキー（出荷日・出荷No・枝番。必須。形が正しいこと）を検査する。形は「車番を入力してください。」「車番は 10 文字以内で入力してください。」「製造量は整数 2 桁、小数 2 桁以内の数値で入力してください。」「製造量は 0 より大きい値を入力してください。」などの旧システムの文を使う。誤りは、項目ごとに、field つきで、すべて集めて invalid_input にする。1 つでも誤りがあれば、何も保存しない。共通の検査の部品は u1 の InputChecks を使う。製造量が 100 以上（整数 3 桁）のときは、桁数の誤りにする（AC4.1.3）。
    violation: invalid_input（HTTP 400）。入力済みの内容は、画面で消さない。
    source: AC4.1.1、AC4.1.3、FR3.1、legacy-investigation.md §1.6（欄の表）、C10（InputChecks）

  - id: BR40.3
    statement: 伝票を登録する予定は、登録済みのものだけ。契約・配合は、予定から写す。
    category: validation
    applies_to: 伝票の新規登録
    trigger: 新規登録の操作
    logic: IF 予定のキーの予定がない（u4 の C4 `getPlan` が not_found。ほかの利用者が削除したかもしれない）THEN conflict にする。文は「選んだ出荷予定がありません（ほかの利用者が削除したかもしれません）。」。IF 予定がある THEN 契約コード・配合番号を、予定の値のまま、伝票に写す（利用者の入力は受けない）。予定の確認と保存は、同じ取引の中で行う（BR41.4）。
    violation: conflict（HTTP 409。契約の取り決めの「予定がない」）。保存しない。
    source: AC4.1.1、FR3.1、legacy-investigation.md §2.1（契約・配合は登録時に予定から写す）、C4、C8

  - id: BR41.1
    statement: 伝票No は、その予定の最大値 + 1 で振る。利用者は指定できない。
    category: calculation
    applies_to: 伝票の新規登録
    trigger: 新規登録の操作（予定の確認のあと）
    logic: IF その予定（出荷日・出荷No・枝番）に伝票がある THEN 伝票No ＝ その予定の伝票No の最大値 + 1。IF 伝票がない THEN 伝票No ＝ 1。IF 結果が 999 を超える THEN conflict（C8 の 409 の「採番の失敗」の一つ）にする。文は「この出荷予定は、伝票No を 999 まで使っているため、伝票を追加できません。」。
    violation: conflict（HTTP 409）。保存しない。
    source: AC4.1.1、FR3.1、legacy-investigation.md §2.3（`MAX(RUIKEI_DAISU)+1`）

  - id: BR41.2
    statement: 当日伝票累計台数は、その出荷日の最大値 + 1 で振る。利用者は指定できない。
    category: calculation
    applies_to: 伝票の新規登録
    trigger: 新規登録の操作（BR41.1 と同じ取引）
    logic: IF その出荷日に伝票がある THEN 当日伝票累計台数 ＝ その出荷日の当日伝票累計台数の最大値 + 1（予定をまたいで通す）。IF 伝票がない THEN 1。IF 結果が 9999 を超える THEN conflict にする。文は「出荷日 X は、当日伝票累計台数を 9999 まで使っているため、伝票を追加できません。」。
    violation: conflict（HTTP 409）。保存しない。
    source: AC4.1.1、FR3.1、legacy-investigation.md §2.3（`MAX(TOJITSU_RUIKEI_DAISU)+1`）

  - id: BR41.3
    statement: 伝票を削除しても、残りの番号は振り直さない。削除した番号が最大のときだけ、次の登録で同じ番号が再び振られる。
    category: policy
    applies_to: 伝票の削除と、そのあとの登録
    trigger: 削除と登録
    logic: 採番は、常に「いまある伝票の最大値 + 1」（BR41.1・BR41.2）。そのため、伝票No 3 が最大でそれを削除すれば、次は 3。伝票No 2 を削除して 3 が残っていれば、次は 4 で、2 は欠番になる。当日伝票累計台数も同じ。番号の再利用を禁じない（旧システムと同じ。調査メモ Q4・Q7。納入書に印字済みの番号が別の伝票に付く可能性があるが、旧システムの動きを再現する）。
    violation: 該当なし
    source: AC4.2.4、FR3.3、legacy-investigation.md §2.3・Q7

  - id: BR41.4
    statement: 予定の確認・採番・保存は、1 つの取引の中で行い、同時に登録しても番号が重ならない。
    category: constraint
    applies_to: 伝票の新規登録
    trigger: 新規登録の保存
    logic: 予定の確認・伝票No の採番・当日伝票累計台数の採番・保存を、u1 の書き込みの取引（`BEGIN IMMEDIATE` による直列化）の中で行う。画面で調べたあとに、別のタブ・別の利用者が割り込んでも、取引の中でもう一度調べる。保存先は、キー（出荷日・出荷No・枝番・伝票No）と、(出荷日・当日伝票累計台数) に一意の制約を持ち、取引の外で破られたとき（アプリ以外からの書き込み）は、conflict（採番の失敗）にする。
    violation: conflict（HTTP 409。「伝票No・当日伝票累計台数を振れませんでした。もう一度登録してください。」）。何も変わらない。取引が失敗したときは、想定外の失敗（unexpected）。何も変わらない。
    source: AC4.1.4、NFR2、legacy-investigation.md §5.2、ADR-004

  - id: BR42.1
    statement: 登録済みの伝票で変えられるのは、車番・製造量・発時刻だけ。
    category: constraint
    applies_to: 伝票の修正
    trigger: 修正の操作
    logic: 宛先（出荷日・出荷No・枝番・伝票No）だけでキーを決め、本文に予定や番号があっても無視する。宛先の形（出荷日は実在する日付で年 2000〜2099、出荷No は 1〜999、枝番は 1〜99、伝票No は 1〜999）が正しくないときは、invalid_input（HTTP 400。u4 の宛先の検査と同じ）にする。IF 宛先の伝票がない（ほかの利用者が削除したかもしれない）THEN not_found にする。IF 宛先の伝票がある THEN 車番・製造量・発時刻だけを更新する（動荷重のバッチがあっても修正できる。旧システムも制限しない）。更新は、伝票の確認と同じ取引の中で行う。
    violation: not_found（HTTP 404。「出荷日 X の出荷No NNN-NN の伝票No N がありません（ほかの利用者が削除したかもしれません）。」）
    source: AC4.2.2、FR3.2、legacy-investigation.md §1.6

  - id: BR43.1
    statement: 動荷重のバッチが 1 つでもある伝票は、削除できない。件数を知らせる。
    category: constraint
    applies_to: 伝票の削除
    trigger: 削除の操作
    logic: IF その伝票を使うバッチが 1 つでもある（u6 が登録した見張りで数える。BR43.3）THEN in_use にする（details は C7 と同じ `{ byUsedBy: [{ usedBy: "動荷重", count: N }] }`）。文は「この出荷実績には動荷重（N バッチ）が登録されているため、削除できません。」に、旧システムと同じ「先に「動荷重（表面水含む）」の画面でバッチを削除してください。」を続ける。確認は、削除の取引の中で、もう一度行う（確認から削除までの間に、ほかの利用者がバッチを足すことがあるため）。IF バッチがない THEN 伝票を削除して「削除しました。」。残りの伝票の番号は振り直さない（BR41.3）。画面の確認は、既定を「いいえ」にする。IF 宛先の伝票がない THEN not_found にする。
    violation: in_use（HTTP 409。details に件数）。削除しない。
    source: AC4.2.3、FR3.3、legacy-investigation.md §1.6、C7

  - id: BR43.2
    statement: u5 は、起動のときに、u4 の予定の使用状況の口へ見張りを登録する。伝票がある予定を、u4 が削除させない。
    category: constraint
    applies_to: 予定の削除と、契約・配合の削除・使用状況の読み出し（u4・u3 の操作）
    trigger: アプリの起動
    logic: u4 の `PlanUsageGuard`（`registrant: "u5"`）を、u4 が持つ口に登録する。見張りは同期の関数で、同じデータベースの接続を使い、読むだけ。`countUsages(planKey)` は、その予定（キーの文字は u4 の `parsePlanKey` で読む）の伝票の件数を「出荷実績」として返す。`countMany(planKeys)` は、予定のキーの一覧に対する伝票の件数の合計を、1 回の問い合わせ（500 件ずつの分割。予定ごとに数えない）で返す。キーを読めないときは 0 件にする。u5 は、u3 の口には登録しない（依存の向きを守る。C7）。組み込みの一覧（`BUILT_IN_UNITS`）に `u5` を足すのは、u5 のコード生成の作業とする（足し忘れると、u4 の起動の確認が働かず、伝票がある予定を削除できてしまう）。
    violation: 登録が欠けたときは、起動を失敗にする（u4 の PlanPortCheckError）。
    source: C7、ADR-007、u4 の予定の削除と使用状況の口の規則

  - id: BR43.3
    statement: u5 は、伝票の使用状況を数える口（Slip の見張りの口）を持ち、u6 が起動のときに登録する。
    category: constraint
    applies_to: u6 のバッチの見張りの登録と、u5 の BR43.1
    trigger: アプリの起動と、削除の操作
    logic: 口の形は u4 の口と同じ作り（登録する側が見張りを作る）で、u5 が持つ。見張り: `registrant`（`u6`）・`countUsages(slipKey)`（1 件の伝票を使うバッチの件数を「動荷重」として返す）。`slipKey` は伝票のキーの文字で、`{出荷日 yyyy-MM-dd}/{出荷No}/{枝番}/{伝票No}`（数字は 0 埋めしない。例 `2026-12-01/1/1/2`）。作る関数と読む関数（`formatSlipKey`・`parseSlipKey`）は u5 が公開し、u6 はそれを使う。口は、登録されたすべての見張りを呼び、件数を足し合わせ、0 件を除いて返す。u5 は、自分の起動の確認（`SLIP_PORT_EXPECTED` の表。期待する登録者は `u6`）を持ち、組み込みの一覧に `u6` が入っているのに登録がなければ、起動を失敗にする。u6 を作るまでは、組み込みの一覧に `u6` がなく、登録者がないことを許す（その間、バッチの件数は常に 0。仮定）。
    violation: 登録が欠けたときは、起動を失敗にする（u6 が組み込まれたあと）。
    source: C7、ADR-007

  - id: BR44.1
    statement: 一覧は、発時刻・出荷No・枝番・伝票No の順に並べる。開いたときの表示日は、実績がある最新の日、なければ今日。
    category: policy
    applies_to: 伝票の一覧と、表示する出荷日の候補
    trigger: 画面を開く・表示する出荷日を選ぶ
    logic: 一覧は、発時刻（HH:mm の文字の昇順）・出荷No・枝番・伝票No（数値の昇順）。候補の日は、伝票がある出荷日の新しい順。表示する出荷日は、候補から選ぶほか、任意の日付（実在する日付で年 2000〜2099）を入力して選べる（旧システムの日付選択と同じ。伝票も予定もない新しい日に、最初の伝票を登録するため）。IF 出荷日を指定しない THEN 伝票がある一番新しい日、なければ今日の一覧を返す（今日の伝票がなければ空）。「今日」は、サーバーを動かしている PC の現地の日付（UTC ではない）。日付の取得は、差し替えられる部品（`today()`）にする。IF 伝票が 1 件もない THEN 「出荷実績がありません。予定を選んで登録してください。」を出す。一覧の行には、契約の施工者名・現場名、配合番号を、u3 の C3（まとめて読む `getMixesAndContracts`）で足す。伝票の件数が増えても、読む回数が増えないようにする。
    violation: 該当なし
    source: AC4.2.1、FR3.4、legacy-investigation.md §1.6（一覧の並びと、開いたときの日）

  - id: BR44.2
    statement: 登録・修正のあとは、その伝票を選んだ状態で表示し、削除のあとは、新規入力の状態に戻す。
    category: policy
    applies_to: 画面の動き（S-3）
    trigger: 登録・修正・削除の成功
    logic: 登録・修正が成功したら、表示する出荷日をその伝票の出荷日にし（新しい日なら候補に足し）、一覧のその伝票の行を選び、入力欄に表示する。そのとき予定・伝票No・当日伝票累計台数は読み取りだけにする（BR42.1）。登録の知らせは「登録しました（出荷日 X　出荷No 001-01　伝票No N）。」。削除が成功したら、候補の日を作り直し（その日の伝票がなくなったら、BR44.1 の初めの日にする）、入力欄を新規入力に戻す。「表示する出荷日」を変えたときも、入力欄を新規入力に戻す。
    violation: 該当なし
    source: AC4.1.1、AC4.2.2、legacy-investigation.md §1.6

  - id: BR45.1
    statement: 新規登録は、表示している出荷日の予定から選ぶ。その日に予定がなければ、先に予定の登録を促す。
    category: policy
    applies_to: 画面の新規登録（S-3）
    trigger: 新規入力の状態で、予定を選ぶとき
    logic: 予定の選択肢は、表示している出荷日の予定（u4 の C4 `listPlansByDate`）を「出荷No-枝番　契約・施工者名・現場名　配合」の形で出す。IF その日の予定が 0 件 THEN 「この出荷日の出荷予定がありません。先に「出荷予定」の画面で予定を登録してください。」を出し、登録できなくする（旧システムの文）。予定を選ぶと、契約・配合が読み取りで入る。登録した伝票の番号（伝票No・当日伝票累計台数）は、登録の結果で知らせる（確認の前に番号を出さない。確認から登録までの間に、ほかの利用者が足すと番号が変わるため）。
    violation: 該当なし（画面の案内）
    source: AC4.1.2、FR3.1、legacy-investigation.md §1.6

  - id: BR45.2
    statement: 「納入書」ボタンは、選んだ伝票の納入書の画面を開く。伝票を選んでいなければ、選ぶよう知らせる。
    category: policy
    applies_to: 画面の「納入書」ボタン（S-3）
    trigger: ボタンを押す
    logic: IF 一覧で伝票を選んでいない THEN 「納入書を出す伝票を一覧から選んでください。」を出す。IF 選んでいる THEN 納入書の画面（u7 の S-5a）へ、その伝票のキー（出荷日・出荷No・枝番・伝票No）を渡して移る。納入書の中身は u7 の責任で、u5 は開く操作だけを持つ。u7 を作るまでは、移り先の画面がない（仮定）。
    violation: 該当なし
    source: AC4.2.5、FR6.1、legacy-investigation.md §1.6

  - id: BR46.1
    statement: 伝票の参照（C5）は読むだけで、u6・u7 から呼ばれる。
    category: policy
    applies_to: getSlip・listSlipsByDate・listSlipDates・findSlips・listSlipsOfPlan
    trigger: 下流のユニットの呼び出し
    logic: getSlip は、キーで 1 件を返す（なければ not_found）。listSlipsByDate は、1 日の伝票を並び順（BR44.1）で返す。listSlipDates は、伝票がある出荷日を新しい順で返す。findSlips は、出荷日の範囲（両端を含む）と、出荷No の範囲（`001`・`001-01`・`001-01-02` の形。空欄可。両端を含む。端が出荷No だけなら、枝番・伝票No は全部を含む）で伝票を集め、出荷日・出荷No・枝番・伝票No の順で返す。形が正しくない出荷No の範囲は invalid_input。listSlipsOfPlan は、1 つの予定の伝票を、発時刻・伝票No の順で返す（納入書の累計のため）。見つからなくても、エラーにしない（空の一覧）。参照は、何も変更しない。
    violation: not_found（getSlip のみ）、invalid_input（findSlips の形の誤り）
    source: AC4.2.1、FR3.4、FR5.1、FR6.2、C5
```

## 規則の一覧（要約）

| ID | 内容 | 種類 |
|---|---|---|
| BR40.1 | 一般の利用者も、出荷実績を使える（ログインは必要） | authorization |
| BR40.2 | 欄ごとの検査（車番・製造量・発時刻・予定のキー） | validation |
| BR40.3 | 予定は登録済みのもの。契約・配合は予定から写す | validation |
| BR41.1 | 伝票No の採番（予定ごとの MAX+1） | calculation |
| BR41.2 | 当日伝票累計台数の採番（出荷日ごとの MAX+1） | calculation |
| BR41.3 | 欠番は埋めない。最大を削除したら同じ番号を再利用 | policy |
| BR41.4 | 確認・採番・保存は 1 つの取引の中 | constraint |
| BR42.1 | 修正は車番・製造量・発時刻だけ | constraint |
| BR43.1 | バッチがある伝票は削除できない | constraint |
| BR43.2 | u4 の口への見張りの登録（伝票を数える） | constraint |
| BR43.3 | 伝票の使用状況の口（u6 が登録） | constraint |
| BR44.1 | 一覧の並びと、開いたときの表示日 | policy |
| BR44.2 | 登録後・削除後の画面の動き | policy |
| BR45.1 | 予定から選んで登録。予定がなければ促す | policy |
| BR45.2 | 「納入書」ボタン | policy |
| BR46.1 | 伝票の参照（C5）は読むだけ | policy |
