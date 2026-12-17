## Review

**Verdict:** NOT-READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-09
**Iteration:** 1
**Verdict Dictated:** no

**Prior findings**

| ID | Severity | Where | Status |
|---|---|---|---|

**New findings**

| Severity | Location | Finding | Required action |
|---|---|---|---|
| Blocking | construction/u1-foundation/functional-design/rules.md > BR3.12、functional-spec.md > 画面の仕様 S-1 | メニューの項目が 7 つで、`mockups.md` の S-1 にある「会社名・工場名」（S-6d、US2.4）が入っていない。AC7.2.6 の列挙にも無いため、そのまま写したと思われる。このままでは、S-6d を開く入口を作るユニットが無くなる（u3 は画面を作るが、メニューは u1 が持つ）。BR3.12 の「マスタの項目は一般にも出す（見るだけ）」とも、S-6d の AC2.4.3 が噛み合わない。 | BR3.12 と S-1 の項目に「会社名・工場名」を、`mockups.md` の S-1 のとおり「マスタ／出荷／帳票」の 3 つのまとまりごとに足す。AC7.2.6 との差は、`mockups.md` を優先したと、根拠つきで書く。 |
| Blocking | construction/u1-foundation/functional-design/rules.md > BR1.3 と BR1.2、entities.md > InitialUserSetting | BR1.3 は「ログにも画面にも出さない」と例外なしで書く一方、BR1.2 は乱数のパスワードを起動の画面（コンソール）に表示する。コンソールの出力は、ふつうログとして残る。AC1.1.6 と NFR8 は「ログや画面にパスワードは出ない」と言い切っており、F1 B の表示がこれに反するのかどうかが、どこにも書かれていない。さらに、設定から読んだ値は一切表示しない、という線引きも BR1.2 の中でしか分からない。コード生成が、表示を実装するか迷う。 | BR1.3 に例外を明記する（乱数で作った初期パスワードの、起動時の 1 回の画面表示だけ）。その表示は、ファイルなどに残るログの出力先へは流さない、設定から読んだ値は表示しない、と書く。AC1.1.6 / NFR8 との関係と、残る危険（コンソールの記録が残る環境）を Assumptions に書き、NFR 要件・設計へ確認事項として渡す。BR1.2 の violation 欄（空文字の扱い）は logic へ移す。 |
| Blocking | construction/u1-foundation/functional-design/rules.md > BR1.8、functional-spec.md > W4 | 「無操作」の定義が、上流と食い違ったまま閉じていない。Q4: A と BR1.8 は「サーバーへの操作」で数えるが、`interaction-spec.md`（5. 状態の扱い）は「画面の操作（キー・クリック）がない時間」と定義している。入力に 31 分かけて登録を押すと、前者は期限切れにするが、後者は期限内になる。実装（サーバーだけか、画面の時計も要るか）が変わるのに、選んだ側と理由が無い。あわせて、(1) 「自分の情報」（me）の呼び出しが lastActivityAt を更新するかが不明（C8 は me を期限の確認に使うとあり、更新するなら、確認が自分で期限を延ばす）、(2) 期限の境界が entities.md は「30 分を過ぎた」、BR1.8 は「30 分以上」、(3) ログイン画面に、期限切れで来た理由を伝える方法が無く、S-0 の文言（「しばらく操作がなかったためログアウトしました。…」）と BR1.8 の文言が異なる。テストの合否が決められない。 | 「無操作」はサーバーへの操作で数える（Q4: A）と明記し、`interaction-spec.md` の定義は置き換える旨と、入力中に切れる危険を受け入れた理由を書く。me・ログイン・ログアウトが lastActivityAt を更新するかを、操作ごとに表で決める。境界を「30 分以上」に揃える。理由を S-0 へ渡す方法（理由の種類だけを論理的に定める。ログアウト後・初回と区別する）と、表示する文言を `mockups.md` に合わせて決める。期限切れで移るときの戻り先を覚えるかも書く。 |
| Blocking | construction/u1-foundation/functional-design/rules.md > BR3.1、BR3.9、functional-spec.md > 共通の枠の部品の表 | u1 が「共通の入力の検査の部品」（日付・時刻・コード・数値）を提供するとあるが、`contract-summary.md` の C10（ScreenFrame）の部品 8 つにも C0 にも、これに当たる取り決めが無い。C10 の利用者は画面で、`interaction-spec.md` は「サーバー側の検査が正」と言うので、検査の部品はサーバー側の呼び出しになり、C10 では表せない。functional-spec.md は「C10 の部品」の表にこれを並べているため、取り決めがあるように読める。u3〜u7 が、使う入口を知らないまま、各自で書き直す恐れがある。また BR3.9 は日付の形式（`yyyy-MM-dd`、FR8.1）を挙げていない。 | 共通の入力の検査を、C10 の部品と別のものと位置づけ、(a) 取り決めに足す（持ち主 u1、使う側 u3〜u7、失敗は invalid_input）のか、(b) u1 の部品にせず各ユニットが持つのかを決めて書く。(a) なら、契約の変更として `contract-summary.md` に戻す扱いを明記する。日付の形式 `yyyy-MM-dd` を BR3.9 に足す。 |
| Minor (non-blocking) | construction/u1-foundation/functional-design/rules.md > BR2.3、BR3.6、traceability.json > AC1.2.1・AC1.2.5・AC7.2.3 | AC1.2.1・AC1.2.5 は、画面を u3・u7 が作るのに、BR2.3 だけで status が OK になっている（元の情報を出すだけ）。functional-spec.md の「要件の抜けの確認」は「`traceability.json` の行き先で扱う」と書くが、traceability.json にそのような行き先の欄は無い（誤った参照）。AC7.2.3 の帳票の拡大率・ページ送りも同じ。assumption として書かれているのは良いが、追跡の表からは、u1 の範囲の外が見えない。 | traceability.json に、u3・u7 へ渡す部分（AC1.2.1・AC1.2.5・AC7.2.3 の帳票の部分）を、別の行（partial など、判別できる形）で記録する。functional-spec.md の「行き先」の参照を直す。 |
| Minor (non-blocking) | construction/u1-foundation/functional-design/rules.md > BR1.4、BR1.10 | 戻り先の安全の基準が「アプリの中の場所だけ」では、合否が決められない。`//example.com`、`\`、スキームつき、ログイン画面自身・ログアウトへの戻り先（ループ）をどう扱うかが無い。 | 「`/` で始まり、`//`・`\`・スキームを含まない、ログイン・ログアウト以外の場所」のように、判定できる形で書く。受け付けないときは、メニューへ移る。 |
| Minor (non-blocking) | construction/u1-foundation/functional-design/rules.md > BR1.1、BR1.2、BR1.5、BR1.9、entities.md > Session | 角の扱いが無い。(1) 空・空白だけの利用者名／パスワードで、ログインしたときの応答（BR1.5 と同じ文でよいか、field を付けるか。field を付けると、どちらが違うかを区別させない決まりと緩む）。(2) 環境変数の値が空白だけ、または極端に短いとき。(3) 失敗の応答時間の差による利用者名の存在の判別（BR1.5 は「応答の違い」としか書かない）。(4) ログイン時の Session の作り直し（すでに Session の ID を持つブラウザで、再ログインしたとき）。(5) ログアウトの CSRF（他サイトからのログアウト要求。ログアウトの操作の種類）。(6) 期限切れ・終了した Session の後始末。(7) パスワードの設定を変えて再起動したとき、既存の Session を無効にするか。 | NFR 設計へ渡す確認事項として、functional-spec.md の Assumptions に、7 点を並べる。(1)(2) は、規則として決める（空は BR1.5 と同じ文、field は空、空白だけの設定値は未設定扱い、など）。 |
| Minor (non-blocking) | construction/u1-foundation/functional-design/rules.md > BR3.3、BR3.5 | (1) FR8.2 に「同じ登録を二度送っても、データを重複して作らない」が残り、BR3.3 の「サーバー側は行わない」（Q7 の決定）と食い違う。決定が優先すると、一言書くとよい。(2) BR3.5 は、`interaction-spec.md` の日本語の変換中の Enter（フォーカスを動かさない）、セレクトを開いているときの Enter、Shift+Tab を扱っておらず、「別のキーで次へ移る」のキーも決まっていない。このシステムには複数行の欄が無い（`interaction-spec.md`）ので、その分は削れる。 | (1) BR3.3 に、FR8.2 より Q7 の決定が優先と書く。(2) BR3.5 に、変換中・セレクトの動きを加え、複数行の欄の分は削る（または、将来の想定と明記する）。 |
| Minor (non-blocking) | construction/u1-foundation/functional-design/entities.md > Session、functional-spec.md > Session の状態 | 状態の図は、Expired・Ended と None の区別が、データの上で定義されていない（実際には、無効になった Session の記録か、記録なしか）。同じ ID の Session で、ID が分からないときや、無効な ID の扱いも、None に入る旨が無い。 | Session の状態の表に、「不明な ID・無効な ID は None」と、Expired・Ended が、データの状態なのか、表示上の区別かを書く。 |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| 照合（読んで確かめた） | traceability.json の upstream_ids 23 件（US1.1・1.2・7.1・7.2 の AC）は、すべて coverage にある。BR の参照先は rules.md に存在する。 | 構造上は問題なし。ただし、AC1.2.1・AC1.2.5・AC7.2.3 の OK は、u1 の範囲だけの OK（Minor を参照）。 |
| 契約の照合（C0・C1・C8・C10） | requireAdmin の失敗（unauthenticated・forbidden）、HTTP の対応、me の 401 は、BR1.5・BR1.10・BR2.1 と整合。BR1.5 の失敗は invalid_input（400）で、期限切れ（401）と区別されており、矛盾なし。 | C10 に無い「共通の入力の検査」だけが、取り決めの外（Blocking を参照）。 |
| 境界の照合（ADR-008、unit-of-work U1） | u1 は、ほかのユニットへの依存を持たない。BR2.1 の呼び出し側（u3）と、BR2.2 の「権限を見ない」は ADR-008 のとおり。 | 問題なし。 |
| 技術に依存しないか | コード・ライブラリ名は無い。「環境変数」「コンソール」は、元の決定（US1.1、F1）の語で、許容範囲。 | 問題なし。 |

### Summary

ログインと権限の核（BR1.1〜BR1.10、BR2.x）は、C0・C1・C8 と ADR-008 に整合し、F1 B の置き換えも、前の決定と Construction の決まりに沿っている。ただし、メニューに「会社名・工場名」が無いこと、乱数のパスワードの表示と BR1.3 の食い違い、「無操作」の定義の未解決、C10 に無い入力検査の部品の 4 点は、あとの段階を誤らせるため、直してからもう一度見る必要がある。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
