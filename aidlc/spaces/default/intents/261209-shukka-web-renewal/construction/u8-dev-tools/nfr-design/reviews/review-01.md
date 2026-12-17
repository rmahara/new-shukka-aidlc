## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings
なし

### New findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| N1 | Major | security-design.md §11 `eslint.config.js` の変更 (2)（`src/**` から `tools/**` を禁止する「別の区画」） | 実在の `eslint.config.js` には、`files: ['src/**/*.{ts,tsx}']`（`src/calc/**` を除く）の区画に、`no-restricted-imports` の `patterns`（T15: `**/calc/*` を禁じ index だけ許す）がすでにある。flat config では、同じ規則を後の区画で書くと設定が置き換わる（足し合わされない）。設計どおり別区画を足すと、後ろに置いた場合は T15 の規則が消え、前に置いた場合は `tools` の禁止が効かない。「衝突しないよう別の区画にする」は成り立たない。 | 別区画にせず、既存の `src/**` 区画の `patterns` に `**/tools/**` の項を足す（`src/calc/**` の区画の `patterns` にも足す）。guards/ の ESLint 規則のテストで、T15 の違反と `tools` の違反の両方が失敗することを確かめる、と書き直す。 |
| N2 | Major | security-design.md §6.3 分岐 A（既定）・§6.4 完全性・§14 NFR7.57／NFR7.58 の行 | 要件（NFR7.57）は「機械的に取り出す」を主、手の控えを「取り出せないときの縮退」としている。設計は分岐 A（手の控え）を既定にし、さらに「既定の運用は `--allow-partial`」とした。この組み合わせだと、36 伝票中 6 伝票しか比べなくても終了コード 0 になる。要約に「比べた N / 全 M」は出るが、終了コードと標準出力の判定は「成功」と区別がつかず、FR9.3（全件の一致）が見かけ上合格する。また NFR7.57(3) の検算（件数・書式・旧 DB の入力との照合・二重の控え）を担う部品が分岐 A にはなく（§2 の構成にも無い）、`notation.ts` は A では呼び手がない（§14 は NFR7.58 を `notation.ts` に対応させているのに、§6.3 は取り出し部品を作らないとしている）。 | (a) `--allow-partial` で比べた伝票が全体に満たない場合は、終了コード 0 でなく別の扱い（例: 0 以外の専用コード、または標準出力の先頭に「一部のみ比較（N/M）。FR9.3 は未達」と固定の 1 行）にする。(b) 分岐 A のとき、比べた伝票数の下限（NFR7.57(2) の 6 伝票と区分の網羅）を道具が検査するか、Build and Test の手の確認項目として明記する。(c) 分岐 A で `notation.ts` と NFR7.57(3) の検算をどこで行うか（利用者の手順か、小さな検査部品か）を決め、§14 を実態に合わせる。 |
| N3 | Minor | security-design.md §5.3 「NOCASE の列は、大文字小文字を畳んだ文字で比べる」 | SQLite の NOCASE は ASCII の A〜Z だけを畳む。JS の `toLowerCase()` は全角英字などまで畳むので、全角・半角混じりのコード（`Ｃ0001` と `ｃ0001`）で、表は別物として受け入れるのに、事前の検査が `duplicate` で誤って止める。 | 畳む処理を ASCII の A〜Z だけに限る、と明記し、全角の例をテストに入れる。 |
| N4 | Minor | security-design.md §5.2 無視の確認 | 「git が使えない・リポジトリの外のときは (a) として扱う」は、根の中の `local-data/` で git が無いときの扱いが不明（(a) は外だけ許すので拒否になるはずだが書かれていない）。根の外に置いた場合は、別の Git リポジトリの追跡下でも検査なしで通る。 | git が使えないときの根の中の扱い（拒否）を明記する。根の外でも、置き場所が別リポジトリの作業ツリー内なら `check-ignore` を試す、または README に注意を書く。 |
| N5 | Minor | security-design.md §6.1 4 項・`ranges.ts`・`httpRoute.ts` | (1) 範囲の分割は出荷日だけで、1 日でも 500 伝票を超えると終了コード 3 とあるが、u7 の GET には `shipNoFrom`/`shipNoTo` がある。(2) u7 の応答には `warnings`（帳票に出さなかったビンの警告）があるが、突き合わせでの扱い（「比べられなかった」に数えるか）が書かれていない。 | (1) 出荷 No でも分割する、または 1 日超過を想定外とする理由を書く。(2) `warnings` が空でない伝票を `notCompared` に数える、または要約に件数を出す、と決める。 |
| N6 | Minor | security-design.md §11 `eslint.config.js` (1)・§5.4 末尾（`Number`・単項 `+` の禁止） | `tools/**` に `CALC_SYNTAX_BANS` を掛けると、引数のポート・件数・経過時間・ページ数など、正当な整数の変換も `Number(...)` で書けない。u7 の区画は同じ禁止で成り立っているが、`tools/` では引数の検査（`args.ts`）が必ず当たる。 | 整数の取り出しは Zod（`z.coerce`・`z.string().regex(...).transform(...)` ではなく、既存 `config.ts` の `transform(Number)` 相当は禁止に当たる）か、`parseArgs` の型で行う方針を書く。または `args.ts` 限定の例外（理由つき）を設計に書く。 |
| N7 | Minor | security-design.md §11 `vitest.config.ts` (2)、§4 の `webRoot` の未確認の項 | (a) `tools/**` に行 80% の下限を掛けるが、`main.ts`（`import.meta.main` のあと `process.exit` を呼ぶ入口）は単体テストで通せず、下限を押し下げる。`src/web/main.tsx` と同様に除外するか、入口を数行に保つ方針が要る。(b) `webRoot` の「存在しないフォルダで起動できるか」は、`registerSpa`（`existsSync(webRoot)` で分岐）で、存在しなくても起動できることを今回確かめられた。未確認として残さなくてよい。 | (a) `coverage.exclude` に `tools/**/main.ts` を足すか、`main.ts` を薄く保つと書く。(b) 未確認の項を確認済みに直す（空の一時フォルダでも不要）。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| 実コードとの突き合わせ（`main.ts` `startServer`・`openDatabase`・`runWriteTransaction`・`ensureSchema`・`createReportModule`・`hooks.layout`・`PageLayout`・`DEFAULT_LAYOUT`） | 一致 | 関数名・引数・戻り値・`PORT`／`HOST`／`LOG_LEVEL`／`ADMIN_PASSWORD` の扱い・ログイン（`admin`・`POST /api/auth/login`）・GET の Origin 対象外はコードの通り。`PageLayout`・`DEFAULT_LAYOUT` は `index.ts` で未公開（設計も認識済み。`layout.ts` の直接 import でも可）。 |
| SQLite の挙動 | 成り立つ | `foreign_keys = ON` のまま 1 取引で書き、取引内で `foreign_key_check` を呼ぶのは可能。pragma を取引内で変える記述はない。`ensureSchema` が先に表を作るため、空の確認は「表があれば行数、なければ空」で足りる（`company_settings`・`report_criteria` は初期の行を入れない）。 |
| 旧 DB の表・列（`DbInit.cs`） | 一致 | 9 の表と列名・型（小数は TEXT）は設計の §5.4 と一致。値は見ていない。 |
| `tsconfig.server.json` / `vitest.config.ts` / `.gitignore` / `.prettierignore` / `package.json` | 現実的 | `tsconfig.server.json` の `include` に足せば `npm run typecheck` に入る。`vite build` は `src/web` だけなので `dist` に `tools` は入らない。`.gitignore` に `*.db` と `data/` はあるが `local-data/` は無く、設計の追加は必要。 |
| `eslint.config.js` | 設計に誤り（N1） | `no-console` は全体で `error`（`output.ts` だけ例外が要る）。`no-restricted-imports` の区画の足し方が、置き換わりを見落としている。 |

### Summary

実在の u1〜u7 の口・SQLite の挙動・取り込みの安全（空の確認・1 取引・取り消し・値を出さない型・実データの置き場所の検査）は、実コードと旧 DB の構造に照らして成り立つ。残るのは、ESLint の区画の足し方（N1）と、既定の分岐 A と `--allow-partial` の組み合わせで FR9.3 が見かけ上合格しうる点（N2）の 2 件の Major で、Blocking はなく、いずれも設計の記述の修正で直せる。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
