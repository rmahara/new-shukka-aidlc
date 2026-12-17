# u8-dev-tools コードの要約

## 作ったもの

開発用の 2 つのコマンド（アプリの一部ではない。`tools/` に置き、`src/` から読み込まれない）。`src/` は変更していない。

- **`import-legacy`**（`npm run import:legacy`）: 旧システムの SQLite（架空のサンプルだけ）を、新システムの SQLite へ取り込む。旧 DB は SQLite で開かず、バイト列でコピーし、そのコピーを読み取り専用で読む。事前の検査（1 回目の読み。メモリはキーとバッチ単位の値だけ）→ 1 つの書き込み取引（2 回目の読み。C9 の順）→ 書いた後の検査（`foreign_key_check`・件数・一意）。失敗は取り消し、何も残さない。値を出力に出さない（理由の種類・表・列・キーだけ）。`--confirmed-fictional` が必須。
- **`reconcile`**（`npm run compare:legacy`）: 取り込み先の一時のコピーで新システムを起動し（`127.0.0.1`・乱数のパスワード・空きポート）、帳票の 2 つの GET を呼んで、正解データ（手の控え。分岐 A）と文字の完全一致で比べる。補助の経路（同じプロセスで `layout.fit` の 2 方式のページ分けを比べる）。差の一覧と、全件でないときの固定の 1 行。
- 取り込みの方式は C（直接の INSERT。事前の検査と書いた後の検査つき。表の `CHECK`・外部キー・`UNIQUE` は有効のまま）。PDF の取り出し（分岐 B）は作っていない。新しい依存は足していない。

### ファイル

- `tools/common/`（9）: `exitCodes`・`errors`・`summary`（出力）・`args`・`paths`・`gitIgnore`・`workspace`・`freePort`・`output`。
- `tools/import-legacy/`（14）: `legacySchema`・`rowMapper`・`mapping`・`validate`・`constraints`・`counts`・`sqliteError`・`settings`・`legacyCopy`・`legacyReader`・`writer`・`postCheck`・`run`・`main`。
- `tools/reconcile/`（14）: `truthSchema`・`truthLoad`・`truthCheck`・`notation`・`compare`・`pages`・`ranges`・`reportResult`・`targetCopy`・`httpRoute`・`inProcess`・`diffReport`・`run`・`main`。
- `tests/u8/`（36）: `support` 5（`legacyDb`・`fixture`・`handTruth`・`tmpRepo`・`runTool`）、`guards` 9、`import` 10、`reconcile` 11（レビュー 1 回目のあとに `reconcileCompleteness.test.ts` を追加）、`timing` 1。

## 既存ファイルの変更

- `.gitignore`（`local-data/`）・`.prettierignore`（`local-data/`）。
- `package.json`（scripts に `import:legacy`・`compare:legacy`。依存は増やしていない）。
- `tsconfig.server.json`（`include` に `tools` と `tests/u8`）。
- `eslint.config.js`（既存の区画への追加: 10 進の禁止に `tools/**`・`tests/u8/**`、`no-restricted-imports` の `src/**` と `src/calc/**` に `**/tools/**`、`output.ts` だけ `no-console` off、`no-eval` など。T15 の項は残っている）。
- `vitest.config.ts`（新しい project `tools`〔groupOrder 2・`fileParallelism: false`〕、`coverage.include` に `tools/**`、`tools/**` の行 80% の下限、`tools/**/main.ts` を除外、時間のテストの対象に `tests/u8/timing`）。
- `README.md`（「開発用の道具（旧システムの取り込み・突き合わせ）」の節）。
- **u1 のテストの設定 `tests/u1/web/setup.ts`**: `configure({ asyncUtilTimeout: 5000 })` を足した（親の判断）。カバレッジつきの全体実行の負荷で、u5 の画面テスト 1 件が、既定の 1 秒の待ちに間に合わず落ちたため。**待ちの上限だけを広げた**（期待・目標の値は変えていない）。計画にない変更で、u1 のテストの設定への追加なので、承認の依頼で示す。
- 変えていないもの: `src/`（u7 の `PageLayout`・`DEFAULT_LAYOUT` は、`layout.ts` の直接 import で使った。`index.ts` への `export` は足していない）、`schema.ts`、既存の期待。

