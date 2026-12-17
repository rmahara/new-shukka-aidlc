# コード生成の計画 — u8-dev-tools

## Summary

- Builds: 開発用の 2 つのコマンド。(1) `import-legacy`（旧システムの SQLite を、架空のサンプルだけ、新システムの SQLite へ取り込む。旧 DB のコピーを読み取り専用で読み、事前の検査 → 1 つの書き込み取引 → 書いた後の検査）。(2) `reconcile`（取り込み先の一時のコピーで新システムを起動し、帳票の 2 つの GET を呼んで、正解データ〔手の控え。分岐 A〕と文字の完全一致で比べる。補助の経路は、同じプロセスで `layout.fit` の 2 方式のページ分けを比べる）。終了コード 0〜5。
- Touches: 新規は `tools/`（`common`・`import-legacy`・`reconcile`）と `tests/u8/`。既存ファイルへの変更は、設定と文書だけ（`.gitignore`・`.prettierignore`・`package.json` の scripts・`eslint.config.js`・`tsconfig.server.json`・`vitest.config.ts`・`README.md`）。`src/` は**変えない**（u7 の `PageLayout`・`DEFAULT_LAYOUT` は、`index.ts` へ足さず、`src/server/report/layout.ts` を直接 import する。下の前提 3）。表・`schema.ts`・見張り・口・API・画面は持たない。
- Tests: 約 215 件（`guards` 約 55・`import` 約 80・`reconcile` 約 75・時間 約 5。変換・検査・書き込みの取消・再実行・値が出ない・場所の守り・正解データの検算・突き合わせの通し・差の検出・終了コード・構造・ESLint の規則。Vitest）。全体で行 80% 以上（`tools/**` にも 80%）を `npm run check` で確かめる。

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u8`（`unit-test-instructions.md`）。

## 前提と、この計画が変えるもの

- 使う技術・書き方の規則は、`nfr-requirements/tech-stack-decisions.md`（T55〜T63）と、`nfr-design/security-design.md`（§2 構成・§3 型・§4 使う口・§5 取り込み・§6 突き合わせ・§7 引数と終了コード・§11 既存ファイルへの変更点・§13 テスト戦略・§14 対応表・§15 実装の順序）のとおり。u7 の `lintRules.test.ts`・`structure.test.ts`・`timing` の作りと、u6・u7 の `tests/*/support/` を手本にし、使えるものは使う。
- **u8 は、データの層（表・索引・制約）も、API も、画面も持たない。** Testing Contract の層のうち、「データの層」は該当なし（`schema.ts` を変えない）、「リポジトリ／読み出し」は、旧 DB のコピーを読む `legacyReader.ts`・取り込み先へ書く `writer.ts`・制約の一覧を作る `constraints.ts`、「業務の規則」は、変換・検査・正解データの検算・比べ方、「API／エンドポイント」は、2 つのコマンドの入口と引数・終了コード（HTTP は、新システムの帳票の GET を呼ぶ側）、「画面」は該当なし。データの要素を足さないので、`Adds:` の行は置かない。
- **PDF 取り出し（分岐 B）は、この計画に入れない。** 正解データの取り出しは、分岐 A（依存を足さない。利用者が旧アプリの画面・紙面から手で控えた JSON を読む）だけを実装する。分岐 B（PDF を読む開発用の依存。`pdfExtract.ts`・`extract:truth`）は、依頼者の確認と 1 伝票の試しが済んでから、別の作業として扱う。`package.json` の依存は増やさない。
- **u1〜u7 への変更は、ありません**（`src/` は触らない）。**u7 の `PageLayout`・`DEFAULT_LAYOUT` は、直接 import で足りる案を選んだ**: 実際の `src/server/report/layout.ts` は、他のファイルを import しない自己完結のファイルで、`LayoutFit`・`PageLayout`・`DEFAULT_LAYOUT` を `export` している。`tools/reconcile/inProcess.ts` が、このファイルを直接 import する（`createReportModule` などは、公開の入口 `src/server/report/index.ts` から）。`index.ts` へ `export` を足す案は採らない（u7 の公開の入口を変えず、u7 の承認済みの範囲を広げないため）。import の書き方（`.ts` 付きかどうか）は、既存の `src` の書き方に合わせる（Step 1 で確かめる）。
- **既存ファイルへの変更（設計 §11 のとおり）**: `.gitignore` に `local-data/`、`.prettierignore` に `local-data/`、`package.json` の scripts に `import:legacy`（`node tools/import-legacy/main.ts`）と `compare:legacy`（`node tools/reconcile/main.ts`）（依存は足さない。`--env-file` を付けない）、`eslint.config.js`（既存の区画の `files` と `patterns` への**追加**: 下の前提 4）、`tsconfig.server.json` の `include` に `tools`・`tests/u8/{import,reconcile,guards,support,timing}`（`tsconfig.tools.json` は作らない）、`vitest.config.ts`（下の前提 5）、`README.md`（使い方の節）。
- **`eslint.config.js` の変更は、既存の区画への追加だけ**（flat config は、同じ規則を後の区画で書くと置き換えるため、別の区画を足さない）: (1) 10 進の禁止（`CALC_SYNTAX_BANS`・`SQL_TEMPLATE`）を持つ既存の区画（u3〜u7 の `files` の配列）に `tools/**/*.ts`・`tests/u8/**/*.ts` を足す。(2) `no-restricted-imports` は、既存の `files: ['src/**/*.{ts,tsx}']` の区画の `patterns` と、`files: ['src/calc/**/*.ts']` の区画の `patterns` に、`{ group: ['**/tools', '**/tools/**'], message: … }` の項を足す（T15 の項は残す）。(3) 既存の node 用の `files` の配列に `tools/**/*.ts`・`tests/u8/**/*.ts` を足す。(4) `no-console` は全体で `error` のまま。`tools/common/output.ts` だけ、独立した区画で `off`。(5) `tools/**/*.ts` に `no-eval`・`no-new-func`・`no-implied-eval`。整数の引数を持たない設計なので、`Number` 禁止の例外は置かない。
- **`vitest.config.ts` の変更**: (1) `coverage.include` に `tools/**/*.ts` を足し、`coverage.exclude` に `tools/**/main.ts` を足す（入口は薄く保つ。約 10 行）。(2) `coverage.thresholds` に `'tools/**': { lines: 80 }`。(3) `server` の `include` に `tests/u8/{import,reconcile,guards}/**/*.test.ts`。(4) `TIMING_SENSITIVE` に `tests/u8/timing/**/*.test.ts`（`timing` の include は `TIMING_SENSITIVE` を使うので、別に足さない）。
- **既存テストへの影響は、ない見込み**（設計 §12）。`tools/` と `tests/u8/` は新規で、`src` は変えない。Step 1 で、`tests/` 全体を、`local-data`・`tools/`・`tsconfig`・`.gitignore`・`package.json`・`coverage`・`REDACT_PATHS`・`eslint` の設定を読むテスト（`lintRules`・`structure`・`bundleSize` など）で検索し、影響がないことを確かめて `code-summary.md` に書く。この計画を書くときの検索では、`tests/` に `local-data`・`tools/` を含むファイルはない。
- **値を出さない・実データを使わない**: コード・テスト・文書・コミットに、実在の取引先名・単価・車両の番号・配合の実績を書かない（project.md の Mandated）。テストの値は、架空のもの（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` の車番、手で決めた数）だけ。**`legacy-shukka` のサンプルのデータ（`DbInitSample` など）は、読み取りのみで、テストにも文書にも写さない**。旧 DB の見本は、テストが、旧システムの表の構造（`DbInit.cs` の表名・列名・型。名前だけ）で、架空の値から**作る**（`support/legacyDb.ts`）。旧システムのファイルは、構造の確認以外では開かない。**この計画を書くとき、`legacy-shukka` 側の値は見ていない。**
- 設計のレビューで出た、次の決定を、実装に反映する（`security-design.md` に書いた）: ESLint の置き換え対策（N1）、分岐 A で見かけ上の合格を防ぐ（N2: 比べた範囲が全体でないときは終了コード 0 にしない。`--allow-partial` は 5。要約の先頭に「FR9.3 は未達。比べた N / M」。`truthCheck.ts` の検算。`notation.ts` は `truthLoad.ts` が呼ぶ）、NOCASE の畳みは ASCII だけ（N3）、`git` が使えないとき根の中は拒否・根の外は別の作業ツリーなら確認（N4）、出荷日と出荷Noの 2 段の分割と `warnings` の扱い（N5）、整数の引数を持たない（N6）、`tools/**/main.ts` はカバレッジの除外で薄く保つ・`webRoot` は空の一時のフォルダ（N7）。
- **u6・u7 のコード生成で見つかった反省の反映**:
  - **状態・終了コードは、設計の表のとおりに実装する**。終了コード 0〜5 の意味・取り込みの 11 の流れ・突き合わせの 8 の流れを、`security-design.md` の表の文のとおりに作り、テストで、コードごとに 1 件以上確かめる。表にない終了コード・状態を足さない。
  - **起動・入口のテストは、題と中身を一致させる**（Step 13）: 「引数なしで終了コード 2 になる」と題するテストは、入口を子プロセスで動かして終了コードを調べる。「`PORT` に空きポートを探して起動する」と題するテストは、起動した `RunningServer` の `config` を調べる。確かめていないことを題に入れない。
  - **失敗を隠さない**: 旧 DB の読み出し・書き込み・後始末・新システムの GET の失敗を、空の値・成功の既定値に置き換えない（`?? []` などで隠さない）。口が失敗の `Result` を返したら、`ToolError`（固定の文・`cause` なし）にして、終了コードに変える。`finally` の後始末の失敗は、元の失敗を隠さず、追加の問題として要約に数える。失敗の応答を成功に変えるコードがないことを、突き合わせのテストで確かめる。
  - **確認・案内・誤りの文は、設計の文に合わせる**: `--confirmed-fictional` がないときの文・「FR9.3 は未達。比べた N / M」・「この出力には、実在のデータが含まれうる。コミットしない」・「無視の確認はしていない」は、`security-design.md` の文を貼って使い、言い換えない（日本語。値を含めない）。
