# 使う技術の決定 — u2-calculation

u1 の `tech-stack-decisions.md`（T1〜T14）に従う。ここでは、u2 だけで決める点を追加する（番号は T15 から）。

| # | 分野 | 決定 | 理由 | 検討した別の案 |
|---|---|---|---|---|
| T15 | 置き場所と独立性 | 同じリポジトリの `src/calc/` に置く（別のパッケージにはしない）。`src/calc/index.ts` だけを公開の入り口とする。`src/calc/` から、`src/server/`・`src/web/`・`src/shared/` を読み込まない。逆に、`src/calc/` の外から `src/calc/index.ts` 以外を読み込まない。どちらも ESLint の `no-restricted-imports` で禁止する（`src/calc/**` 向けの設定ブロックと、`src/calc/` の外向けの設定ブロックを、それぞれ置く） | u2 は、何も必要としない（依存の関係）。1 つのリポジトリ・1 つの `npm run check` のまま、独立を機械で守れる | 別の npm パッケージ（workspaces）。設定と確認コマンドが増える。この規模には重い |
| T16 | 10 進数の部品の設定 | decimal.js を使い、u2 専用に複製した設定（`Decimal.clone({ precision: 28, rounding: Decimal.ROUND_HALF_UP })`）で使う。ほかの場所の設定（全体の設定）を変えない・当てにしない。精度 28 は、割り算だけでなく、足し算・引き算・掛け算の結果にも当てはまる（有効数字 28 桁で丸まる）。そのため、入力は有効数字 28 桁以内に限る（`security-requirements.md` NFR8.21） | 全体の設定を変えると、ほかのユニットの計算に影響する。T5 の決定の具体化 | 全体の設定を書き換える（影響が広い）、big.js（丸めの指定が少ない） |
| T17 | 入口の型と、結果の文字列の書き方 | 公開の操作は、10 進の値を文字列（または null）で受け取り、文字列（または null）で返す。decimal.js の値は、`src/calc/` の外に出さない。結果は、CalculationOutcome（`ok`・`value`・`problems`）の普通のオブジェクトで返し、誤った入力で例外を投げない。**結果の文字列は、指数表記にしない**（`toFixed()` を使い、`toString()` は使わない）。丸める場所では、BR27.1 のとおり、決まった桁数で末尾の 0 を残す。丸めない値は、有効数字をそのまま、末尾の 0 を足さずに書く。−0 は `0` と書く。この書き方を 1 か所の関数（`formatDecimal` の内側）に集める | T14（number を使わない、文字列で受け渡す）。呼ぶ側（u3・u7・u8）が、decimal.js に依存しない。`toString()` は小さい値・大きい値で `1e-7` のような指数表記になり、保存と往復（T14）・突き合わせ（u8）の文字の比較が食い違うため | decimal.js の値を返す（呼ぶ側が、設定の違いを意識する必要が出る） |
| T18 | テスト | Vitest（node の環境）。u2 のテストは `tests/u2/` に置き、`npx vitest run tests/u2` で u2 だけを動かせるようにする。そのために、**`vitest.config.ts` を変更する**（u1 の 3 つの実行（`server`・`web`・`timing`）の `include` は `tests/u1/` だけで、`timing` はファイル名の固定の一覧のため）。`server` の実行の `include` に `tests/u2/**/*.test.ts`（時間のテストを除く）を足し、`timing` の実行の一覧に、u2 の時間のテスト（NFR9.1）を足す。カバレッジの下限は、全体の 80% に加えて、`src/calc/**` に行 80% の下限を設定する。テストの値は架空のもの（NFR5.2） | T10 のとおり。u1 で、時間のテストが並列の負荷で揺れたため、同じ形にする。`src/calc/` 単独の下限は、全体の数字では確かめられない | 設定を変えずに u2 を動かす（0 件になり、NFR6.3・NFR9.1 が確かめられない） |
| T19 | 書き方の規則（ESLint） | `eslint.config.js` に、`src/calc/**/*.ts` 向けの設定ブロックを足す。flat config では、同じ規則を後のブロックで書くと、先のブロックの同じ規則を**置き換える**ので、全体の `no-restricted-syntax`（SQL の禁止）の設定を、このブロックにも写して、そのうえで u2 の禁止を足す。禁止するのは、型が見えなくても書けるものだけ: (1) `Number(...)`・`parseFloat(...)`・`parseInt(...)` の呼び出し、単項の `+`、`.toNumber()` の呼び出し（`no-restricted-syntax` の選択子）。整数の検査に使う `Number.isInteger` は、`Number(...)` の呼び出しではないので、使ってよい。(2) `Math` の使用（`no-restricted-globals`）。10 進の値には、decimal.js の関数を使う。(3) `eval`・`new Function`（`no-eval`・`no-new-func`。どちらも、推奨の設定に入っていないので、明示する）。(4) `process` の使用と、`node:*` の読み込み（`no-restricted-globals`・`no-restricted-imports`）。`console` は、全体で禁止済み（`no-console`）なので、ここでは足さない。禁止を書き切れない部分（10 進の値を、別の形で number に変えるもの）は、テストとレビューで補う | NFR1.3・NFR8.22・NFR8.23。規則を、実装できる範囲に絞る | 規則なし（レビューだけに頼る。見落としやすい）、型を見る規則（設定が重く、この規模に合わない） |
| T20 | decimal.js の導入 | `decimal.js` は、現在 `package.json` の dependencies にない（別のライブラリが連れてくる版が、`node_modules` にあるだけ）。u2 のコード生成の最初に、dependencies に入れ、版を固定する（現在の `node_modules` には 10.6.0 がある。公式の文書で、そのときの安定版を確かめてから選ぶ） | 連れてこられた版に頼ると、ほかのライブラリの更新で、計算が変わるおそれがある（NFR1） | 連れてこられた版に頼る（版が不定） |

