# 業務の規則 — u1-foundation

元になった資料: `stories.md`（US1.1・US1.2・US7.1・US7.2）、`requirements.md`（FR7.1・FR7.2・FR8.1〜FR8.3・NFR3・NFR4・NFR8）、`decisions.md`（ADR-008）、`functional-design-questions.md`（Q1〜Q5、F1）、`contract-summary.md`（C0・C1・C10）。

```yaml
rules:
  - id: BR1.1
    statement: 利用者は、管理者（admin）と一般（user）の 2 人だけ。画面から増やしたり、変えたりできない。
    category: constraint
    applies_to: User
    trigger: アプリの起動
    logic: 起動のとき、2 人の User がなければ作る。あれば、設定から決めたパスワードで、passwordHash を作り直す。
    violation: なし（起動の処理）
    source: FR7.1、Q1、Q5
  - id: BR1.2
    statement: 初期のパスワードは、起動のときの設定（環境変数）で決める。未設定のときは、起動のたびに、乱数のパスワードを作り、起動の画面に一度だけ表示する。
    category: policy
    applies_to: InitialUserSetting
    trigger: アプリの起動
    logic: IF 設定がある THEN その値を使う。IF 設定がない THEN 推測できない乱数を作る。どちらも、起動の画面への表示（乱数の場合だけ）以外に、値を出さない。
    violation: 設定が空文字のときは、未設定と同じに扱う。
    source: FR7.1、US1.1 の決定、F1（Q1 の置き換え）
  - id: BR1.3
    statement: パスワードは、元に戻せない形で保存し、ログにも画面にも出さない。
    category: constraint
    applies_to: User.passwordHash
    trigger: パスワードを保存する、ログや画面を出す
    logic: 保存は、ハッシュだけ。照合は、入力をハッシュにして比べる。エラーの内容や記録に、パスワードの値を含めない。唯一の例外は、BR1.2 の乱数のパスワードを、起動の画面（標準出力）に一度だけ表示すること。この表示は、ログのファイルや、記録の仕組みには流さない。設定（環境変数）から読んだパスワードは、起動の画面にも出さない。
    violation: 該当なし（出さない決まり）
    source: AC1.1.6
  - id: BR1.4
    statement: 利用者名とパスワードが正しければ、ログインでき、Session を始めて、メニューを開く。ログインの前に開こうとした画面があれば、その画面に戻る。
    category: policy
    applies_to: Session
    trigger: ログインの操作
    logic: IF 利用者名が存在し、入力のハッシュが passwordHash に一致 THEN 新しい sessionId で Session を作る（ログインのたびに、新しい値にする。lastActivityAt を現在にする）。IF 戻り先があり、BR1.10 の条件を満たす THEN そこへ移る。ELSE メニューへ移る。
    violation: BR1.5
    source: AC1.1.2、AC1.1.1
  - id: BR1.5
    statement: 利用者名またはパスワードが違うときは、「利用者名またはパスワードが違います」とだけ知らせる。どちらが違うかは、知らせない。
    category: validation
    applies_to: ログインの操作
    trigger: ログインの失敗
    logic: 利用者名が存在しない場合も、パスワードが違う場合も、利用者名・パスワードが空や空白だけの場合も、同じ文と同じ種類（invalid_input）で返す。利用者名の存在の有無で、応答の内容を変えず、照合の処理の流れも揃える（応答の時間の差から、利用者名の存在が分からないようにする）。
    violation: 失敗の知らせ。入力済みの利用者名は残し、パスワードは消す。
    source: AC1.1.3
  - id: BR1.6
    statement: ログインの失敗の回数に、制限は設けない。
    category: policy
    applies_to: ログインの操作
    trigger: ログインの失敗
    logic: 失敗を何度続けても、ロックや待ち時間を入れない。
    violation: なし
    source: Q2: A
  - id: BR1.7
    statement: 同じ利用者が、複数の場所から同時にログインしてよい。
    category: policy
    applies_to: Session
    trigger: ログイン
    logic: 新しい Session を作っても、同じ利用者の既存の Session を無効にしない。
    violation: なし
    source: Q3: A
  - id: BR1.8
    statement: ログイン中に、30 分間、サーバーへの操作がなければ、次の操作でログイン画面に移る。操作のたびに、30 分を数え直す。
    category: policy
    applies_to: Session
    trigger: サーバーへのすべての操作（業務の操作と、一覧・参照の読み込み）。「自分の情報」の確認（me）は、数え直さない
    logic: 「無操作」は、サーバーへの操作が来ない時間と定める（Q4: A）。画面だけの動き（キー・クリック）は数えない。`interaction-spec.md` の「キー・クリック」の仮の定義は、この決定で置き換える。IF 現在 - lastActivityAt >= 30 分（ちょうど 30 分は期限切れ）THEN Session を無効にし、unauthenticated を返す。このとき errors の details に reason = expired を入れる。ELSE lastActivityAt を現在にして、操作を続ける。me は、Session が有効かを答えるだけで、lastActivityAt を更新しない（画面が定期的に me を呼んでも、自動ログアウトが遅れないようにするため）。画面は、reason が expired のとき、ログイン画面（S-0）に「しばらく操作がなかったためログアウトしました。入力の途中の内容は保存されていません。」を出す（`mockups.md` の S-0 の文）。reason がないとき（最初からログインしていない）は、この文を出さない。期限の前の警告は出さない。
    violation: unauthenticated（reason = expired。BR1.10 の移動）
    source: AC1.1.5、Q4: A
  - id: BR1.9
    statement: ログアウトを押すと、Session を無効にして、ログイン画面に戻る。ブラウザの戻るボタンで前の画面を開いても、ログイン画面に移る。
    category: policy
    applies_to: Session
    trigger: ログアウトの操作
    logic: Session を無効にし、ログイン後の画面の内容を、ブラウザに保存させない（戻るで古い画面が見えない）。次の操作は、BR1.10 により、ログイン画面に移る。
    violation: なし
    source: AC1.1.4
  - id: BR1.10
    statement: ログインしていない操作は、ログイン画面とログイン・ログアウト以外、すべて拒否し、ログイン画面に移す。拒否は、画面の移動でも、サーバーに直接送られた操作でも、同じ。
    category: authorization
    applies_to: すべての画面とすべての操作（入口）
    trigger: 画面の場所（URL）を開く、操作を送る
    logic: IF 有効な Session がない THEN unauthenticated を返し、画面はログイン画面へ移る（開こうとした画面の場所を戻り先として覚える。戻り先は、「/」で始まり、「//」「\」「:」を含まない、アプリの中の場所だけ受け付ける。それ以外（外のアドレス、スキーム付き、「//」で始まるもの）は捨て、メニューへ移る）。「自分の情報」の確認（me）は、未ログインなら unauthenticated を返す。ログアウトは、ログイン中の利用者が、画面の操作（読み込みだけで起きない形の操作）で行ったときだけ受け付ける。無効な sessionId・未知の sessionId は、Session がないのと同じに扱う。
    violation: unauthenticated
    source: AC1.1.1、ADR-008
  - id: BR2.1
    statement: 管理者だけができる操作の前に、管理者かを確かめる。管理者でなければ拒否する。
    category: authorization
    applies_to: マスタ・設定の登録・変更・削除（u3 が呼ぶ。C1）
    trigger: requireAdmin の呼び出し
    logic: IF Session がない THEN unauthenticated。IF role が general THEN forbidden。IF role が administrator THEN 成功。拒否のとき、データは変わらない。
    violation: unauthenticated または forbidden
    source: AC1.2.2、AC1.2.3、ADR-008、C1
  - id: BR2.2
    statement: 出荷予定・出荷実績・動荷重・帳票の操作は、管理者と一般で、違いがない。これらの部品は、権限を見ない。
    category: policy
    applies_to: u4〜u7 の操作
    trigger: 操作
    logic: 権限による分岐を入れない。ログインしているかだけを、入口（BR1.10）で確かめる。
    violation: なし
    source: AC1.2.4、ADR-008
  - id: BR2.3
    statement: 現在の利用者名と権限（role）を、画面が知れるようにする。画面は、一般の利用者のとき、管理者だけの欄とボタンを、見るだけ・押せない状態で出せる。
    category: policy
    applies_to: 「自分の情報」の確認（me）
    trigger: 画面を開く、メニューを開く
    logic: ログインしていれば、{ userName, role } を返す。画面は、role が general のとき、登録・変更・削除のボタンと、合否判定基準・差の桁の欄を、使えない状態にする（使う画面は u3・u7。この規則は、その元の情報を出す）。
    violation: ログインしていなければ unauthenticated
    source: AC1.2.1、AC1.2.5、C8
  - id: BR3.1
    statement: 入力の誤りは、その欄を指して、直し方を知らせる。入力済みの内容は消さない。
    category: validation
    applies_to: すべての入力画面（共通の枠）
    trigger: 登録の操作で、入力チェックが失敗した
    logic: Result の errors の field と、欄の名前を結びつけて、欄の近くと、メッセージ欄に、文を出す。入力済みの欄の値は、そのまま残す。欄ごとの検査（必須・桁・文字の種類・範囲）は、各ユニットが持つ。ここでは、共通の検査の部品（コード・数値・日付・時刻）を提供する（BR3.9）。
    violation: invalid_input
    source: AC7.1.1、FR8.1
  - id: BR3.2
    statement: 登録の操作は、確認を出し、「はい」で保存する。削除の確認は、既定の選択を「いいえ」にする。
    category: policy
    applies_to: すべての登録・削除（共通の確認の枠）
    trigger: 登録・削除のボタン
    logic: 確認のダイアログを出す。登録は、既定が「はい」。削除は、既定が「いいえ」。
    violation: なし
    source: AC7.1.3
  - id: BR3.3
    statement: 登録ボタンを押したあと、処理が終わるまで、ボタンを押せなくする。サーバー側の二重登録の防止は、行わない。
    category: policy
    applies_to: すべての登録ボタン（共通の部品）
    trigger: 登録ボタンの押下
    logic: 押した直後に、ボタンを無効にする。成功・失敗のどちらでも、処理が終わったら、有効に戻す。要件 FR8.2 は、サーバー側の識別子による防止を求めていないが、stories の決定（Q7: 画面側だけ）を優先する。したがって、画面を 2 つ開いて同時に登録する、などの二重登録は、防がない。
    violation: なし
    source: AC7.1.4、Q7（stories の決定）
  - id: BR3.4
    statement: 一覧が、空・読み込み中・読み込みの失敗のとき、3 つを別の表示にし、何が起きたかと、次にすることを知らせる。
    category: policy
    applies_to: すべての一覧（共通の部品）
    trigger: 一覧を開く
    logic: 読み込み中は、読み込み中と分かる表示。0 件は、「データがありません」と、次の操作の案内。失敗は、失敗の理由と、再読み込みのボタン。
    violation: なし
    source: AC7.1.6
  - id: BR3.5
    statement: Enter を押すと、次の入力欄へ移る。Enter で登録を送信しない。最後の欄で Enter を押したときは、登録ボタンへ移る。
    category: policy
    applies_to: すべての入力画面（共通の動き）
    trigger: 入力欄での Enter
    logic: 次の入力欄がある THEN そこへ。ない THEN 登録ボタンへ。ボタンにフォーカスがあるときの Enter は、そのボタンの操作として扱う。複数行の入力欄では、Enter は改行（その場合は、別のキーで次へ移る）。日本語の入力の変換中（IME の確定前）の Enter は、変換の確定として扱い、次の欄へは移らない。選択式の欄（プルダウン）では、Enter は、その欄の選択の確定として扱い、次の欄へ移る。
    violation: なし
    source: AC7.2.1、Q8（stories の決定）
  - id: BR3.6
    statement: メニューから、すべての画面へ、キーボードだけで移動できる。帳票の拡大率・ページ送りも、キーボードで切り替えられる。
    category: policy
    applies_to: メニュー（S-1）と共通の枠
    trigger: キーボード操作
    logic: メニューの各項目は、Tab と Enter で選べる。画面の中の操作の順番は、見た目の順と同じにする。帳票の操作は u7 が、同じ決まりで作る。
    violation: なし
    source: AC7.2.3、NFR4
  - id: BR3.7
    statement: 画面幅 360px 以上で、横スクロールなしで表示できる。2 段階（360px 以上、1024px 以上）の幅に対応する。
    category: constraint
    applies_to: 共通の枠（各画面が従う）
    trigger: 画面の表示
    logic: 枠は、2 段階の幅に合わせて並べ替わる。操作の最適化は求めない。
    violation: なし
    source: AC7.2.4、NFR3
  - id: BR3.8
    statement: 状態を示す表示（合否・成功・エラー・警告）は、色だけでなく、文字か枠でも分かるようにする。
    category: policy
    applies_to: メッセージ欄と状態の表示（共通の部品）
    trigger: 状態の表示
    logic: 色に加えて、アイコンと文字を必ず付ける。
    violation: なし
    source: AC7.2.5、NFR4
  - id: BR3.9
    statement: 共通の入力の検査（日付・時刻・コード・数値）を、同じプログラムの中の部品として提供する（外に出す操作（API）ではない）。日付は yyyy-MM-dd の形で、年は 2000〜2099。時刻は HH:mm の形。コードは半角英数字とハイフン。数値は、マイナス・全角・指数・カンマを含まない。
    category: validation
    applies_to: 日付・時刻・コード・数値の欄（各ユニットが、サーバー側の検査で使う。画面側も同じ決まりで、先に確かめてよい）
    trigger: 登録の操作
    logic: 範囲や形が違えば、invalid_input（その欄の名前付き）を返す。許す桁・範囲は、使う欄の側が渡す。検査の最終の判断は、サーバー側が行う（画面側の検査は、使いやすさのためで、代わりにならない）。
    violation: invalid_input
    source: AC7.1.1、AC7.1.2
  - id: BR3.10
    statement: 新規で登録しようとして、同じ番号がすでにあるときは、既存を上書きせず、重複として知らせる。新規か更新かは、画面の状態で決める。
    category: policy
    applies_to: 登録の画面の動き（共通の枠）
    trigger: 登録の結果が duplicate
    logic: 画面は、duplicate の errors を、重複の知らせとして出す。重複の判定は、各ユニットが持つ。上書きの操作は、更新の状態（既存の行を選んだ）のときだけ行う。
    violation: duplicate
    source: AC7.1.5
  - id: BR3.11
    statement: 一覧がある画面で、矢印キーで行を選ぶと、選んだ行の内容が入力欄に出る。
    category: policy
    applies_to: 一覧の共通の部品
    trigger: 矢印キー
    logic: 上下の矢印で、選択を動かす。選んだ行の内容を、入力欄に出す。行の内容と、入力の中身の対応は、各画面が決める。
    violation: なし
    source: AC7.2.2
  - id: BR3.12
    statement: ログインしたあとは、メニューが開く。画面名・項目名は、旧アプリの用語を使う。
    category: policy
    applies_to: メニュー（S-1）
    trigger: ログインの成功、メニューへの移動
    logic: メニューは、`mockups.md` の S-1 の並びに従い、契約マスタ（現場情報）・配合情報・計量ビンマスタ・会社名・工場名（S-6d）・出荷予定・出荷実績・動荷重（表面水含む）・単位量計量印字記録を出す。会社名・工場名からは、S-6d（US2.4）が開く。一般の利用者にも、マスタと会社名・工場名の項目を出す（見るだけ。BR2.3）。
    violation: なし
    source: AC7.2.6
```

