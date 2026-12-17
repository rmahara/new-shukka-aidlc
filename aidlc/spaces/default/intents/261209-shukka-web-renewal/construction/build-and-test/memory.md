<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->
- 2026-12-17T12:10:00+09:00 — 目標の一覧は「NFR の細目 1 つ 1 行」で作った（238 行）。1 つの細目に 2 つの目標が入るもの（u2 NFR9.1・u7 NFR9.20・u8 NFR6.10・NFR8.75）は 2 行に分けた。NFR2.1 は u1・u2 に重複があるので、Target ID に unit を前置した。
- 2026-12-17T12:11:00+09:00 — 実ブラウザで動かしていない画面の目標（360px・1024px の幅、キーボードだけの操作、印刷、ブラウザでの時間）は、jsdom のテストが成功しても Unverified にした。状態を文字とアイコンで示す NFR4.2 だけは、マークアップの確認なので Met にした（解釈の分かれ目。親の確認が要るかもしれない）。
- 2026-12-17T12:12:00+09:00 — 各ユニットの `npx vitest run tests/uN` は、`npm run check`（R1）の部分集合だが、ユニットごとの件数を取るために 1 回ずつ走らせた。`--project timing tests/uN/timing` は R2 の部分集合なので別には走らせていない。
- 2026-12-17T12:40:00+09:00 — Evidence の Met は「そのテストが今回成功した」こと。各テストが NFR の要求を確かめているかは、各ユニットの Code Generation の点検に任せ、全件を読み直してはいない（ID を名指しするテストは grep で確認）。

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->
- 2026-12-17T12:21:00+09:00 — 各ユニットの unit-test-instructions.md は「`tests/uN` の実行に時間のテストは含まれない」と書くが、実際は含まれた（パスの絞り込みが `timing` project にも効く。RU の合計 1913 = R1 の 1877 + skip 36）。そのため `npx vitest run tests/u2` で u2 の時間のテストが動き、1 件失敗した（24.43 ミリ秒、目標 20）。
- 2026-12-17T12:28:00+09:00 — u2 の時間のテストの切り分けの再実行（R2b）を 1 回だけ行った。26.78 ミリ秒でまた失敗。機械の負荷だけが原因とは断定できず（全体の負荷は約 4% だが、ウイルス対策の常駐などが動いていた）、目標・実装は変えず、Not Met として記録した。ループバックはしていない（親の判断を待つ）。
- 2026-12-17T12:30:00+09:00 — u2 の NFR9.1 は 2026-12-10 に本人が 5 ミリ秒・0.2 秒から 20 ミリ秒・1 秒に見直したが、u2 の unit-test-instructions.md と nfr-design/security-design.md の 70 行目は 5 ミリ秒・0.2 秒のまま。テストと nfr-requirements は 20 ミリ秒・1 秒。文書の食い違いとして記録した（直していない）。
- 2026-12-17T12:32:00+09:00 — u7 の code-summary.md は NFR8.66（遅い帳票の warn）の専用のテストがないと書くが、tests/u7/server/unitWeighing.test.ts に「遅い帳票の記録（NFR8.66）」のテストがある。テストがある方を採った。u8 の NFR4.8 の文面は `npm run reconcile` だが、実際の script 名は `compare:legacy`。
- 2026-12-17T12:50:00+09:00 — 親の指示にない行を 2 つ足した: `story/AC2.4.2`・`story/AC2.4.4`（Unverified）。u3 が「印字は u7」として N/A にしたが、u7 が追跡しておらず、会社名・工場名の印字を確かめるテストがない。センサーは covered と判定し、handed_off に出なかった。

- 2026-12-17T04:00Z: ループバック 1 回目。u2 の NFR9.1(a)（1 伝票 20 ミリ秒以内）が、機械がすいていても約 24 ミリ秒で Not Met。依頼者が「Retry with fix」を選んだため、u2-calculation のコード生成に戻って計算を速くする（目標は変えない）。詳細は test-results.md の `## Loop-Back Log`。