- 追加のライブラリは入れない（PDF・CLI の部品・ログの部品を使わない）。`node:util` の `parseArgs`・`node:fs`・`node:child_process`（`git check-ignore` だけ。引数は固定の配列・シェルを通さない）・`node:crypto`（乱数のパスワード）・`node:net`（空きポート）・`fetch`・`zod`・`better-sqlite3`・`decimal.js`（既存）を使う。
- 1 つのファイルは 800 行以内、1 つの関数は 50 行以内、入れ子は 4 段以内（チームの決まり）。`security-design.md` §2 の約 30 ファイルは、1 ファイル 200〜400 行の目安。小さすぎるファイルは統合してよい。

## 実装の手順

### A. 準備（構成の骨組みとテストの実行環境）

- [x] **Step 1: 構成の骨組みと既存の確認**。`tools/{common,import-legacy,reconcile}/`・`tests/u8/{import,reconcile,guards,timing,support}/` を作る。次を読んで確かめ、`code-summary.md` に書く: `src/server/main.ts` の `startServer`・`StartOptions`・`RunningServer`、`config.ts` の `loadConfig`（`PORT`・`HOST`・`LOG_LEVEL`・`DB_PATH`・`ADMIN_PASSWORD`・`USER_PASSWORD`）、`db/database.ts` の `openDatabase`・`runWriteTransaction`、`db/schema.ts` の `ensureSchema` と 11 の表の `PRIMARY KEY`・`UNIQUE`・外部キー・`CHECK`、`db/decimalCodec.ts` の公開、`identity/routes.ts` のログイン、`report/layout.ts` の `PageLayout`・`DEFAULT_LAYOUT`（直接 import で足りること）、`report/index.ts` の `createReportModule`・`ReportReaders`・`ReportHooks`、既存の `src` の import の書き方（`.ts` 付きか）、`src/shared/report.ts` の `UnitWeighingReport`・`DeliveryNote`・`warnings`・`shipNoFrom`・`shipNoTo`。Node の版と、型の除去（`node tools/...ts`）が動くことを確かめる。**既存テストへの影響の事前の確認**（前提）: `tests/` 全体の検索と、設定を読む既存のテストの確認の結果を書く。
- [x] **Step 2: 設定とテストの実行環境**。前提の `.gitignore`・`.prettierignore`・`package.json` の scripts・`eslint.config.js` の 5 種類・`tsconfig.server.json`・`vitest.config.ts` の 4 か所を入れる（`README.md` は Step 13）。`npx vitest run tests/u8` が実行できることを確かめる（最初のテストの前に）。`git check-ignore -q local-data/x` が 0 になること、`npm run lint` で既存の `src/**` の結果が変わらないことを確かめる。テストの共通の部品（`tests/u8/support/`）の骨組み: `legacyDb.ts`（架空の旧 DB を作る。次の Step 6 で中身）、`handTruth.ts`・`tmpRepo.ts`（一時の Git リポジトリ）・`runTool.ts`（`run` を呼んで標準出力・標準エラー・終了コードを集める）の枠だけを置く。

