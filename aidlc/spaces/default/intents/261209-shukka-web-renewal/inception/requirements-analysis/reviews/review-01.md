Verdict: NOT-READY

### Review

**Verdict:** NOT-READY
**Reviewer:** aidlc-product-lead-agent
**Date:** 2026-12-09
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major (blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR7.1, FR7.2、前提の最後の項目、Open questions 2、範囲に入らないもの | ログインと権限が Must なのに、利用者の用意の仕方が未解決（Open questions 2）のまま。ログアウト、セッションの有効期限、ログイン失敗の繰り返し、パスワードの決め方と変更方法が要件にない（変更画面は Out of scope）。このままでは、開発は「誰がどうやってログインできるか」を決められず、QA も FR7 の合否を作れない。また「動かす場所は自分の PC の中だけ」と「利用者が複数いて権限が分かれる」の関係（同じ PC を複数人で使うのか）も書かれていない。 | FR7 に、ログアウト、セッション切れ時の動き、初期利用者（管理者・一般）の用意の方法（初期データか起動時の設定か）、パスワード変更を行わない場合の運用を、合否が判定できる形で追加する。Open questions 2 を、この段階で決めるか、決めない理由を前提に書く。 | New |
| R-02 | Major (blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR5.1 と FR7.2 | FR5.1 は「プレビューを押すと基準 6 つと差の桁を設定として保存する」。一方 FR7.2 は「一般」にマスタの登録・変更をさせない。設定値（合否判定基準・差の桁）はどちらの種類か、「一般」がプレビューで保存してよいかが決まっていない。保存先が全利用者共通か、利用者ごとかも不明で、2 人が別の基準でプレビューした場合の結果が決まらない。「配合表単位量に反映」（FR1.3）を「一般」が押せるかも書かれていない。 | 「一般」がプレビューしたときの設定の保存の可否・共通か個別かを決め、FR5.1 と FR7.2 に Given/When/Then で追加する。FR1.3 の反映ボタンの権限も明記する。 | New |
| R-03 | Major (blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR8.2 | 「同じ登録を二度送っても、データを重複して作らない」は、旧アプリにない新しい要件なのに、起点が書かれていない。「同じ登録」の定義もない。伝票は車番・製造量・発時刻が同じ 2 台が正当にありうるため、二重送信と正当な 2 件を区別する基準（送信ごとの識別子など）がなく、テストを書けない。 | 起点を書き、「同じ登録」とは何か（例: 1 回の画面表示ごとの識別子が同じ送信）を定める。伝票・バッチ・予定の各登録について、二重送信の Given/When/Then を 1 つずつ追加する。 | New |
| R-04 | Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR8.3、NFR4（キーボードだけで全操作） | 調査メモ §1.0 によると、旧アプリにはキーボード操作の実装がなく（Enter・F キー・ショートカットなし、AcceptButton なし）、「旧アプリと同じ」の方針と食い違う。新要件であることと起点（rough-mockups-questions の Q2〜Q4）は FR8.3 に書かれているが、「キーボードだけで」の範囲（Tab 順、Enter での登録、一覧の選択、帳票の拡大率・ページ送り）が不明で、検収の基準がない。「画面の見やすさ・ボタンの配置を揃える」も測れない。 | 旧アプリにない新要件であることを明記し、キーボードで行える操作の一覧（または代表のシナリオ）を Given/When/Then で書く。「見やすさ・配置を揃える」は、確認できる基準（ボタンの位置と順序が全画面で同じ、など）に直すか、削る。 | New |
| R-05 | Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR4.1〜FR4.3 | 動荷重の登録済みバッチで変えられる項目の規則が書かれていない。調査メモ §3.8 では、伝票とバッチ数は変更不可で、当日累計バッチ数・計量時刻・練量・各値は変更可。FR2.2・FR3.2 にある「変えられるのは…だけ」に当たる規則が FR4 にない。 | FR4.3 に、登録済みバッチで変更できない項目（伝票・バッチ数）と、変更できる項目を追加する。 | New |
| R-06 | Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR1.5 | 会社名・工場名は Q2 で新しい画面になったが、必須か、最大文字数、空欄の扱いが決まっていない（旧アプリには画面がなく、検査の基準がない）。 | 必須・最大文字数・空欄のときの帳票の印字（納入書の「全角空白でつなぐ」規則との関係）を決めて、受け入れ条件に加える。 | New |
| R-07 | Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR9.2、Open questions 1 | 正解データ（突き合わせの基準）の控え方が未解決で、FR9.3 の合否の基準（どの数値を、どの形式で控えるか）が FR9 だけでは決まらない。FR9.3 の Then には項目名が列挙されているが、各伝票で何を何桁で比べるかは不明。この要件が全体の成功基準なので、設計に回す前に最小限の形だけでも決めておきたい。 | 控える項目の一覧（FR9.3 の Then の列挙と同じ）と、比較の桁・許容差（なし、または 0）を FR9.2 に追加する。手順（旧アプリの動かし方）は設計・計画に残してよい。 | New |
| R-08 | Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > FR5.1、FR5.6（失敗時の動き）、FR2.4・FR3.4（「今日」の基準） | 次の隅の条件が、要件にも前提にも範囲外にも書かれていない。(1) 帳票の計算が 1 伝票でも失敗したときの動き（旧アプリは「帳票の作成に失敗しました」を出して閉じる。調査メモ §4.5）。(2) 「今日」を決める基準（サーバーの日付かブラウザの日付か）。(3) 契約コード・配合番号の重複判定が大文字小文字を区別するか（ビン記号だけが明記されている）。 | 3 点を、要件・前提・範囲外のいずれかに書く（旧アプリと同じなら、その旨を前提に追加する）。 | New |
| R-09 | Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > NFR3、NFR4、FR1.2〜FR1.3（調査メモへの参照のみ） | NFR3「レイアウトが崩れない」は基準がなく測れない（画面幅の閾値が必要）。FR1.3 は、全ビンの単位量が空欄のとき・比率はあるが単位量が全部空欄のときの動き（調査メモ §3.3 の 1 と 2-2）、合計に比率なしのビンの値も入ること（§3.3 の 2-4）を調査メモ参照だけにしている。要件の単体では QA が読めない。 | NFR3 に、確認する画面幅（例: 幅 360px 以上で横スクロールなし）を書く。FR1.3 に、上記 2 つの境界の Given/When/Then を足す。 | New |
| R-10 | Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/inception/requirements-analysis/requirements.md > 冒頭の「元になった資料」、FR1.3・FR2.5 など、前提の「調査メモ Q5」「Q6」「Q4」「Q11」、FR6.2 の「Q15」 | 質問ファイルの Q1〜Q9 と、調査メモの §5.1 の Q1〜Q15 の呼び名が同じ形で混ざり、どちらの Q か分からない（例: 前提の「調査メモ Q4」と FR2.5 の「Q1」）。根拠の印も `[Q<n>]` の形ではなく「（Q1）」と書かれている箇所があり、出典の確認に手間がかかる。 | 調査メモ側は「調査メモ §5.1 の Q4」のように書いて区別する。質問ファイルの回答は `[Q1]` の形で一貫させる。 | New |

### Summary

要件は、旧アプリの式・規則を調査メモ（§1.2、§3.3、§3.5〜§3.7、§4.4 の 5 件以上）と照合したところ、すべて一致しており、traceability.json の ID（FR1〜FR9 とその小項目、NFR1〜NFR9）も requirements.md と過不足なく一致している。Out of scope と [assumption] の印も明確で、Q1〜Q9 の回答との矛盾は見つからなかった。一方、新しい要件であるログインと権限（FR7）が未完成（利用者の用意の方法が未解決）、帳票のプレビューによる設定の保存と権限の関係が未定、二重送信の基準が未定という 3 件の Major が残っており、規則どおり NOT-READY とする。修正はいずれも小さく、直せば READY に届くと考える。
