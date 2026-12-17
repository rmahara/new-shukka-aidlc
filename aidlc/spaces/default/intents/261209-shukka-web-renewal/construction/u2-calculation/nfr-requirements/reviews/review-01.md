## Review

**Verdict:** NOT-READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1
**Review class:** adversarial
**Verdict Dictated:** no

### Prior findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| None | - | - | - |

### New findings

分類: Blocking は直さないと実装・確認ができない、または数値が変わりうるもの。Minor は直したほうがよいが、止めないもの。パスは `aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-requirements/` からの相対。

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Blocking | tech-stack-decisions.md > T18、security-requirements.md > NFR6.3・NFR9.1 | `vitest.config.ts` の 3 つの project（server・timing・web）の include は `tests/u1/...` だけ。`tests/u2/` はどの project にも入らないため、`npx vitest run tests/u2` は 0 件になり、NFR6.3 の u2 のテストも NFR9.1 の時間のテストも走らない。T18 の「u1 の timing の実行に入れる」は、設定の変更が必要なことを書いていない。timing の include は 3 つのファイル名の固定リスト（TIMING_SENSITIVE）でもある | T18 に、`vitest.config.ts` の変更を明記する。server の include に `tests/u2/**/*.test.ts` を足し、時間のテストのファイル（例: `tests/u2/performance.test.ts`）を TIMING_SENSITIVE に足して server からは除外する。`npx vitest run tests/u2` で、通常のテストと時間のテストの両方が走る形にする。u1 のテスト構成を変えない（追加だけ）ことも書く |
| Blocking | security-requirements.md > NFR1.3、tech-stack-decisions.md > T17 | 結果の文字列の書き方が決まっていない。decimal.js の `toString()` は、小さい値・大きい値で指数表記（`1e-7` など）になる。一方、BR27.1 は表示用に「桁区切りなし、末尾の 0 を残す、−0 は 0」と決めている。入力の文字が 28 桁を超えたとき、丸めずに返す値（BR21.6 の最後のビンなど）の出力桁も不定。u1 の T14 の往復（文字列が変わらない）と、u8 の突き合わせの文字比較が、ここで食い違う | T17 に、出力の規則を足す: 常に `toFixed()` 系の固定小数点（指数表記を出さない）、丸めない値は有効な小数をそのまま（末尾の 0 を足さない）、BR27.1 の表示値だけ固定桁にする、−0 は "0"。この規則を NFR1.3 の確かめ方（テスト）にも入れる |
| Blocking | security-requirements.md > NFR8.21、tech-stack-decisions.md > T16・T17 | 入力の「10 進の文字」の検査の中身がない。decimal.js のコンストラクタは `"1e5"`・`"0x1f"`・`"NaN"`・`"Infinity"`・前後の空白・`"+1"` なども受け付けるため、BR20.4「あり得ない値は失敗」が守れない。また、NFR8.21 の 40 文字は、精度 28 桁（有効数字）より長い入力を許す。decimal.js は、入力そのものは 28 桁で丸めない（演算のときに丸める）が、旧システムの decimal（約 28 桁）では保持できない値になる | 入力の書式を正規表現で決める（例: `^-?\d+(\.\d+)?$`、指数・NaN・Infinity・空白・先頭の + は失敗）。有効数字が 28 桁を超える入力を、失敗にするか、そのまま通すかを決めて書く（旧システムと同じにするなら、失敗または明示の扱い）。テストに、これらの不正な文字を加える |
| Blocking | tech-stack-decisions.md > T19、security-requirements.md > NFR1.3 | ESLint の禁止が、書かれたとおりには実装できず、実装できる部分も、u1 の設定を壊す恐れがある。(1) 「`Math.*` を 10 進の値に使うこと」は、ESLint が型を見ないので書けない。書けるのは `Math` 全体の禁止で、その場合は「10 進の値に」という限定が消える。(2) `Number()` を禁止すると、BR20.4 の整数の検査（ビンの小数桁・差の桁・runningCount・ビン番号が整数か）で使う `Number.isInteger` も止まる。禁止する範囲を、`Number(`・`parseFloat`・`parseInt`・`Number.parseFloat`・単項 `+`・`Math` に絞り、`Number.isInteger` を許す形に決める必要がある。(3) `eslint.config.js` は、全体の `no-restricted-syntax` に SQL の規則を持つ。flat config は、同じ規則名を後の設定が丸ごと置き換えるため、`src/calc/` 向けの `no-restricted-syntax`（単項 + の selector）を足すと SQL の禁止が外れる。(4) `no-eval` は recommended に入っていない（NFR8.23 の「eval を禁止する」は、明示して足す必要がある）。`console` の禁止は、既に全体にあり、T19 の重複 | T19 を実装できる形に書き直す: `no-restricted-globals`（`parseFloat`・`parseInt`・`Number` のうち使わないもの）、`no-restricted-properties`（`Math.*`、`Number.parseFloat`）、`no-restricted-syntax`（`UnaryExpression[operator='+']`。全体の SQL の selector も同じ配列に再掲する）、`no-eval`・`no-new-func`・`no-implied-eval` を `src/calc/**` と `tests/u2/**` を除いた範囲に設定する。整数の検査は `Number.isInteger` を使うと決める。「10 進の値に使う」という限定は、型が見えないレビューとテストで補う、と正直に書く |
| Minor | tech-stack-decisions.md > T16、security-requirements.md > NFR1.5・Assumptions | 「28 桁」の意味の違いが、目標として検証できない。decimal.js の precision 28 は、足し算・引き算・掛け算も 28 有効数字で丸める（BR20.1 の「桁が足りる限り正確」は、28 桁を超えると偽になる）。旧システムの decimal は、96 ビットの整数と、0〜28 の小数位（scale）で表し、割り算・掛け算の丸めの規則が違う。NFR1.5 の「影響が出る入力を見つけたら記録」は、どう見つけるかが書かれていない。丸めの向き（ROUND_HALF_UP）は T5 と整合しているが、割り算の「そのまま 28 桁で打ち切る」と「丸める」の差は未確認 | NFR1.5 に、具体的な検査を足す: 28 桁を超える積（例: 20 桁 × 20 桁）と、割り算の結果が丸めの境界に当たる入力を、decimal.js の結果と BigInt の厳密計算で比べるテスト。差が出る入力の範囲（入力の桁数の上限）を、この段階の上限（NFR8.21 の 40 文字）と合わせて決める |
| Minor | tech-stack-decisions.md > 影響（decimal.js の版）、security-requirements.md > NFR8.23 | `package.json` の dependencies に decimal.js が無い。`node_modules/decimal.js`（10.6.0）は、ほかの部品から入った推移的な依存。「u1 で入れていなければ u2 の最初に入れる」は「コード生成のときに確かめる」としているが、現状はすでに確定できる。推移的な依存のまま使うと、他の部品の更新で版が変わり、NFR8.23（直接の依存を固定）と NFR1 の再現性が崩れる | 「decimal.js を `package.json` の dependencies に、正確な版（u1 と同じく固定）で足す」と、確定した事実として書く。`npm audit` の対象も、この追加後とする |
| Minor | security-requirements.md > NFR6.3 | 「行カバレッジ 80% 以上（`src/calc/`）」は、`vitest.config.ts` の `thresholds: { lines: 80 }`（全体のみ）では確かめられない。u1 のコードが全体の数字を支えて、`src/calc/` が低くても `npm run check` は通る | `src/calc/**` だけの閾値を、vitest の coverage `thresholds` の glob 指定で足す、または、u2 のテスト実行で `--coverage` の `src/calc` の数字を確かめる、と確かめ方を具体にする |
| Minor | security-requirements.md > NFR9.1 | 「平均 5 ミリ秒」は、数字としては測れるが、「ビン 13 個、バッチ 50 件」と上限（バッチ 200 件）が合わない。バッチ 200 件でも目標を満たすか不明。また「36 伝票が 10 秒の 1% 未満 ＝ 100 ミリ秒未満」は、NFR9.1 の中で計算として書かれていない（36 × 5 ミリ秒 ＝ 180 ミリ秒で、1% を超える）。数字が内部で矛盾している | 「36 伝票の合計が 100 ミリ秒未満」を、独立した目標として書き、1 伝票の平均目標をそれに合わせる（例: 2 ミリ秒）。バッチ 200 件の最大の入力でも測る |
| Minor | security-requirements.md > NFR8.21、functional-design/entities.md | 上限の整合。ビン 13 は binNumber の max 13 と一致し問題ない。バッチ 200 件・伝票 200 件・呼び方 200 文字・10 進 40 文字は、rules.md・entities.md に根拠がなく、assumption のまま。伝票 200 件は、BR26.1（累計）の入力で、サンプル 36 件に対して適切だが、u7 が 1 日分以上をまとめて渡す場合に足りるかは未確認。「呼び方 200 文字」は、ビンの名前（旧システムのマスタの桁）より短くないかも未確認 | 旧システムのマスタの名前の最大桁と、1 日の伝票の最大数を、調査メモで確認し、assumption を事実に直す。超えたとき、失敗にする（NFR8.21）ことは、呼ぶ側（u7）の契約（C2）にも書き、u7 が事前に件数を分割できるようにする |
| Minor | traceability.json | NFR1〜NFR9 の 9 件は、すべてある。OK の対象（NFR1.3〜1.6、2.1、5.2、6.3、8.21〜8.23、9.1）は、security-requirements.md に実在する。N/A の理由（NFR3・4・7）は妥当。ただし、(a) NFR2.1 は「該当しない」と書きながら OK として数えている（実質は N/A、または NFR8 の「状態を持たない」の確認）。(b) NFR1 の対象に tech-stack-decisions.md の T16・T17（出力の規則・入力の検査）が入っていない。(c) NFR8.22 の確かめ方（ログ・入出力がないことの確認）が、テストでなくコードの確認だけ | NFR2.1 を、実際の確認（呼び出しごとの独立のテスト、グローバル設定の非共有）がある内容に直すか、N/A にして理由を書く。NFR1 の target に T16・T17 を足す。NFR8.22 に、ESLint（`no-restricted-imports` で `node:fs`・`node:net` などを禁止）という自動の確認を足す |
| Minor | tech-stack-decisions.md > T15 | `no-restricted-imports` で `src/calc/` から `src/shared/` を禁止している。現状の `src/shared/result.ts` を u2 の Problem・CalculationOutcome に再利用する余地を、先に断っている。それ自体は u2 の独立を守る点で妥当だが、u1 の `Result` の型と形が違う二重の型になる。また、ほかのユニットが `src/calc/index.ts` 以外（`src/calc/internal/...`）を読むことの禁止（T15 の「ほかのユニットは index だけ」）は、書かれた ESLint の規則が `src/calc/` の外向きの禁止に触れていない | 「`src/calc/` の外から、`src/calc/index.ts` 以外を読み込むことの禁止」の規則（`src/server/**`・`src/web/**`・`src/shared/**` 向けの `no-restricted-imports` のパターン）も T15 に足す。Problem・CalculationOutcome が u1 の型と別なのは意図的だと、一文で書く |

### 確認した事実

- `eslint.config.js`: 全体の `no-restricted-syntax` は SQL の 1 規則。`src/calc/` の設定は存在しない。`no-eval` なし。
- `vitest.config.ts`: project の include は `tests/u1/...` のみ。`timing` は固定のファイル名リスト（TIMING_SENSITIVE）。カバレッジの閾値は全体の `lines: 80` のみ。
- `package.json`: decimal.js は dependencies にない（`node_modules/decimal.js` は 10.6.0 で存在するが、推移的）。
- decimal.js の `Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP })` は、全体の設定から独立（T16 の方針は実装できる）。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