### B. 共通の部品（実装 → そのテスト）

- [x] **Step 3: 共通の部品を実装**。`tools/common/`: `exitCodes.ts`（`EXIT`: 0〜5）、`errors.ts`（`ReasonKind`・`Problem`・`ToolError`。値・`cause` を持たない。`code` だけを見る変換）、`output.ts`（`Problem`・`ImportSummary`・`ReconcileSummary` だけを受ける。自由な文字の引数を受けない。差の一覧だけ別の関数。`console` を使うのはこのファイルだけ）、`args.ts`（`parseArgs` + Zod。未知の引数は誤り。既定のパスを持たない。環境変数は引数より弱い。`--help`。整数の引数を持たない）、`paths.ts`（実体のパス・許可する場所・同一パス・親を `realpath` してからファイル名を足す・根の外の別の作業ツリーの確認）、`gitIgnore.ts`（`git check-ignore -q`。`execFileSync`・固定の配列・シェルを通さない。`git` が使えない根の中は拒否）、`workspace.ts`（`local-data/` の下の一時のフォルダ `.u8-tmp-` の作成・`try/finally` の後始末・シグナルでも消す・残りの一時のフォルダを知らせる〔自動では消さない〕）、`freePort.ts`（空きポート。0 は新システムの `PORT` で使えないので、`node:net` で探して閉じ、その番号を渡す）。（NFR8.67・NFR8.70〜NFR8.72・NFR8.74・NFR7.50・NFR8.77）
- [x] **Step 4: 共通の部品のテスト**（実装のあとに実行）。`tests/u8/guards/`: `args.test.ts`（引数なし・環境変数なしで終了コード 2・何も開かない・未知の引数・`--help`・引数が環境変数に勝つ）、`paths.test.ts`（禁止の場所〔`src`・`tests`・`tools`・`aidlc`・根の直下〕・`..`・シンボリックリンク〔作れない環境では飛ばし、飛ばしたことを記録〕・同一パス・根の外・`local-data/`・`data/` の下・`git check-ignore` が 0 でない場所〔`tmpRepo.ts`〕・`git` が使えない状態〔`PATH` を空にした子プロセス〕で根の中が拒否・根の外の別の作業ツリーで無視されていないと拒否・どの作業ツリーにも入らない場所は通って「無視の確認はしていない」の 1 行）、`output.test.ts`（値を受ける引数がない〔型のテスト〕・要約の項目が固定・目印の文字列が出ない）、`errors.test.ts`（`ToolError` が値・`cause` を持たない・終了コードの対応）、`workspace.test.ts`（後始末・失敗でも消える・残りの一時のフォルダを知らせる・自動では消さない）、`freePort.test.ts`。