- 2026-12-17T14:50:00+09:00 — Loop-back 1 のあとの再実行（Modify）。R1 成功（1877 件・行 97.53%・6042/6195）、`npm audit` 0 件、時間のテスト 3 回（CPU の負荷 前 13・4・9%）がすべて成功、RU1〜RU8 が全部成功（RU2 は 168 件で、前回失敗した 1 伝票も成功）。u2 の NFR9.1(a) は Not Met から Met。時間のテストは平均値を出力しないので、4 回の表明の成功が根拠で、20 ミリ秒に対する余裕は今回の実行では測れていない（実装担当の測定は 14〜20 ミリ秒）。「Loop-back 1 の使用 1/3」を `## Loop-Back Log` に追記した。
- 2026-12-17T14:52:00+09:00 — Unverified 25 件を、実ブラウザだけが未実施 19・人の作業 4（u8 の NFR6.10(b)・NFR7.57・NFR8.75(b)・FR9.3）・テストの不足 2（AC2.4.2・AC2.4.4）に分けた。親の依頼は「Unverified は人手・実ブラウザ」だったが、AC2.4.2・AC2.4.4 は人の作業ではなくテストを足す作業なので、そう記録した（ステージの規定では、ブラウザだけの未実施以外の Unverified は失敗の扱い）。`report` は呼んでいない。
- 2026-12-17T15:20:00+09:00 — 依頼者が「Retry with fix」を選んだ（メッセージ 6c740705）。Loop-back 2 として u7 に AC2.4.2・AC2.4.4 のテストを足す。人の作業 4 件と実ブラウザ 19 件はループバックでは直せないので、再実行後もゲートで伝える。使用 2/3。
- 2026-12-17T14:53:00+09:00 — 修正で `parseDecimal`・`surfaceFactor` の結果の使い回し（モジュールの変数）が入った。u2 の NFR2.1（状態を持たない）のテストは成功しているので Met のまま。方針の文は `code-summary.md` によれば `security-design.md` に明記済み（この段階では設計文書を読んでいない）。
- 2026-12-17T14:54:00+09:00 — u7 の NFR8.66 と u8 の NFR4.8（`npm run reconcile`。実際は `compare:legacy`）の食い違いは、この段階の文書の記述を事実に合わせた（Matrix・`build-instructions.md`・「既知の限界」5）。他ユニットの文書は直していない。

- 2026-12-17T16:35:00+09:00 — Loop-back 2 のあとの再実行（Modify）。AC2.4.2・AC2.4.4 は、`tests/u7/server/companyName.test.ts`（11 件）が成功し、`sensor-traceability` も `built_in` と出したので、Unverified から Met。R1: 1888 件成功（前回 +11）・行 97.53%・失敗 0。`npm audit` 0 件。Matrix: Met 233・Not Met 0・Unverified 23（実ブラウザ 19・人の作業 4）・N/A 1。
- 2026-12-17T16:36:00+09:00 — 1 回目の実行の時間のテストが割れた（T2 24.17・T3 20.24 ミリ秒と 36 伝票の合計 1,244.8 ミリ秒、RU8 の取り込み 8,807 ミリ秒）。CPU の負荷の値（前 12〜23%）は低かったが、同じ PC で `Tokyo.Hanbai.Api.Tests`（別のプロジェクト。CPU 約 395%）が動いているのを見つけた。`Win32_Processor.LoadPercentage` の前後 1 点の値では、この負荷が見えなかった。目標は下げず、そのプロセスがいないことと負荷 12% 未満を確かめて（in-stage 修正 1 回）やり直し、時間のテスト 3 回・RU8・RU2 が成功した。やり直しの組でも u8 の値は通常の 1〜15 倍ぶれており、PC は完全には静かでなかった。失敗は環境の負荷と判断したが、断定ではない。他人のプロセスは止めていない。
- 2026-12-17T16:37:00+09:00 — 前回の文書の不整合のうち、u7 の NFR8.66・u2 の時間目標は、親の連絡のとおり直った。残りは、各ユニットの指示書の「`tests/uN` に時間のテストは含まれない」の誤りと、u8 の NFR4.8（`npm run reconcile`。実際は `compare:legacy`）。後者は `u8-dev-tools/nfr-requirements/security-requirements.md` の 75 行目にまだある（食い違いとして記録。他ユニットの文書は触っていない）。

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->
- 2026-12-17T12:35:00+09:00 — 目標の網羅を優先して、行を 257 に増やした（NFR の細目をまとめずに 1 行ずつ）。読みやすさは下がるが、「まとめすぎない」という指示を優先した。Evidence は、ファイル名の略記（`uN name`）で短くした。
- 2026-12-17T12:36:00+09:00 — 実ブラウザの道具（Playwright など）を入れて Unverified を減らすことは、「新しいライブラリは入れない」の指示により、しなかった。その代わり、手の確認の手順（誰が何をするか）を Evidence に書いた。

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
- 2026-12-17T12:45:00+09:00 — （解決済み: Loop-back 1 で実装を直し、14:50 の再実行で Met。）u2 の NFR9.1（1 伝票 20 ミリ秒）の余裕を数字で確かめる別の測定をするかは、依頼者の判断。
- 2026-12-17T12:46:00+09:00 — FR9.3（旧アプリとの全件の突き合わせ）をどう進めるか（全件を手で控える・分岐 B・未達を了解）。納入書だけ `complete: true` の伝票を全項目とみなす解釈の確認も。
- 2026-12-17T12:47:00+09:00 — `team.md` は「自動の実行（CI）は使わない」だが、計画には後続の `ci-pipeline`（EXECUTE）がある。CI の義務を ci-pipeline の責任（N/A）にした整合を、CI Pipeline の段階で確認したい。
- 2026-12-17T12:48:00+09:00 — AC2.4.2・AC2.4.4（会社名・工場名の印字）のテストを u7 に足すか。足りない境界（通しの HTTP の 1 本の流れ・実ブラウザの確認）も、親に報告した（新しいテストは書いていない）。