## 終了コード

| コード | 意味 | 例 |
|---|---|---|
| 0 | 成功 | 取り込み完了／**全伝票・全項目**（各控えが `complete: true`）を比べて差 0／`--help` |
| 1 | 差・欠落あり、または全件でない（既定） | 値の不一致・伝票の欠落・**比べた値が 0 件（`--allow-partial` でも 1。取り込み先が空・正解データが空・行や項目が空）**・比べた範囲が伝票・項目のどちらかで全体でなく `--allow-partial` がない |
| 2 | 拒否（何も書いていない） | 引数なし・`--confirmed-fictional` なし・取り込み先が空でない・旧 DB の `-wal`・`-journal`・既存の `--report`・禁止の置き場所・ファイルがない（正解データを含む）・**`local-data/` が Git に無視されていない（判定できないときを含む。一時のフォルダを作る前の確認）** |
| 3 | データの失敗（取り込みは取り消し済み） | 形・孤児・一意などの検査の失敗・`source` が不正・2 つ目の控えの不一致・6 伝票未満・1 つの出荷No だけで上限超え・旧 DB が SQLite でない |
| 4 | 想定外 | 書き込み中の失敗（容量・I/O）・既定の経路と補助の経路の不一致 |
| 5 | 差はないが、一部だけ比べた | `--allow-partial` で、比べた範囲が全体でない（FR9.3 は未達。要約の先頭に「FR9.3 は未達。比べた N / M」。項目が一部のときは「項目は一部のみ（N 伝票）」も出る）。比べた値が 0 件のときは 5 にならず 1 |

## テスト

- 実測（`npm run check`。レビュー 1 回目の修正後）: **`tools` project 258 件 + 時間のテスト 3 件**（すべて成功。修正前は 240 件）。全体は 118 ファイル・1877 件成功（36 skip）。テスト関数の本数（静的）は 218（`guards` 70・`import` 71・`reconcile` 74・`timing` 3）で、`it.each` の展開で 258 件になる。計画の見込み（約 215 件）より多い。
- カバレッジ（行）: 全体 97.52%（下限 80%）、`tools/common` 92.57%、`tools/import-legacy` 97.16%、`tools/reconcile` 96.08%。入口の `main.ts` は除外し、子プロセスのテスト（`guards/entry.test.ts`）で確かめた。
- 時間（目標の値は変えていない）: **NFR9.27** 取り込み（サンプル規模・20 回）の最大 544 ミリ秒（目標 5 秒）、旧 DB の読みは 18 回で一定。**NFR9.29** 36 伝票の突き合わせ 約 1.9 秒（目標 60 秒。36 伝票は 1 項目ずつの控えなので、終了コードは 1）。**NFR9.28**（目安・記録のみ）100,000 行の取り込み 約 6.0 秒・282 MB。
- 手で計算した小さい例（期待の文字をテストに直接書いたもの）で、取り込み → 突き合わせ → 差 0 → 値を 1 つ変えて差の検出、までを通している。

## 規則（NFR）とテストの対応表