### C. 取り込み（純粋な部品 → 流れ）

- [x] **Step 5: 取り込みの純粋な部品を実装**。`tools/import-legacy/`: `legacySchema.ts`（旧の 9 の表・列の名前の定数。構造だけ）、`mapping.ts`（§5.4 の列の対応・比率 0 → `NULL`〔`decimalEquals`〕・桁の補正〔`toFixedDecimalText`。補正の個数を列の名前ごとに数える〕・`NULL` → 空文字・設定の 9 のキー。`decimalCodec.ts` を使い、複製しない。`Number` なし）、`constraints.ts`（取り込み先の実際の表から、`pragma index_list`・`index_info`・`foreign_key_list` で、主キー・`UNIQUE`・外部キーの一覧を作る）、`validate.ts`（1 回目の読みの検査: 形・範囲〔`schema.ts` の `CHECK` と同じ条件の一覧〕・必須・型・主キーと `UNIQUE` の重複〔NOCASE は ASCII の A〜Z だけを畳む〕・孤児・バッチ単位の 3 つの値のずれ。問題は先頭 50 件と残りの件数。メモリはキーとバッチ単位の値だけ）、`counts.ts`（旧と新の件数の対応）、`sqliteError.ts`（`code` だけを見て理由とキーに変える。`message` を捨てる）。（NFR1.14〜NFR1.16・NFR2.17・NFR2.18・NFR2.21・NFR8.72）
- [x] **Step 6: 取り込みの純粋な部品のテスト**。`tests/u8/support/legacyDb.ts`（旧 DB の見本を作る。**旧システムの表の構造〔名前・型〕で、架空の値を入れる**。小さい例〔1 予定・1 伝票・2 バッチ。ビン 4〜5 本。小数桁を混ぜる〕・サンプルと同じ件数の形〔9・13・6・5・39・15・2・36・536。値は作った架空のもの〕・壊れた見本〔ケースごとの 1 つの欠陥〕を作れる）を置き、`tests/u8/import/`: `mapping.test.ts`（比率 `0`・`0.0`・`0.00`・空・`NULL` → `NULL`、`0.5`・`3.30` は文字のまま、`12.5` → `12.50` の補正と個数、桁が足りないだけが補正で丸めは失敗、`NULL` → 空文字、数として返った 10 進は `type`）、`validate.test.ts`（理由の種類ごと: `shape`・`range`・`null`・`type`・`duplicate`・`unique`・`orphan`・`mismatch`。孤児は外部キーごと。`plans (出荷日, 契約, 配合)` と `bins.bin_symbol` の大文字小文字違い・`C0001` と `c0001` は重複で全角の `Ｃ0001` と `ｃ0001` は重複でない・バッチ単位のずれ・50 件で打ち切りと残りの件数・値が問題に含まれない）、`constraints.test.ts`（一覧が `schema.ts` の現在の主キー 11・`UNIQUE` 4・外部キーと一致する。網羅の見張り）、`counts.test.ts`、`sqliteError.test.ts`（`SQLITE_CONSTRAINT_*` の各 `code` が理由に変わる・`message` が出ない・その他は想定外）。手で計算した小さい例の期待は、テストに直接書く（コードで求めた値を正解にしない）。

