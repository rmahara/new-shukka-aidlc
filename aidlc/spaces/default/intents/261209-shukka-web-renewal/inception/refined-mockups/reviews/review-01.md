## Review

**Verdict:** READY
**Reviewer:** aidlc-product-lead-agent
**Date:** 2026-12-09
**Iteration:** 1
**Verdict Dictated:** no

**Prior findings**

| ID | Severity | Where | Status |
|---|---|---|---|

**New findings**

| Severity | Location | Finding | Required action |
|---|---|---|---|
| Minor (non-blocking) | refined-mockups/mockups.md > S-4・S-5（横スクロールの枠）、refined-mockups/design-system-mapping.md > 幅ごとの動き | AC7.2.4 は「各画面を 360px 以上で横スクロールなしで表示できる」とだけ書いてあるが、動荷重の明細と帳票のプレビューは「横スクロールの枠」に入れる設計になっている。[assumption] と書かれてはいるが、ストーリーの文言とは食い違う。S-5 の「全体表示」が既定でなら、幅に収まるのでスクロールは要らないはずだが、そう書かれていない。 | 例外を承認時に明示してもらう（AC7.2.4 の読み方を「枠の中を除く」とする）。または帳票の既定を「幅に収まる全体表示」と書き、スクロールは拡大したときだけとする。 |
| Minor (non-blocking) | refined-mockups/design-system-mapping.md > 幅ごとの動き（一覧を「カード」にするのは S-2・S-3・S-6）、refined-mockups/mockups.md > S-4 の一覧 | 360〜1023px で一覧をカードにする対象に S-4（動荷重の一覧、6 列）が入っていない。カードにも横スクロールの枠にも入らず、AC7.2.4 を満たす方法が決まっていない。 | S-4 の一覧も、カードにするか枠に入れるかを書く。 |
| Minor (non-blocking) | refined-mockups/mockups.md > S-3 と S-4 の「表示する出荷日」、AC3.2.1・AC4.2.1・AC5.2.1 | S-3 の「予定」の選択肢は、表示中の出荷日の予定になる。ところが「表示する出荷日」に出る日が、実績のある日だけなのか、予定のある日も含むのかが決まっていない。実績がまだない日（今日の最初の伝票）を選べないと、AC4.1.1 の流れが成り立たない。S-2 でも、入力欄の「出荷日」と絞り込みの「表示する出荷日」の関係（初期値、登録後に絞り込みが移るか）が書かれていない。 | 「表示する出荷日」の候補になる日の範囲と、入力欄の出荷日の初期値を、S-2・S-3・S-4 のそれぞれで一行ずつ書く。 |
| Minor (non-blocking) | refined-mockups/mockups.md > S-6b 配合情報、requirements.md > FR6.1 | 納入書の備考の 2 行目は「配合マスタの備考」から印字される（FR6.1）が、S-6b の入力欄に備考がない。納入書の項目（細骨材率など）の元になるデータの入力元も、画面の項目に出ていない。S-6 は「確定は設計の段階」と注記されているが、起点のある項目が画面から抜けると、あとの段階で気づきにくい。 | S-6b に備考の欄を足す。または備考の入力元が別にあることを仮置きとして書く。 |
| Minor (non-blocking) | refined-mockups/mockups.md > S-4、画面ごとの状態、AC5.2.4 | バッチが 1 件もない日は「入力欄は空で、見るだけの状態」になる（AC5.2.4）が、S-4 の状態の記述にはない。S-4 の 0 件は「伝票がない旨」だけが書かれている。 | S-4 の 0 件の状態に、バッチなし（見るだけ）の表示を足す。 |
| Minor (non-blocking) | refined-mockups/mockups.md > 画面ごとの状態、画面の共通部分 | 状態の表に、削除できないとき（AC2.1.4・2.2.6・2.3.4・3.2.3・4.2.3 の件数付きメッセージ）、重複・競合のエラー（AC3.1.3・5.1.5）、サーバーの権限拒否（AC1.2.2）、削除の成功の表示が入っていない。S-6d は一覧がなく、読み込み失敗の表示も定まっていない。 | 状態の表に、削除不可・重複や競合・権限拒否・削除成功の行を足し、メッセージ欄に出すと決める。S-6d の読み込み失敗の出し方も書く。 |
| Minor (non-blocking) | refined-mockups/mockups.md > S-0、refined-mockups/interaction-spec.md > 2. キーボード操作 | ログインでパスワード欄の Enter でも送信しない、という仮置きは、Q8（登録の送信）をログインに広げたもの。使う人にとって驚きの大きい動きなので、承認で判断してほしい。また interaction-spec の「最後の入力欄の Enter でボタンへ移る」が S-0 に当たるかが、mockups.md に書かれていない。 | S-0 でも「ログインのボタンへ移る」と書くか、ログインだけ Enter で送信する例外を認めるかを、承認のときに決める。 |
| Minor (non-blocking) | refined-mockups/interaction-spec.md > 5. 状態の扱い（入力途中で別の画面へ移るときの確認ダイアログ）、3. 登録（確認の既定「はい」） | ストーリーにない動き（離脱の確認、登録確認の既定が「はい」）が仮置きで入っている。出どころ（`user-flow.md` の仮置き）は書かれているので、requirements には移っていないことの確認だけでよい。 | 次の段階で、仮置きを残すか、ストーリーに追記するかを決める。 |
| Minor (non-blocking) | refined-mockups/accessibility-checklist.md > 基準、チェック項目 | WCAG 2.1 A（Q5: B）を採りつつ、AA の項目を「参考」として入れている。AC7.2.4・AC7.2.5 と、NFR3・NFR4 とは矛盾しない。コントラスト比は「読みやすい濃さ」としか書かれていないため、検証の時に合否を決められない。 | 設計の段階で、コントラストの目安（例: 本文 4.5:1）を参考値として決める。 |

### Summary

全画面（S-0〜S-6d）が US1.1〜US8.2 の項目・状態・権限と対応しており、Q1〜Q5 の回答も反映されている。出荷予定・出荷実績・動荷重・帳票の項目は受け入れ条件と一致している。Q5（WCAG A・2 段階）は、AC7.2.4・AC7.2.5 と NFR3・NFR4 に矛盾しない。後続の段階を誤らせるものはなく、上の Minor は承認のときに見てもらえばよい（出荷日の選択肢の範囲、横スクロールの例外、備考の欄、状態の表の抜けが主なもの）。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
