## Review

**Verdict:** READY
**Verdict Dictated:** no

**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 2

分類: Blocking は直さないと実装・確認ができないもの。Minor は直したほうがよいが、止めないもの。今回、Blocking は残っていない。パスは `aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-requirements/` からの相対。

### Prior findings

イテレーション 1 の 4 件の Blocking は、すべて解消した。Minor の多くも解消した。

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Blocking | tech-stack-decisions.md > T18、security-requirements.md > NFR6.3・NFR9.1 | 解消。T18 が `vitest.config.ts` の変更を明記した（server の include に `tests/u2/**/*.test.ts` を足し、時間のテストは timing の一覧へ足す）。現在の `vitest.config.ts` は include が `tests/u1/` だけで、TIMING_SENSITIVE が固定の一覧であることを確認した。変更の方針は実装できる形になっている | なし |
| Blocking | security-requirements.md > NFR1.3、tech-stack-decisions.md > T17 | 解消。出力は `toFixed()` で、指数表記にしない。丸めない値は末尾の 0 を足さず、丸める場所は BR27.1 の桁、−0 は `0`。書き方を `formatDecimal` に集めた。小さい値・大きい値のテストも NFR1.3 に入った | なし |
| Blocking | security-requirements.md > NFR8.21、tech-stack-decisions.md > T16・T17 | 解消。書式は `-?(0\|[1-9][0-9]*)(\.[0-9]+)?` だけを受け、指数・16 進・NaN・Infinity・空白・先頭の + は失敗。有効数字 28 桁を超える入力は失敗と決めた。上限の内側・外側のテストも書かれた | なし |
| Blocking | tech-stack-decisions.md > T19、security-requirements.md > NFR1.3 | 解消。SQL の `no-restricted-syntax` を src/calc ブロックに再掲する旨、`Number()`・`parseFloat`・`parseInt`・単項 +・`.toNumber()` の選択子、`Math` の禁止（`no-restricted-globals`）、`no-eval`・`no-new-func`、`process` と `node:*` の禁止が書かれた。`Number.isInteger` を許すことも明記された。`eslint.config.js` は SQL の規則を 1 つだけ持ち、`no-eval` がないことを確認した（記述と整合する）。「10 進の値に限る」という限定の不足は、テストとレビューで補うと正直に書かれている | なし |
| Minor | tech-stack-decisions.md > T16、NFR1.5 | 一部解消。入力を有効数字 28 桁以内に限り、28 桁に近い値どうしの掛け算・足し算を、別の方法の正解と比べるテストが入った。割り算の打ち切りと丸めの差は、u8 の突き合わせに回す扱いのまま（assumption に明記）。許容範囲 | なし |
| Minor | tech-stack-decisions.md > T20 | 解消。decimal.js が `package.json` の dependencies にないことを確かめ（現状どおり）、u2 のコード生成の最初に入れて版を固定すると、事実として書かれた | なし |
| Minor | security-requirements.md > NFR6.3 | 解消。`src/calc/**` に行 80% の下限を設定する（T18）と決まった | なし |
| Minor | security-requirements.md > NFR9.1 | 解消。36 伝票は合計 0.2 秒以内（10 秒の 2%）、1 伝票は平均 5 ミリ秒（36 × 5 = 180 ミリ秒 < 200 ミリ秒）で内部の矛盾はない。バッチ 200 件は対象外と明記された | なし |
| Minor | security-requirements.md > NFR8.21 の上限の根拠 | 未解消だが、assumption として明記されたまま（u3・u7 の設計で見直す）。止めない | なし |
| Minor | traceability.json | 解消。NFR2 は N/A になり、NFR1 の target に T16・T17 が入った。NFR8.22 には ESLint の自動の確認（T19）が入った | なし |
| Minor | tech-stack-decisions.md > T15 | 解消。`src/calc/` の外から `index.ts` 以外を読み込むことの禁止が T15 に入った | なし |

### New findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Minor | tech-stack-decisions.md > T15・T19 | T15 は `src/calc/**` に `no-restricted-imports`（外向きの禁止）を置き、T19 も同じ `src/calc/**` に `no-restricted-imports`（`node:*` の禁止）を置く。flat config では同じ規則名を後のブロックが置き換えるため、別ブロックに分けると片方が消える。T19 は `no-restricted-syntax` についてだけ、この置き換えの注意を書いている | T15 と T19 の `no-restricted-imports` を、同じブロックの 1 つの `patterns` / `paths` にまとめる、とコード生成の計画に書く。規則をわざと破るテスト（T19 の assumption）に、この 2 つの禁止を両方入れる |
| Minor | tech-stack-decisions.md > T19 | `Number.parseFloat(...)` と `Number.parseInt(...)` は、`parseFloat(...)` の選択子では捕まらない（呼び出し先がメンバー式）。前回の指摘で挙げた範囲が、一部抜けている | 選択子に、`CallExpression[callee.object.name='Number'][callee.property.name=/^(parseFloat\|parseInt)$/]` を足す（`Number.isInteger` は許す） |
| Minor | tech-stack-decisions.md > T15・T18 | 「`src/calc/` の外から `src/calc/index.ts` 以外を読み込まない」を、`tests/u2/**` にも当てると、内部の関数の白箱のテストが書けない。`tests/u2/` をこの禁止の対象にするかが書かれていない | `tests/u2/**` は、内部の読み込みを許す（または index だけで書く）と、どちらかに決めて書く |
| Minor | security-requirements.md > NFR8.21 | 書式が `0\|[1-9][0-9]*` なので、先頭に 0 が付く文字（例: `007`、`0.50` は可）のうち `007` は失敗になる。u1 の T14 の往復や、u7 が保存した値を渡すとき、先頭の 0 を含みうる文字が来ないか確認されていない | 呼ぶ側（u3・u7）の契約（C2）に、先頭の 0 のない書式で渡すことを書く。または、書式の決めが意図であることを、テストの 1 件で確かめる |

### 確認した事実

- `eslint.config.js`: 全体の `no-restricted-syntax` は SQL の 1 規則。`src/calc` の設定はまだない（コード生成で足す計画）。`no-eval` なし。
- `vitest.config.ts`: include は `tests/u1/` だけ。coverage の thresholds は全体の `lines: 80` のみ。T18 の変更でどちらも足せる。
- `package.json`: decimal.js は dependencies にない（T20 の記述と整合）。
- 検証ツールはこの段階（要件の文書）では定義されていないため、実行していない。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