- [x] **Step 7: 取り込みの流れを実装**。`legacyCopy.ts`（横の `-wal`・`-journal` の確認 → 本体をバイト列でコピー。旧 DB を SQLite で開かない）、`legacyReader.ts`（コピーを `readonly`・`fileMustExist` で開き、`pragma_table_info` で表と列を確かめ、9 の表を固定の `SELECT` で 1 回ずつ `.iterate()`）、`writer.ts`（準備した `INSERT`。C9 の順: `bins`→`contracts`→`mixes`→`mix_bin_lines`→`company_settings`・`report_criteria`→`plans`→`instruction_values`→`slips`→`batches`→`batch_lines`。`users` は入れない）、`postCheck.ts`（コミットの前に `foreign_key_check`・件数・一意。`--expect-sample-counts` の件数）、`run.ts`（`importLegacy`: §5.1 の 11 の流れ。`--confirmed-fictional` がなければ何も読まない。取り込み先の空の確認のあとで `ensureSchema`。2 回の読み。`runWriteTransaction` の 1 取引。失敗時は道具が作った取り込み先のファイルと一時のコピーを消す〔もとからあった空のファイルは消さない〕）。`HANTEI_KIJUN_1〜6` と `report_criteria` の 6 つの列の対応は、u3 の区分の定義のコードを読んで確かめて決める（Assumptions）。`PRAGMA foreign_keys = OFF` を使わない。（NFR2.17〜NFR2.21・NFR8.69・NFR8.70・NFR8.75・NFR9.27）
- [x] **Step 8: 取り込みのテスト**。`tests/u8/import/`: `importFlow.test.ts`（小さい例で、11 の表の内容が手で決めた期待どおり・サンプルの形で件数一致と `--expect-sample-counts` が通る・`users` が増えない・補正の個数の要約）、`importFailure.test.ts`（各ケースで、何も書かれず・終了コード 3・理由とキーが出て・値が出ない: 孤児・主キーの重複・UNIQUE・バッチ単位のずれ・必須の欠け・不正な小数・数として保存された 10 進・表や列が足りない・件数の不一致。目印の文字列を各ケースの値に入れて、全出力に出ない）、`importAtomic.test.ts`（最後の表の途中で失敗させて、全表が空・道具が作ったファイルが残らない。事前の検査を外した状態で書き込み中の制約違反が終了コード 3・`duplicate`・想定外の失敗〔書き込みの失敗〕が 4）、`importRerun.test.ts`（失敗後に旧 DB を直して成功・成功後の 2 回目は終了コード 2・行数が変わらない・別々の 2 つの取り込み先が行の集合として同じ）、`importGuards.test.ts`（`--confirmed-fictional` なしで終了コード 2・何も読まない・旧 DB の横の `-wal`・`-journal` で終了コード 2・コピーなし・取り込みの前後で旧 DB のハッシュ・大きさ・変更時刻が同じ・読み取り専用の属性でも成功・終了後に一時のフォルダが残らない〔失敗・取消でも〕）。

### D. 正解データ（分岐 A）

- [x] **Step 9: 正解データの読み込みを実装**。`tools/reconcile/`: `truthSchema.ts`（Zod: `version`・`source`〔`legacy-pdf`・`legacy-screen`・`legacy-manual` だけ〕・伝票のキー・帳票の種類・行と項目・値は文字・宣言した件数・ページ情報〔任意〕）、`notation.ts`（旧アプリの表記と固定桁の文字の対応表。値を変えない正規化だけ〔全角→半角・桁区切りの除去など、表にあるものだけ〕。冪等）、`truthCheck.ts`（検算: 宣言した件数と実際・固定桁の書式・`decimal.js` での合計と控えた合計の行・`--truth-recheck` の 2 つの控えの文字の一致・6 伝票以上と小数桁 0〜4 の網羅の表示）、`truthLoad.ts`（64 MB まで・Zod・`source` の検査・自己一致の拒否〔`source` が許す 3 つでない・ない〕→ `notation.ts` → `truthCheck.ts`。不一致は終了コード 3）。取り出し部品（`pdfExtract.ts`）は作らない（分岐 B）。（NFR7.56〜NFR7.58・NFR8.74）
- [x] **Step 10: 正解データのテスト**。`tests/u8/support/handTruth.ts`（**手で計算した**正解データ。Step 6 の小さい例の期待の文字を、テストに直接書く。新システムの出力から作らない）、`tests/u8/reconcile/`: `truthLoad.test.ts`（正常・`source` がない・`new-system`・形が違う・64 MB 超・値が文字でない）、`truthCheck.test.ts`（件数の不一致・書式違反・合計の不一致・2 つの控えの不一致・6 伝票未満・網羅の表示・DB の伝票が 6 に満たないときは全件）、`notation.test.ts`（表にある揺れが正規化されて一致・表にない違いは直らず差になる・冪等・値を変えない）。

### E. 突き合わせ（部品 → 経路 → テスト）