| NFR | 主なテスト |
|---|---|
| NFR1.14〜NFR1.16（10 進は文字・比率 0 は NULL・桁の補正） | `import/mapping.test.ts`、`import/validate.test.ts` |
| NFR2.17（事前の検査・全制約）・NFR2.18（件数） | `import/validate.test.ts`・`constraints.test.ts`（網羅の見張り）・`counts.test.ts` |
| NFR2.19・NFR2.21（1 取引・取り消し・書き込み中の制約違反） | `import/importAtomic.test.ts`・`sqliteError.test.ts`・`importFailure.test.ts` |
| NFR2.20（再実行） | `import/importRerun.test.ts` |
| NFR4.8・NFR7.50（使い方・終了コード） | `guards/entry.test.ts`・`args.test.ts`・`errors.test.ts` |
| NFR7.51（落ちを成功にしない・0 件は 1・項目の網羅・5） | `reconcile/reconcileCompleteness.test.ts`・`partial.test.ts` |
| NFR7.52・NFR7.53（完全一致・差の報告） | `reconcile/compare.test.ts`・`reconcileFlow.test.ts`・`diffReport.test.ts` |
| NFR7.54（取り込み先を変えない） | `reconcile/reconcileSafety.test.ts` |
| NFR7.55（ページ分けの 2 方式） | `reconcile/pagesRoute.test.ts` |
| NFR7.56〜NFR7.58（自己一致の拒否・検算・表記） | `reconcile/truthLoad.test.ts`・`truthCheck.test.ts`・`notation.test.ts`・`reconcileSafety.test.ts` |
| NFR8.67・NFR8.74（場所・入力の検査） | `guards/args.test.ts`・`structure.test.ts` |
| NFR8.69・NFR8.70・NFR8.75（旧 DB・再実行・確認フラグ） | `import/importGuards.test.ts`・`importRerun.test.ts` |
| NFR8.71（置き場所・git） | `guards/paths.test.ts`・`structure.test.ts` |
| NFR8.72・NFR8.77（値を出さない・要約の項目） | `guards/output.test.ts`・`import/importFailure.test.ts`・`validate.test.ts`・`reconcileSafety.test.ts` |
| NFR8.73（本番から読み込まれない） | `guards/lintRules.test.ts`・`structure.test.ts`・`reconcile/reconcileCompleteness.test.ts`（`vite.config.ts`・`tsconfig.web.json` に `tools/` が入らない・既存の `dist/web` に `tools/` の名前がない。静的な検査） |
| NFR8.68・NFR8.76（認証情報・外へ通信しない・依存を増やさない） | `reconcile/reconcileCompleteness.test.ts`（パスワードが全出力に出ない・差のある失敗でも出ない・`fetch` の宛先が `http://127.0.0.1:` で始まる）・`reconcileFlow.test.ts`（実サーバーを通す）・`guards/structure.test.ts`（依存の増減） |
| NFR9.27〜NFR9.29（時間） | `timing/performance.test.ts` |

## 受け入れ基準（AC）とテストの対応

| AC | テスト |
|---|---|
| AC8.1.1 | `import/importFlow.test.ts`（サンプルの形・`--expect-sample-counts`） |
| AC8.1.2・AC8.1.3 | `import/mapping.test.ts`・`importFlow.test.ts` |
| AC8.1.4 | 自動は `structure.test.ts`（DB が追跡されない）。実データの確認は手の確認（下の「実データの確認」） |
| AC8.2.1 | 利用者の手の控え（Build and Test）。読み込みと検算は `truthLoad.test.ts`・`truthCheck.test.ts` |
| AC8.2.2・AC8.2.3 | `reconcile/reconcileCompleteness.test.ts`・`reconcileFlow.test.ts`・`partial.test.ts`・`diffReport.test.ts` |

## 設計からの差

