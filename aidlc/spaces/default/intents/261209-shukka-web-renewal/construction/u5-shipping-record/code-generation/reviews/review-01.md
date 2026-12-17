## Review

**Verdict:** NOT-READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings
なし

### New findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| N1 | Blocking | src/web/slip/SlipsScreen.tsx > DateSelect、src/web/slip/useSlipData.ts > dates、src/server/slip/slipStore.ts > listDates（設計: functional-spec.md W1・rules.md BR44.1 の「候補は伝票がある日」） | 「表示する出荷日」の選択肢は「伝票がある日」と「いま表示している日」だけで、予定はあるが伝票がまだない日は選べない。画面を開くと伝票がある一番新しい日が出るので、2 日目以降は、その日の最初の伝票（AC4.1.1 の入口）を登録しようとしても、今日の予定が予定の選択肢に出ない（予定の選択肢は表示日の予定だけを読む）。出荷日を入力する別の欄もなく、毎日の運用で登録の流れが成り立たない。テストは、伝票のある日だけを選ぶ場面しか確かめていない（slips.test.tsx は 2026-12-01 の選択のみ）。設計の取りこぼしがそのまま実装されている（過去のレビューの Minor「表示する出荷日の候補が未確定」が解消されていない）。 | 候補の日に「予定がある日」（u4 の予定の日の一覧）と「今日」も加える。サーバー側の候補の操作を広げるか、画面で u4 の予定の日と合わせる。そのうえで「伝票がまだない今日に予定があるとき、日を切り替えて最初の伝票を登録できる」テストを足し、設計文書（W1・BR44.1）も合わせて直す。 |
| N2 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u5-shipping-record/code-generation/traceability.json > AC4.2.5、src/web/slip/deliveryNote.ts、tests/u5/web/slips.test.tsx > 納入書ボタン | AC4.2.5 の前半「伝票を選んで納入書ボタンを押すと納入書の画面が開く」は、`openDeliveryNote` が何もしない作りで、満たされていない（移り先は u7 の TODO）。追跡文書は AC4.2.5 を `OK` と書き、テストも「選んでいるときは何もしない」を期待値にしており、実装の写しで空振りしている。 | AC4.2.5 を「一部（案内の文だけ）」として記録し、移り先の接続を u7 の受け入れ項目として申し送る。テストの題名・期待値は「移り先未実装のため何もしない（暫定）」と分かる書き方にする。 |
| N3 | Minor | src/web/slip/SlipFields.tsx > LockedFields、src/web/slip/useSlipEditor.ts > selectedRow | 伝票を選んだ状態で一覧の読み直しが失敗するなど、選んだ行が一覧から外れると `selectedRow` が undefined になり、読み取りの欄（予定・伝票No・累計台数）が丸ごと消えるのに、修正・削除はできる状態のまま残る。 | 選んだ行が見つからないときは選択を解除するか、選択時点の行を保持して読み取りの欄を出し続ける。 |
| N4 | Minor | src/server/slip/routes.ts > planLogKey | 登録の失敗の記録に、形が不正なときは利用者が送った出荷日の文字（32 文字まで）がそのまま出る。車番・製造量・発時刻は出ないので要件には触れないが、「入力値を記録に出さない」の例外として設計に書かれていない。 | 形が不正なときは固定の語（例: `invalid-key`）にするか、設計の安全の節にこの例外を明記する。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| npx vitest run tests/u5 | PASS: 12 ファイル・225 テスト | 通るが、N1 の場面（予定だけある日）と N2 の移り先は確かめていない |
| npx eslint src/server/slip src/web/slip tests/u5 | 出力なし（エラー・警告なし） | 問題なし |
| npx tsc -p tsconfig.server.json --noEmit | 出力なし（エラーなし） | 問題なし |

### Summary

サーバー側は設計どおり（取引の中の確認・採番・保存、conflict／unexpected の振り分け、10 進を文字のまま扱う、u4 の口への登録と起動の確認、最大の再利用と欠番、BR40〜BR46）で、確認した範囲に不具合はない。一方、画面の「表示する出荷日」が伝票のある日に限られるため、2 日目以降は新しい日の最初の伝票を登録できず（N1）、これは設計の取りこぼしを実装が引き継いだ Blocking である。N2（納入書の移り先が未実装なのに追跡が OK）も合わせて直すこと。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