## 人が読む規則の一覧

| ID | 分類 | 内容（要約） |
|---|---|---|
| BR1.1 | constraint | 利用者は admin と user の 2 人だけ |
| BR1.2 | policy | 初期のパスワードは環境変数。未設定なら乱数を作り、一度だけ表示 |
| BR1.3 | constraint | パスワードは元に戻せない形で保存し、ログ・画面に出さない |
| BR1.4 | policy | 正しければログインし、メニュー（または戻り先）へ |
| BR1.5 | validation | 失敗の知らせは、どちらが違うかを言わない |
| BR1.6 | policy | ログイン失敗の回数制限なし |
| BR1.7 | policy | 同時ログインを許す |
| BR1.8 | policy | 無操作 30 分でログイン画面へ。操作のたびに数え直す。警告なし |
| BR1.9 | policy | ログアウトで無効化。戻るで前の画面を開けない |
| BR1.10 | authorization | 未ログインの操作はすべて拒否し、ログイン画面へ。戻り先はアプリの中だけ |
| BR2.1 | authorization | 管理者だけの操作の前に、管理者かを確かめる |
| BR2.2 | policy | 出荷・帳票の操作は、権限の違いなし |
| BR2.3 | policy | 利用者名と権限を、画面が知れるようにする |
| BR3.1 | validation | 入力の誤りは、欄を指して知らせ、入力は消さない |
| BR3.2 | policy | 登録の確認は既定「はい」、削除の確認は既定「いいえ」 |
| BR3.3 | policy | 登録ボタンは、処理中だけ押せない |
| BR3.4 | policy | 一覧の 3 つの状態を別の表示にする |
| BR3.5 | policy | Enter で次の欄へ。登録は送信しない |
| BR3.6 | policy | メニュー・帳票の操作は、キーボードだけでできる |
| BR3.7 | constraint | 360px 以上で、横スクロールなし。2 段階の幅 |
| BR3.8 | policy | 状態は、色だけでなく、文字・枠でも分かる |
| BR3.9 | validation | 共通の入力の検査（日付・時刻・コード・数値） |
| BR3.10 | policy | 重複は上書きせず、重複として知らせる |
| BR3.11 | policy | 矢印キーで行を選ぶと、入力欄に出る |
| BR3.12 | policy | ログイン後はメニュー。旧アプリの用語 |

## Sources

- [Q2] ログイン失敗の回数制限なし。[Q3] 同時ログインを許す。[Q4] 操作のたびに数え直し、警告なし。[Q5] パスワードは画面から変えられない。[F1] 未設定なら乱数を作り、一度だけ表示。
- `stories.md` の US1.1・US1.2・US7.1・US7.2 の受け入れ条件。`decisions.md` の ADR-008。`contract-summary.md` の C0・C1・C10。

## Assumptions & Open Questions

- 乱数のパスワードの表示先（起動の画面）と、乱数の作り方・ハッシュの方式は、NFR 設計で決める。[assumption]
- BR1.6（回数制限なし）は、自分の PC で動かす前提。ネットワークに公開するときは、見直す。[assumption]
- BR3.9 の共通の検査の部品を u1 に置くのは、各画面の検査の書き方を揃えるため。部品の置き場は、設計のあとで確かめる。[assumption]
- AC1.2.1・AC1.2.5 の、一般の利用者のときの「押せない状態」は、u3（マスタ・設定）と u7（帳票の条件）の画面が作る。u1 は、元の情報（BR2.3）と、共通の部品を出す。[assumption]