1. `NULL` → 空文字にした個数は、`paddedByColumn` に `表.列:null-to-empty` の形で入れた。
2. 行ごとの検査（形・範囲・必須・型）は `mapping.ts`、`validate.ts` は重複・孤児・食い違いだけを受け持つ（設計の分け方からの変更）。
3. NFR9.27 の「読み 9 回」は、検査と書き込みの 2 通しで 18 回（設計の Assumptions どおり）。
4. 突き合わせの `verifyCopy` は、取り込み先を SQLite で開かず、バイト列のハッシュで比べる（開くと `-wal` が横にできるため）。
5. 正解データのファイルがない場合は、終了コード 2（置き場所の誤り）。
6. 正解データ JSON の形は `{version, source, declared, deliveryNotes[], unitWeighing[]}`。`sumChecks`・`pages`・`decimalPlaces`・`complete` は任意。
7. `legacyReader` は、SQLite でないファイルでは値を出さず終了コード 3。
8. **`tests/u8/reconcile/pagesRoute.test.ts` のページ分けの期待は、新システムの出力で固定したもので、手計算の独立な正解ではない**（ファイル内に注記がある）。2 方式の一致と、差の検出の仕組みを確かめるものにとどまり、旧システムのページ分けの正しさの証明ではない。旧アプリの印刷結果との一致は、Build and Test の手の確認と、利用者の控えの `pages` で確かめる。
9. 計画の「テスト約 215 件」は、実測 258 件（展開後）+ 時間 3 件。ファイルの分け方は計画から変わった（`structure`・`lintRules` を `guards` にまとめた、など）。
10. **「全件」の条件（レビュー 1 回目の指摘 N1・N2 への対応。設計の「全伝票・全項目を比べたときだけ 0」を実装で具体化した）**: 比べた値が 0 件なら、終了コード 1（`--allow-partial` でも 5 にしない）。全伝票が正解データにあり、各伝票の控え（納入書・単位量計量）がすべて `complete: true` のときだけ「全件」（終了コード 0）。そうでなければ、要約に「項目は一部のみ（N 伝票）」が出て、既定は 1、`--allow-partial` なら 5。正解データの納入書の控えに、任意の `complete?: boolean` を足した（`truthSchema.ts`）。`complete: true` の納入書は、帳票にだけある値のある項目を `missing-in-truth` の差にする。`valuesCompared` は、両側に値があるものだけを数える。要約に `partialSlips` を足した。
11. **納入書だけ `complete: true` の伝票は、単位量計量印字記録を控えていなくても、全項目とみなす。**（実装担当の解釈。利用者・依頼者の確認が要る。下の Assumptions）
12. 一時のフォルダ（`workspace.ts` の `createDir`）は、作る前に `local-data/` が Git に無視されているかを確かめ、無視されている以外（判定できないときを含む）は終了コード 2 で拒否する（レビュー 1 回目の N5）。`tests/u8/support/tmpRepo.ts` は、無視つきの Git リポジトリを作る形に変え、Git のない根を作る `makeTmpRootWithoutGit` を足した。
13. `notation.ts` から「全角空白 → 半角空白」の対応を削除した（値の中の全角空白を、控え側だけ書き換えて食い違わせてしまうため。前後の空白は、これまでどおり除いて比べる）。

## 実行していないもの・テストが薄いところ

- **実サンプルの取り込みと全伝票の突き合わせ（FR9.3）**は、利用者が手元で行う（`unit-test-instructions.md`）。この段階では行っていない。件数と一致・不一致の数だけを、あとで記録する。
- **FR9.3 は、手の控え（分岐 A）では、全伝票を、全項目写して `complete: true` を付けたときだけ満たせる。** 控えた伝票だけ・1 項目ずつの控えだと、要約の先頭に「FR9.3 は未達。比べた N / M」（項目が一部なら「項目は一部のみ（N 伝票）」も）が出て、終了コードは 0 にならない（`--allow-partial` で 5、なしで 1）。全件にするには、全伝票・全項目を手で控えるか、分岐 B（PDF を読む開発用の依存。依頼者の確認後に別の作業）が要る。
- **`vite build` は走らせていない。** NFR8.73 の「`dist/` に `tools/` が入らない」は、`vite.config.ts`・`tsconfig.web.json` に `tools/` が入らないこと、既存の `dist/web` に `tools/` の名前がないことを、静的に検査した（`reconcileCompleteness.test.ts`）。実際のビルドは、`npm run check` の build 工程が通している。
- NFR8.68・NFR8.73・NFR8.76 は、レビュー 1 回目のあとに専用のテスト（`reconcileCompleteness.test.ts`）を足した。`--env-file` が scripts にないことは、`package.json` を目で確認した（テストではない）。
- ブラウザ・画面はない（該当なし）。分岐 B のテストはない。