- [x] **Step 11: 突き合わせの部品と経路を実装**。`compare.ts`（前後の空白を除いた文字の完全一致。数に直さない。`mismatch`・`missing-in-truth`・`missing-in-new`。比べた値の数）、`pages.ts`（ページ数・ページごとの先頭の行・最後の行・計算式の有無の整数の完全一致。2 方式を比べる）、`ranges.ts`（出荷日の範囲を半分に分け、1 日でも超えるときは `shipNoFrom`・`shipNoTo` で半分に分ける。出荷No 1 つでも超えたら終了コード 3）、`diffReport.ts`（差の一覧。画面 200 件・`--report` に全件・先頭に「この出力には、実在のデータが含まれうる。コミットしない」・上書きしない）、`httpRoute.ts`（取り込み先を閉じた状態で、`-wal`・`-shm` も含めて一時のコピーを作り、11 の表の件数を確かめる → `freePort.ts` → `startServer`〔`HOST=127.0.0.1`・`LOG_LEVEL=silent`・`DB_PATH`・`PORT`・乱数のパスワード・空の一時の `webRoot`〕→ `POST /api/auth/login`〔`admin`〕→ 2 つの GET〔`printCriteria=true`〕→ `stop()`。`warnings` が空でない伝票の数を `warningSlips`、帳票が作れない伝票を `notCompared` に）、`inProcess.ts`（正解に `pages` があるときだけ。同じコピーを `openDatabase` で開き、`createMasterModule`・`createDeletionGuardPort`・`createPlanModule`・`createSlipModule`・`createBatchModule` を `main.ts` と同じ順に組み立て、`createReportModule(db, readers, { layout: { ...DEFAULT_LAYOUT, fit } })` を `fit` の 2 つで作る。`exact-integer` が既定の経路と同じ `pages` を返さなければ組み立ての誤りとして終了コード 4）、`run.ts`（`reconcile`: §6.1 の 8 の流れ。終了コードは §6.4: 差なし・全件で 0、差・欠落・比べた値 0 件で 1、一部だけ比べた〔`--allow-partial`〕で 5。要約の先頭に固定の 1 行。`finally` で後始末）。（NFR7.50〜NFR7.55・NFR8.68・NFR8.76・NFR9.29）
- [x] **Step 12: 突き合わせのテスト**。`tests/u8/reconcile/`: `compare.test.ts`（一致・1 桁違い・桁数だけ違う〔`3.3` と `3.30`〕・符号違い・欠落〔両方向〕・項目の欠落・比べた値が 0 件）、`ranges.test.ts`（501 伝票の見本で日付で分かれて全件・1 日が 500 伝票を超える見本で出荷Noで分かれる・出荷No 1 つでも超える見本は終了コード 3）、`diffReport.test.ts`（200 件を超える差で画面 200 件・要約に総数・報告のファイルに全件・置き場所の検査・上書きしない・注意の行）、`reconcileFlow.test.ts`（**取り込み → 手で計算した正解データ → 差 0 で終了コード 0**。続けて、正解データの 1 つの値を 1 桁だけ変えて**差を検出**〔終了コード 1・伝票・項目・期待値・実測値・差の種類〕）、`partial.test.ts`（N < M は `--allow-partial` なしで 1、あれば 5 で 0 にならない・要約の先頭の固定の 1 行・全件で 0・正解が全伝票に及ぶときだけ `fullCoverage`）、`pagesRoute.test.ts`（ページ情報つきの正解で、合う方式が要約に出る・どちらも合わない見本で 1・ページ情報なしは飛ばした旨・補助の経路の `exact-integer` が既定の経路と同じ `pages`）、`reconcileSafety.test.ts`（取り込み先のハッシュが前後で同じ・終了後に一時のフォルダが残らない〔差があった場合・失敗でも〕・`-wal` が残ったコピーでも 11 の表の件数が同じ・目印の文字列が差の一覧以外に出ない・失敗を成功に変えない）。

### F. 入口・README

- [x] **Step 13: 入口と README**。`tools/import-legacy/main.ts`・`tools/reconcile/main.ts`（約 10 行: 引数の受け取り・`run` の呼び出し・`ToolError` を終了コードに変える・`process.exitCode`）。`README.md` に、使い方の節（引数・環境変数・終了コード 0〜5・置き場所の決まり〔`local-data/`・根の外〕・実行の順序・実データを使わない注意・根の外では利用者が置き場所を管理すること）を足す。テスト `tests/u8/guards/entry.test.ts`（入口を子プロセスで 1 つずつ動かして、終了コードと出力を確かめる。引数なしで 2・`--help`・`--confirmed-fictional` なしで 2・成功で 0）。題と中身を一致させる。（NFR4.8・NFR7.50）

### G. 規則の機械的な守り・時間

- [x] **Step 14: 構造・ESLint・時間のテスト**。`tests/u8/guards/lintRules.test.ts`（ESLint の Node API でメモリ上の文字列を検査: `tools/**` で `Number(...)`・`parseFloat`・単項 `+`・`.toNumber()`・`eval`・`new Function` が失敗、`output.ts` 以外の `console.log` が失敗。`src/**` から `tools/**` の import が失敗し、同時に T15 の違反〔`src/calc/*` の直接の import〕も失敗する〔置き換えで T15 が消えていないこと〕。`src/calc/**` から `tools/**` の import も失敗）、`structure.test.ts`（`tools/` に、ドライブ文字つきのパス・`shukka.db` の語・`eval`・`new Function`・`import(`・`DELETE`・`DROP`・`TRUNCATE`・`PRAGMA foreign_keys = OFF`・旧 DB のパスを `new Database(` に渡す箇所・`truth` を書き出す処理がない。`src/**` に `tools/` の import がない。`package.json` の依存が増えていない〔`dependencies`・`devDependencies` を取得時の一覧と比べる〕。`git ls-files` に `*.db`・`*.sqlite` がない。取り込み先へ書くのは `writer.ts` だけ）。時間のテスト（`tests/u8/timing/performance.test.ts`。直列・カバレッジなし）: **NFR9.27** サンプルの規模（36 伝票・536 明細）の取り込みが 5 秒以内（20 回の最大）で、読み出しの回数が行数によらず 18 回、**NFR9.29** 36 伝票の突き合わせが 60 秒以内（起動・ログイン・取得・比べを含む）、**NFR9.28** 100,000 行の見本の取り込みの時間とメモリを記録だけする（目安。失敗にしない）。

