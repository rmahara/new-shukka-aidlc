## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 2

### Prior findings

| ID | Status | Evidence |
|---|---|---|
| N1 | Resolved | `run.ts` の `exitCodeOf` は、先頭で `valuesCompared === 0 \|\| differences > 0` を終了コード 1 にする。そのあとに `fullCoverage` なら 0、そうでなければ `--allow-partial` で 5、なしで 1。0 件と差ありが、一部のみ（5）より先に判定されるので、`--allow-partial` でも 5 にならない。`valuesCompared` は `compare.ts` の `Collector.add` で、両側に値があるものだけを数える（欠落は数えない）。`fullCoverage` は、DB の伝票が 1 件以上・比べた伝票数 = DB の伝票数・欠落 0・`partialSlips` 0・`valuesCompared` > 0 の全部が必要。`checkCoverage` は、正解データが 0 伝票のときは止めず、run に任せる。`reconcileCompleteness.test.ts` が 4 経路（DB 空、DB 空かつ正解データ空、DB ありで正解データ空、伝票はあるが `rows: []`・`items: {}`）を、通常と `--allow-partial` の両方で終了コード 1 と先頭行で検査している。 |
| N2 | Resolved（解釈の 1 点は新しい指摘 M1 として残す） | `partialSlipCount` は、伝票ごとに、納入書・単位量計量のすべての控えが `complete === true` のときだけ完全とする。1 つでも `complete` でなければ「項目は一部のみ」になり、既定は 1、`--allow-partial` は 5。`complete: true` の納入書は、帳票にだけある値のある項目を `missing-in-truth` の差にし（`compareNotes`）、`complete: true` の単位量計量は、帳票にだけある行を差にする（`compareSheet`）。テストは、1 項目だけの控え（0 にならない・5）、complete 一致（0）、complete と非 complete の混在（一部のみ）を検査している。code-summary の差 10 と終了コード表にも書かれている。 |
| N3 | Resolved | `reconcileCompleteness.test.ts` が、`fetch` を包んで本物の要求を通しつつ、ログイン本文から実際のパスワードを集め、32 文字以上であること、`result.all`（標準出力と標準エラー）に含まれないことを検査する（成功の実行と、差で失敗する実行の両方）。宛先は、記録した全 URL が `http://127.0.0.1:` で始まることを検査し、要求数が 2 を超えることも確かめる。`httpRoute.ts` は実際に `fetch(base + path)`、`HOST: '127.0.0.1'`、`LOG_LEVEL: 'silent'`、`randomBytes` を使っており、テストと実装が対応している。dist の検査は、`vite.config.ts`・`tsconfig.web.json` の入力と、dist/web があればその中身を見る（dist がなければ何もしない）。実際に `vite build` を走らせるものではない。 |
| N4 | Not resolved（Minor のまま・対応不要） | 前回も対応不要。ページ分けの期待値は新システムの出力で固定されたままだが、code-summary の差 8 に自己申告がある。 |
| N5 | Resolved | `workspace.ts` の `createDir` が、一時のフォルダを作る前に `checkIgnore(root, 'local-data/.u8-probe') !== 'ignored'` を確かめ、無視されていない・判定できないなら `usageError`（終了コード 2）で拒否する。`workspace.test.ts` が、`.gitignore` に `local-data/` がない場合（拒否・フォルダに何も作らない）、Git のない根（拒否・`local-data` を作らない）、非同期版を検査している。`tmpRepo.ts` の他のテスト用の根は、Git リポジトリ化と `local-data/` の無視を再現している。 |
| N6 | Resolved（対応不要） | code-summary の Assumptions に、u1 のテスト設定の変更が承認で示す項目として残っている。 |

### New findings

| ID | Severity | Location | Finding | Required action |
|---|---|---|---|---|
| M1 | Major | tools/reconcile/compare.ts > partialSlipCount、code-summary.md > 設計からの差 11 と Assumptions | 納入書の控えだけが `complete: true` で、単位量計量印字記録の控えがまったくない伝票は、全項目とみなされる。`partialSlipCount` は、その伝票に存在する控えの `complete` だけを見るため、単位量計量の控えが 1 つもなくても完全になる。実際は、その伝票の単位量計量の値（FR9.3 の核である数値）が 1 つも比べられていなくても、全伝票が納入書だけの完全な控えなら、終了コード 0 の「全件」になる。FR9.3 の合格を、核の数値を見ずに出せる穴になる。ただし、実装担当の解釈として code-summary の差 11 と Assumptions に明記されており、利用者・依頼者の確認待ちとして示されているため、隠れてはいない。Blocking にはしない。 | 依頼者・利用者の判断を、承認で明示して残す。判断が「単位量計量も必須」なら、`partialSlipCount` が、DB の各伝票に単位量計量の控え（`complete: true`）があることも要求するよう直す。 |
| M2 | Minor | tools/reconcile/notation.ts > CHAR_TABLE、tests/u8/reconcile/notation.test.ts | 全角空白の対応を削除した結果、値の途中にある全角空白（`A　B`）は半角に直らず、差として残る（前後は `trim()` が全角空白も除くので影響なし）。より厳しい側（差が出る側）への変更で、値を甘くはしないが、正解データを手で書く利用者には、見かけの差になりうる。表にないものは直さない、という notation.ts の方針とは一致している。 | 対応不要。注意として unit-test-instructions に一文あれば足りる。 |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| 実行（npm test / check） | 未実行 | 依頼どおり、実行はせず読んで確かめた。件数・カバレッジの数字は確かめていない。 |
| コードの読み（終了コードの順序） | 問題なし | 0 件・差あり（1）→ 全件（0）→ 一部のみ（5 または 1）の順で、誤りなし。 |
| コードの読み（テストの期待） | 問題なし | reconcileFlow・partial・performance は、期待が弱められたのではなく、「complete なしの控えは 0 にならず 1（または 5）」へ厳しくなった。0 を期待するテストは、`complete: true` の全項目一致の 1 件だけ。 |
| コードの読み（安全） | 問題なし | 旧 DB はコピーのバイト比較で触らず、突き合わせの前後のハッシュ・変更時刻・`-wal` の不在をテストが確かめる。出力は固定の文と項目名のみで、値の目印（MARKER）が出ないテストがある。パスワードは出力に出ない。 |

### Summary

前回の Blocking（N1）と Major（N2・N3）は、コードとテストで解消を確かめた。N5 も解消。残るのは、納入書だけ `complete: true` の伝票を全項目とみなす解釈（M1・Major 1 件）で、code-summary に明記済みだが、承認で依頼者の了解を残すこと。Blocking 0・Major 1・Minor 1（加えて前回の N4 が Minor のまま）。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