## 実装の注意（レビューの軽い指摘への対応）

- T15 と T19 の `no-restricted-imports` は、`src/calc/**` 向けの 1 つの設定ブロックにまとめる（flat config では、後のブロックが先のブロックの同じ規則を置き換えるため）。
- T19 の選択子に、`Number.parseFloat(...)`・`Number.parseInt(...)` の呼び出しも足す。
- T15 の「外から入口以外を読み込まない」禁止は、`src/` の中の他のユニットに適用する。`tests/u2/**` は、内部のファイルを読み込んでよい（細かい単体のテストのため）。
- 入力の 10 進の文字は、先頭に不要な 0 を付けない形（`007` は失敗）。呼ぶ側（u3・u7）は、この形で渡す。契約（C2）の説明に、コード生成のときに 1 行足す。

## 影響

- u3・u7・u8 は、`src/calc/index.ts` の関数だけを呼び、10 進の値を文字列で渡す・受け取る。
- u1 の設定（`eslint.config.js`・`vitest.config.ts`・`package.json`）に、T15・T18・T19・T20 の追加を行う。u1 のコードと、u1 のテストの結果は、変えない（追加の設定のため。u2 のコード生成の計画に、「u1 の設定の追加」として明記し、承認を受ける）。

## Sources

- u1 の `tech-stack-decisions.md`（T1・T2・T5・T10・T14）。`unit-of-work.md`（U2: 境界）。`rules.md`（BR20.1・BR20.4・BR27.1）。u1 の `eslint.config.js`・`vitest.config.ts`・`package.json`。

## Assumptions & Open Questions

- T19 の選択子（単項の `+` など）が、ESLint の `no-restricted-syntax` で意図どおりに書けるかは、コード生成のときに、その規則を、わざと破るテストで確かめる。書けない部分は、テストとレビューで補う。[assumption]
- 結果の文字列の桁の決まり（丸めない値の書き方を含む）は、`rules.md` の BR27.1 と BR20.2 の表が正。差があれば、コード生成のときに、BR27.1 を直してから実装する。[assumption]
