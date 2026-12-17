## Review

**Verdict:** NOT-READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings

なし

### New findings

| ID | 重大度 | 場所 | 内容 | 直し方 |
|---|---|---|---|---|
| N1 | Blocking | construction/u4-shipping-plan/functional-design/rules.md > BR34.2・BR34.3、functional-spec.md > W6 | 契約・配合の見張りが「出荷実績」の件数を、どうやって数えるかが決まっていない。BR34.2 は「伝票の件数を u4 自身の口（BR34.3）で数え、同じ結果に足す」とするが、u4 の口は「予定のキー（出荷日・出荷No・枝番）」ごとに伝票を数える形である。契約コードや配合番号から数えるには、その契約・配合の予定を全部引いて 1 件ずつ口を呼ぶ（N+1）か、別の問い合わせが要る。どちらかは書かれていない。さらに、(a) u3 の実装（src/server/master/deletionGuard.ts）の `GuardTargetKind` は `Contract`・`Mix`・`Bin` だけで `ShippingPlanEntry` を表せず、`countUsages(key: string)` の key は 1 つの文字なので、3 つ組のキーを文字にする書式（例: `2026-12-09\|1\|1`）が未定のままでは、u5 が登録する見張りの形が決まらない。(b) u3 の起動の確認（guardCheck.ts の `EXPECTED_REGISTRANTS`）も `GuardTargetKind` 型の表なので、u5 を確認の対象に足す仕組みは別に要る。(c) 予定の削除で返す in_use の details が「件数」とだけあり、C7 の `{ total, byUsedBy }` の形かどうか不明。u5 が u4 の口に合わせて作れず、AC3.2.3 と AC2.1.4・AC2.2.6 の「実績を先に判定する」が実現できるか確かめられない。 | 次を書く。(1) u4 の口の名前・入力（予定のキーの文字の書式。区切りと桁）・出力（`[{ usedBy: 出荷実績, count }]`）。(2) 契約・配合の見張りが実績を数える方法。例: 口に「契約コード（または配合番号）で、その予定の伝票を数える」問い合わせを足し、u5 に同じ名前で登録させる。または、u4 の見張りが予定のキーを引いて 1 回の SQL でまとめて数える。N+1 にしないこと。(3) u3 の見張りの型に頼らない、u4 自身の起動の確認（登録者の表）。(4) in_use の details を C7 と同じ `{ total, byUsedBy }` にそろえる。 |
| N2 | Major | construction/u4-shipping-plan/functional-design/rules.md > BR35.1、functional-spec.md > W1、contract-summary.md > C8 `/api/plans` | 「今日」をどの時計・時刻帯で決めるかがない。省略時の表示日（AC3.2.1）はサーバーが「今日」を求めるが、旧システムは利用者の PC の日付だった。サーバーが UTC で動くと、日本の午前 9 時までは「昨日」になり、今日の予定があっても別の日が開く。リポジトリのコードにも、確認した設計資料にも、時刻帯の決めはない。 | 「今日」を決める時刻帯（日本時間にする、画面が今日の日付を送る、など）を決め、BR35.1 に書く。時計は差し替えられる形にし、テストで固定できるようにする。 |
| N3 | Major | construction/u4-shipping-plan/functional-design/entities.md > ShippingPlanEntry・InstructionMixValue（表の定義）、rules.md > BR36.2・BR34.1 | 表どうしの結び付き方が書かれていない。u1 のデータベースは `foreign_keys = ON`（src/server/db/database.ts）で動く。(a) 外部キーを張るなら、予定→契約・配合、指示値→ビンが u3 の削除（見張りを通ったあと）や、u8 の初期データの取り込みの順序に影響する。張らないなら、旧システムと同じ「アプリで守る」と書く必要がある。(b) 指示値→予定は「予定の削除で一緒に消す」だけで、取引の中で明示的に消すのか `ON DELETE CASCADE` なのかが不明。(c) 指示値の `instructionValue` に桁の決めがなく、予定数量だけが 3.2 桁と決まっている（取り込みで何を受けるか決まらない）。 | 外部キーの有無と、削除の仕方（明示の DELETE か CASCADE か）を entities.md に書く。指示値の桁（整数・小数の桁）を、旧システムの表（legacy-investigation.md §2.1 T_YOTEI_SHIJI）から決めて書く。 |
| N4 | Minor | construction/u4-shipping-plan/functional-design/entities.md > entity_constraints の 2 番目 | 「1 つの出荷No は 1 つの契約だけ。ただし、途中の枝番を削除したあとは、この限りでない」は、BR31.1 の採番（その契約の MIN 出荷No、なければ MAX+1）からは起きない。どの削除の順でも、別の契約が同じ出荷No を使うことはなく、例外の根拠（Q5）は「同じ契約で出荷Noが一意とは限らない」という別の話に読める。開発者がこの制約を実装すべきか、例外を再現すべきか迷う。 | 例外の文を消し、「採番の結果として 1 つの出荷No は 1 つの契約になる。保存先では強制しない（一意の根拠は PK だけ。Q5）」と言い切る。 |
| N5 | Minor | construction/u4-shipping-plan/functional-design/rules.md > BR30.2・BR36.1、entities.md > plannedQuantity | 予定数量を文字で持つとき、保存する書式（`.5`・`5.`・`007`・`1.50` を受けるか、どう直して保存するか）が決まっていない。u3 は「先頭の不要な 0 を直してから保存（`007` は `7`、`0.50` はそのまま）」と決めている。u4 が違う書式で保存すると、u2・u7 の表示や突き合わせ（FR9）で揺れる。getPlans が見つからないキーをどう扱うか（省く／not_found）も書かれていない。 | u3 の数値の保存の規則にそろえ、BR30.2 に 1 行で書く。getPlans は、見つからないキーを「結果から省く」か「not_found にする」かを決める。 |
| N6 | Minor | construction/u4-shipping-plan/functional-design/rules.md > BR34.1、BR33.1 | 存在しない予定の削除を not_found にする（旧システムは 0 件の DELETE をそのまま成功にした）。修正の not_found は旧システムに合っているが、削除は旧システムからの変更で、そう書かれていない。大きな影響はない。 | 旧システムとの違いとして、BR34.1 に一言書く（または「すでに無ければ成功」に合わせる）。 |