### H. 確認

- [ ] **Step 15: 確認を通す**。`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。u1〜u7 のテストが変わらず通ること（既存テストの数が変わらない）。`tools/**` に行 80%、全体に行 80%（下限は下げない）。`npm audit` で高い重大度の指摘がないこと（接続できなければ、飛ばしたことを記録）。時間のテストを `npx vitest run --project timing tests/u8/timing` でも確かめる（目標を下げない。実測が見込みを超えるときは、足りない点を報告する）。**実データの確認**（project.md の Mandated）を、`unit-test-instructions.md` の手順で行う。（NFR6.9・NFR6.10）

### I. 文書と追跡

- [ ] **Step 16: 文書と追跡**。`code-summary.md`（作ったもの・テストの数・規則とテストの対応表〔NFR → テスト〕・既存ファイルへの変更の一覧・既存テストへの影響〔ない〕・設計からの変更・実行していないもの〔実サンプルの取り込みと全伝票の突き合わせ〔利用者の作業〕・分岐 B〕・実データの確認の結果）、`traceability.json`（AC・FR・NFR との対応。**対応先は、実在する単一のファイル 1 つだけを書く**。設定・文書は対応先にしない。自動のテストで確かめられない項目〔取り込み前の目視の確認・実サンプルでの突き合わせなど〕は `N/A` に理由を書く。**他のユニットの BR 番号・NFR 番号を書かない**〔u7 の NFR の語が文中にあるだけの行は N/A に理由〕）、`source-manifest.json`（`tools/`・`tests/u8/` と、変更した設定・文書のファイル。`src/` は変えないので入らない）。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC8.1.1（サンプルの件数が一致） | Step 5・6・7・8・14・15 |
| AC8.1.2（比率 0 は空欄） | Step 5・6・8 |
| AC8.1.3（文字の小数が桁を保つ） | Step 5・6・8 |
| AC8.1.4（架空のデータだけ・記録の前の確認） | Step 2・4・8・14・15（実データの確認） |
| AC8.2.1（正解データができる） | Step 9・10（分岐 A の読み込みと検算。控える作業は利用者） |
| AC8.2.2（全件を比べる・許容差 0） | Step 11・12（分岐 A は控えた範囲。全件は依頼者の判断） |
| AC8.2.3（差の一覧） | Step 11・12 |

正確な対応は、Step 16 の `traceability.json` で、`nfr-design/traceability.json` と同じ表にする。対応先は、単一のファイル 1 つだけを書く（複数のファイルを並べない）。

## 品質の目標（要件の値。下げない）

プロジェクト全体で行 80% 以上（`npm run check`）。u8 のコード（`tools/**`）にも行 80% 以上。時間: サンプル規模の取り込みが 5 秒以内（NFR9.27）、36 伝票の突き合わせが 60 秒以内（NFR9.29）。取り込みは、不正な入力で何も書かず（NFR2.17・NFR2.19）、値を出力に出さず（NFR8.72）、旧 DB を変えない（NFR8.69）。突き合わせは、文字の完全一致で、一部だけ比べた結果を成功にしない（NFR7.51）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `nfr-requirements/security-requirements.md`・`tech-stack-decisions.md`・`traceability.json`、`nfr-design/security-design.md`・`traceability.json`（このユニット。確定版）、`inception/contract-design/contract-summary.md`（C2・C3・C8・C9）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`（FR9.1〜FR9.3）、`inception/user-stories/stories.md`（US8.1・US8.2）。`functional-spec`・`rules`・`entities`・`performance-design`・`infrastructure-specification` は、u8 には機能設計・インフラ設計の段がなく、存在しない（機能の細部は `security-design.md` の §5・§6、性能の設計は同 §9 に置いた）。
- u7・u6 の `code-generation/code-generation-plan.md`・`unit-test-instructions.md`・`code-summary.md`（手本）。u7 の実装（`src/server/report/{index,module,reportService,sources,layout}.ts`・`tests/u7/**`）。
- 既存の実際のファイル: `src/server/main.ts`・`config.ts`・`db/{database,schema,decimalCodec}.ts`・`identity/routes.ts`・`src/shared/report.ts`・`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`package.json`・`.gitignore`・`.prettierignore`。旧システム（読み取りだけ。構造の確認のみ）: `DbInit.cs`・`Settei.cs`。値・サンプルデータは見ていない。
- `team.md`（develop ブランチ、test-after、80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- ファイルの分け方・名前は目安で、実装のときに、依存の向き（`security-design.md` §2）と行数（800 行以内）を保つ範囲で調整してよい。`console` を使うのは `output.ts`、取り込み先へ書くのは `writer.ts`、`git` を呼ぶのは `gitIgnore.ts` だけ、という「唯一の入口」は崩さない。
- **分岐 A（手の控え）だけを実装するので、FR9.3（全 36 伝票の全件の一致）は、控えた伝票が全伝票に及ぶまで満たされない。** 道具は、一部だけ比べた結果を成功にしない（終了コード 0 にならず、`--allow-partial` は 5。要約の先頭に「FR9.3 は未達。比べた N / M」）。全件にするには、全伝票を手で控えるか、分岐 B（PDF を読む開発用の依存。依頼者の確認が先）を別の作業として行う。**依頼者が、どちらで FR9.3 を満たすか、満たさないなら未達を了解するかを確認する点**。[assumption]
- `PageLayout`・`DEFAULT_LAYOUT` は、`index.ts` へ `export` を足さず、`layout.ts` の直接 import で使う（上の前提 3）。u7 の公開の入口を広げる方が望ましいと判断したときは、依頼者に相談する（u7 の承認済みの範囲の変更になるため）。[assumption]
- `M_SETTEI` の `HANTEI_KIJUN_1〜6` と `report_criteria` の 6 つの列の対応は、u3 の区分の定義のコードを読んで確かめて決める（Step 7）。確かめられなければ、取り込みで `mismatch` として止め、依頼者に相談する。[assumption]
- 旧システムの日付・時刻の文字の形は、値を見ていないので、確かめていない。想定と違えば `shape` で止まる（安全側）。止まったときは、依頼者と補正の範囲を決める。[assumption]
- `schema.ts` の `CHECK` の条件を `validate.ts` に写す。写しと表のずれはテスト（正常な値は両方を通り、各範囲外の値は両方で落ちる）で見張るが、`schema.ts` が変わるたびに写しの見直しが要る。[assumption]
- 一時のフォルダは、強制終了で残りうる。次回の実行で知らせるだけで、自動では消さない（実データのコピーを確認なしに消さないため）。[assumption]
- 実サンプル（旧アプリの 9/13/6/5/39/15/2/36/536）の取り込みと全伝票の突き合わせは、利用者が、手元の旧データで行う Build and Test の作業で、自動のテストの範囲ではない。件数と一致・不一致の数だけを `code-summary.md` に書き、値・名前を書かない。[assumption]
- 依存の追加がない前提で、`node tools/...ts` の型の除去が、既存の Node の版で動くこと、`.ts` 付きの import が `tools/` で使えることは、Step 1 で確かめる。動かなければ、実行の仕方（`--experimental-strip-types` など）を、設計の変更として依頼者に相談する。[assumption]

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "team",
  "ordering": "各テスト対象の層を先に実装し、そのあとで、その層のテストを書いて実行する。",
  "scope": "mvp",
  "test_strategy": "standard",
  "project_type": "greenfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: test-after\n- **Ordering**: 各テスト対象の層を先に実装し、そのあとで、その層のテストを書いて実行する。\n- **Methodology evidence**: 本人がインタビューで「先に実装し、あとからテストを書く」を選んだ（Q3）。\n- 旧アプリのサンプルとの突き合わせ（同じ入力から同じ数値が出ること）が最も重要な確認である。これは方法論を変えるものではなく、test-after のままとする。\n- 行カバレッジの下限は 80% を守る。\n- テストは手元で実行する。自動の実行（CI）は使わない。"
    }
  ],
  "obligations": {
    "strategy": "standard",
    "strategy_volume": [
      "Five to eight tests per component.",
      "Unit tests plus integration tests for key boundaries.",
      "Add E2E, performance, or security tests when requirements demand them."
    ],
    "scope_floor": [
      "Meet an 80% line-coverage floor.",
      "Run the selected tests in CI before merge."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:b72b6353ce6502591628f87e108b82451ac865230f78553a1d551b5419e82995",
  "contract_sha256": "sha256:ff0972cba4e3b81ed29a5b95dfcf995d5563ba7061e59385fc90dea1c5b90c3a"
}
```

u8 は、データの層（表・索引）と画面を持たない（該当なし）。手順は、契約の層の順に、共通の部品（Step 3・4）→ 読み出しと書き込み・業務の規則〔取り込み: Step 5〜8、正解データ: Step 9・10、突き合わせ: Step 11・12〕→ コマンドの入口〔API／エンドポイントの層に当たる。Step 13〕と並べ、実装とテストを交互に置いた。純粋な部品（変換・検査・検算・比べ方）は、流れより先に、小さな SQLite か、データベースなしで作って確かめる（Step 5・6・9・10）。設定は Step 1・2・14・15、文書は Step 16。
