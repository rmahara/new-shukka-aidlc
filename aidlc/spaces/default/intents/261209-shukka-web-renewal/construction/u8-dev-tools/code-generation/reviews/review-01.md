## Review

**Verdict:** NOT-READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-17
**Iteration:** 1
**Verdict Dictated:** no

### Prior findings

None.

### New findings

| ID | Severity | Location | Finding | Required action |
|---|---|---|---|---|
| N1 | Blocking | tools/reconcile/run.ts > exitCodeOf / summarize (fullCoverage) | 「比べた値が 0 件なら終了コード 1」（security-design の完全性の項、code-summary の終了コード表も同じ主張）が実装されていない。`valuesCompared` は要約に出るだけで、終了コードの判定に使われていない。`fullCoverage` は「比べた伝票の数 = DB の伝票数かつ欠落 0」だけで決まる。そのため (a) DB に伝票が 0 件で、正解データも空なら「全件を比べた（0 / 0）」で終了コード 0、(b) 正解データが全伝票のキーを持つが `rows: []`・`items: {}` で空なら、1 つも値を比べずに終了コード 0 になる。`checkCoverage` も `min(6, slipsInDb)` のため DB が空なら下限が 0 になる。突き合わせ道具が、何も比べずに合格を返せる。専用のテストもない（tests/u8/reconcile に 0 件のケースがない）。 | 比べた値が 0 件なら終了コード 1 にする（`--allow-partial` でも 5 にしない）。「全件」の条件に、伝票だけでなく項目の網羅も含めるか、含めない場合は設計との差として code-summary に明記する。DB が空・正解データが空・伝票だけあって項目が空、の 3 ケースのテストを足す。 |
| N2 | Major | tools/reconcile/compare.ts > compareSheet / fullCoverage | 伝票単位の網羅しか見ていない。正解データの伝票が 1 項目だけでも、その伝票は「比べた」に数えられ、全伝票を 1 項目ずつ控えれば「全件を比べた」で終了コード 0 になる（`complete` が true でない限り、帳票にあって控えにない行は差にならない）。設計は「全伝票・全項目を比べたときだけ 0」。FR9.3 の合格を狭い控えで出せる。 | 全件の判定を、`complete: true` の伝票だけで満たす、または項目の網羅度を要約に出して 0 の条件に含める。設計との差として code-summary に書き、依頼者が了解したことを残す。 |
| N3 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u8-dev-tools/code-generation/code-summary.md > 専用のテストがない項目 | NFR8.68（突き合わせの全出力にパスワードが出ない・`--env-file` がない）と NFR8.76（127.0.0.1 以外へ通信しない）に専用のテストがない。実装は `HOST: '127.0.0.1'`・乱数パスワード・`LOG_LEVEL: 'silent'` で守っているように読めるが、`fetch` の宛先は `server.address`（`app.listen` の戻り値）で、127.0.0.1 の固定を検査するものがない。NFR8.73（dist に入らない）は、`vite build` が tools を含まないことの検査がない。これらは「自己申告のみ」で、正しさは確かめられていない。 | 3 項目の小さなテストを足す: reconcile の全出力（stdout/stderr）にパスワードの文字列が含まれないこと、`server.address` が `127.0.0.1` で始まること、`vite build` の出力に `tools/` の名前が含まれないこと。足さないなら、依頼者の了解を承認で明示する。 |
| N4 | Minor | tests/u8/reconcile/pagesRoute.test.ts | ページ分けの期待値が、新システムの出力で固定されており、独立した正解ではない（code-summary の差 8 で自己申告済み）。2 方式の一致の検査としては有効だが、自己一致を許さない方針（NFR7.56）の趣旨からは弱い。 | 現状の注記を維持し、旧アプリの印刷結果との一致は、手の控えの `pages` で確かめることを unit-test-instructions に残す。 |
| N5 | Minor | tools/common/workspace.ts > createDir | 一時のフォルダは `local-data/` の下に作るが、`local-data/` が Git に無視されていることを確かめない（`.gitignore` が将来外れると、旧 DB のコピーが追跡対象になりうる）。取り込み・突き合わせの引数の検査では確かめている。 | 作成前に `checkIgnore` で `local-data/` を確かめ、無視されていなければ拒否する。 |
| N6 | Minor | tests/u1/web/setup.ts | `configure({ asyncUtilTimeout: 5000 })` の 1 行の追加のみで、期待値は変えていない。許容範囲だが、u1 のテスト設定への変更なので承認で示すこと（code-summary は既に示している）。 | 対応不要（承認で確認）。 |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| 実行（npm test / check） | 未実行 | 時間と読み取りのみの権限のため、コードを読んで確認した。code-summary の件数・カバレッジの数字は確かめていない。 |
| コードの読み（安全: 旧 DB・空でない取り込み先・パス・出力） | 問題なし | `copyFileSync` のバイトコピーのみで旧 DB を SQLite で開かない。`-wal`/`-journal` を拒否。取り込み先が空でなければ拒否。`--confirmed-fictional` が必須で、何も読む前に検査。`checkPlace` が realpath・根の外・`local-data`/`data` のみ・`git check-ignore` が 'ignored' 以外（判定不能含む）なら拒否。出力は `output.ts` だけが console を使い、固定の文・理由・表・列・キーのみ。ハードコードされた認証情報はなく、パスワードは `randomBytes`。 |
| コードの読み（正しさ: 取り込み） | 問題なし | 1 つの `runWriteTransaction`、事前検査（孤児・ASCII NOCASE の畳み・制約）、事後検査（`foreign_key_check`・件数）、失敗時は新規作成ファイルを削除。10 進は `decimalCodec` の文字列のまま。`Number()`/`parseFloat` の使用はなし。 |
| コードの読み（部分比較） | 一部問題 | N<M は終了コード 1 または 5 で、先頭に「FR9.3 は未達。比べた N / M」。`source` は 3 値の enum で、自己一致を拒否。ただし N1・N2 の穴がある。許容差は文字の完全一致（trim のみ）で 0。 |
| 設計との差 9 件 | 妥当 | 特に `verifyCopy` のバイト列ハッシュ比較は、開くと `-wal` ができるという理由が妥当で、むしろ安全側。 |
| ファイル・関数の大きさ | 問題なし | 最大 mapping.ts 300 行（800 以下）。ネストの深いものは見当たらなかった。関数 50 行超は全数を確認していない。 |

### Summary

取り込み側の安全（旧 DB を変えない・全体を 1 取引・値を出さない・パスの検査）はコードで確かめられた。一方、突き合わせは「比べた値が 0 件」でも終了コード 0（「全件を比べた」）を返せ、設計と code-summary の主張に反するため NOT-READY。N1 を直し、N2・N3 に対応するか依頼者の了解を残せば READY にできる。Blocking 1・Major 2・Minor 3。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