### 確認したこと（問題なし）

- AC3.1.1〜AC3.2.5 のすべてに、規則の受け皿がある。traceability.json の target はすべて実在の BR を指し、孤立した規則はない（BR30.1・BR30.3・BR34.2・BR34.3 は reverse で N/A の理由つき）。
- 採番（MIN／MAX+1・欠番を埋めない・999／99 の上限・表記 %03d-%02d）、重複（同じ出荷日・契約・配合。既存の番号を知らせる）、更新（予定数量・開始時刻・備考だけ。not_found）、削除（実績の件数・取引の中で再確認・指示値も削除）、表示日（今日があれば今日、なければ最新）、登録後・削除後の動きは、FrmYotei.cs の読んだ範囲と一致する。
- 同時実行は、u1 の `runWriteTransaction`（`BEGIN IMMEDIATE`）の中で、重複の確認・採番・保存を行う設計で足りる（better-sqlite3 は同期で、書き込みは直列化される）。PK と (出荷日・契約・配合) の UNIQUE は、アプリ外の書き込みへの裏付けとして妥当。
- 契約・配合の見張りは、u3 が `checkDelete('Contract', 保存済みの綴り)` の形で呼ぶ（contractService.ts・mixService.ts）ので、`countUsages(key)` を保存済みの綴りで比べればよい。ビンの見張り（指示値の行を「出荷予定」と数える）は、u3 の binService の警告（配合表・動荷重だけ）と矛盾しない。
- C8 の失敗の種類と HTTP ステータス（invalid_input 400、not_found 404、duplicate・in_use・conflict 409、unauthenticated 401）は u1 の errors.ts の表と合う。権限は「ログインだけ」で FR7.2 に合う。数量は 10 進数の文字で持つ。
- 実データへの不適切な参照、legacy-shukka・new-shukka への直接の参照はない（調査メモの参照だけ）。

### Validation Tool Results

このステージに指定された検証ツールはなく、実行していない（設計の読み合わせと、u3 の実装・旧システムの該当箇所の確認のみ）。

### Summary

予定の業務の規則は旧システムとよく合っているが、契約・配合・ビンの削除の見張りのうち、「出荷実績を、予定の口を通して契約・配合ごとに数える」部分の形（キーの書式・問い合わせ・起動の確認・details）が決まっておらず、u5 が合わせて作れない。これを直せば、N2（今日の時刻帯）と N3（表の結び付き）と合わせて、READY にできる。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