## 注意（正直に書く点）

- **最初の実装で、一部のファイルの書き込みに、シェル（heredoc と `node -e`）を使った**（`mapping.ts` の末尾の追加、`compare.test.ts` の一括置換）。計画の決まり（Write/Edit のみ）から外れる。内容は、書いたあとに読み直し、`npm run check` で検証した。u3〜u6 で見つかった既知の未解決と同じ種類の逸脱で、承認の依頼で示す。レビュー 1 回目の修正は、Write/Edit だけで行った。
- **取り込み方式 C は、u3〜u6 の業務チェックを通らない**（直接 INSERT。表の `CHECK`・外部キー・`UNIQUE` は有効）。取り込んだ値を、画面で保存し直すと、業務の規則で弾かれることがある。
- 旧システムの日付・時刻の形・`HANTEI_KIJUN_1〜6` と基準 6 列の対応（u3 のコードで確かめて実装）は、実データで確かめていない。想定と違えば、取り込みは `shape`・`mismatch` で止まる（安全側）。
- 強制終了で一時のフォルダが残りうる。次回の実行で知らせるだけで、自動では消さない。

## Sources

- `nfr-requirements/security-requirements.md`・`tech-stack-decisions.md`・`traceability.json`、`nfr-design/security-design.md`・`traceability.json`、`inception/contract-design/contract-summary.md`（C2・C3・C8・C9）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`（FR9.1〜FR9.3）、`inception/user-stories/stories.md`（US8.1・US8.2）。`functional-spec`・`rules`・`entities` は、u8 には機能設計の段がなく、存在しない。
- `code-generation/code-generation-plan.md`・`unit-test-instructions.md`、u7 の `code-generation/code-summary.md`（書き方の手本）。
- `team.md`（develop ブランチ、test-after、行 80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。
- テストの件数・カバレッジ・時間は、実行した結果（`npm run check`、時間のテスト）。ファイルの件数は、`tools/`・`tests/u8/` の一覧と、静的な `it(` の数（`source-manifest.json` に全ファイル）。

## Assumptions & Open Questions

- 分岐 A（手の控え）で FR9.3 を満たすには、全伝票・全項目を写して `complete: true` を付ける必要がある。それを手でやるか、分岐 B にするか、未達を了解するかは、依頼者が決める。[assumption]
- **納入書だけ `complete: true` の伝票は、単位量計量印字記録を控えていなくても全項目とみなす**（実装担当の解釈。納入書の全項目を写せば、その伝票の突き合わせは尽くされたとする）。この解釈でよいか、依頼者・利用者が確認する。違うなら、単位量計量印字記録の控え（`complete: true`）も必須にする。[assumption]
- `tests/u1/web/setup.ts` の待ちの上限（5000 ミリ秒）の追加（u1 のテスト設定への変更。期待は変えていない）を、承認で示す。依頼者が了解するか。[assumption]

## 実データの確認

テストの値は、架空の値（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` と、手で決めた数）と、テストが作った旧 DB の見本だけ。`legacy-shukka` のサンプルのデータ・旧 DB のファイルは開いていない（構造の名前だけ）。実在の取引先名・単価・車両の番号・配合の実績は入れていない。コミットはしていない。**記録（コミット）の前に、`unit-test-instructions.md` の「実データの確認の手順」を、利用者が行う**（`git ls-files` に `*.db`・`*.sqlite`・`local-data/` がないこと、`git check-ignore` で `local-data/` が無視されること、テストの値の目視）。
