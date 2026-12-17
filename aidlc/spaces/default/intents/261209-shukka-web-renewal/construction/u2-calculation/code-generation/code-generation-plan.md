# コード生成の計画 — u2-calculation

## Summary

- Builds: 出荷の計算の部品（10 進数だけで、配合の反映・列の割り当て・順算・判定・逆算・納入書の項目・表示用の文字を計算する。TypeScript の関数の集まり）
- Touches: 新規は `src/calc/`、`tests/u2/`。u1 の設定への追加（`package.json`・`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`README.md`。追加だけで、u1 のコードは変えない）
- Tests: 約 100 件（操作ごと・規則ごとの単体、入力の検査、境界値、時間の測定。Vitest）。`src/calc/` に行 80% 以上を `npm run check` で確かめる
- 性能の修正（Loop-back 1。Build and Test の指摘）: 「1 伝票の計算は 1000 回の平均で 20 ミリ秒以内」（NFR9.1(a)）が約 24 ミリ秒で未達のため、`src/calc/` の中の 10 進数の生成・変換・重複した計算を減らして速くする（Step 18〜21）。丸め・桁・計算順序・公開の入出力・目標の値・テストの期待は変えない。既存の Step 1〜17 は完了のまま残す

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u2`。

## 前提と、この計画が変えるもの

- u2 は、保存・通信・画面を持たない。作るのは、純粋な計算の関数だけ（データベースの表・API・画面は作らない。データの要素を、新しく足さない）。
- 使う技術・書き方の規則は、`nfr-requirements/tech-stack-decisions.md`（T15〜T20）と `nfr-design/security-design.md` のとおり。
- u1 の設定への追加は、`security-design.md` §9 の表のとおり（追加のみ。u1 のコード・u1 のテストは変えない）。
- `decimal.js` を dependencies に入れる（`npm install` を実行する。T20）。版は、公式の文書で、そのときの安定版を確かめて固定する。`node_modules` に既にある 10.6.0 と違う版にするときは、報告する。
- コードに、実在の取引先名・単価を書かない（project.md）。テストの値は、調査メモの架空の例と、作った値だけ（NFR5.2）。
- 入出力・ログ・環境変数・`process` を、`src/calc/` で使わない（NFR8.22）。

## 実装の手順

### A. 準備（設定の追加と、テストの実行環境）

- [ ] **Step 1: decimal.js の導入と、設定の追加**。`package.json` に `decimal.js` を dependencies で入れ、版を固定する（T20）。`tsconfig.server.json` の include に `src/calc`・`tests/u2` を足す（`npm run typecheck` が u2 を検査するため）。`eslint.config.js` に、`src/calc/**/*.ts` 向けの設定ブロックを 1 つ足す（禁止の import: `src/server`・`src/web`・`src/shared`・`node:*`。number への変換・`Math`・`process`・eval 系の禁止。全体の SQL の選択子を写す）と、`src/` の中の `src/calc/` の外向けの設定ブロック（`src/calc/index.ts` 以外の import を禁止。`tests/u2/**` は対象外）、`tests/u2/**` の node の globals。（NFR1.3・NFR8.22・NFR8.23、T15・T19・T20）
- [ ] **Step 2: テストの実行環境**。`vitest.config.ts` の `server` の実行の `include` に `tests/u2/**/*.test.ts`（時間のテストを除く）、`timing` の実行の一覧に u2 の時間のテスト、カバレッジの下限に `src/calc/**` の行 80% を足す。`README.md` に `npx vitest run tests/u2` の 1 行を足す。この時点で、ユニットの実行コマンド `npx vitest run tests/u2` を動かせる状態にし、`unit-test-instructions.md` に記録する。（NFR6.3、T18）

### B. 土台の部品（10 進数・入力の検査・表示用の文字）

- [ ] **Step 3: 型と土台を実装**。`src/calc/types.ts`（`entities.md` の値の型。MaterialCategory・BinSpec・CalculationOutcome・Problem・各操作の入力と結果。10 進の値は文字列と null。`formatDecimal` の戻り値の型を、`entities.md` に書き足して確定する）、`src/calc/decimalContext.ts`（`Decimal.clone({ precision: 28, rounding: ROUND_HALF_UP })`）、`src/calc/round.ts`（BR20.2 の丸めの関数。0 から遠ざかる向き）、`src/calc/parseDecimal.ts`（書式 `-?(0|[1-9][0-9]*)(\.[0-9]+)?`・40 文字以内・有効数字 28 桁以内の検査と変換）。（BR20.1〜BR20.3、NFR1.3・NFR1.4・NFR8.21）
- [ ] **Step 4: 土台のテスト**（実装のあとに実行）。丸めの境界（…5 ちょうど・負の数・−0）、書式の誤り（指数表記・16 進・NaN・Infinity・空白・先頭の + ・先頭の不要な 0）、有効数字 28 桁と 29 桁、ほかの Decimal の設定を変えても結果が変わらないこと、など。（10〜12 件）
- [ ] **Step 5: 入力の検査と表示用の文字を実装**。`src/calc/validate.ts`（操作に共通の検査: 量の上限（ビン 13・バッチ 200・伝票 200・呼び方 200 文字）・書式・入力だけで決まる範囲と関係。Problem をすべて集める。固定の文だけで、入力の値を含めない）、`src/calc/formatDecimal.ts`（公開の `formatDecimal(値, 桁)`: 丸める → 0 なら符号を落とす → `toFixed`、空欄は空の文字、桁が 0〜4 の整数でないときは失敗。内部の `serializeDecimal`: 丸めない値を、指数表記なし・末尾の 0 を足さずに書く）。（BR20.4・BR27.1、NFR8.21・NFR8.22、T17）
- [ ] **Step 6: 入力の検査と表示用の文字のテスト**。検査の 3 段階のそれぞれの、通る入力と失敗する入力、複数の誤りを 1 回で全部返すこと、上限の内側と外側、Problem に入力の値が入らないこと、`formatDecimal` の桁 0〜4・空欄・−0.004 を 2 桁で `0.00`・指数表記にならないこと（0.0000001、1 の後ろに 20 個の 0）、など。（12〜15 件）

### C. 業務の規則（計算）

- [ ] **Step 7: 配合の反映を実装**。`src/calc/reflect.ts`（BR21.1〜BR21.7。区分ごとの比率の配分・単位量の合計・BR21.4 の「比率の合計 100」の検査は、BR21.1・BR21.3 の判断のあとに、ここで行う）。（AC2.2.x の u2 の分、BR21.x）
- [ ] **Step 8: 列の割り当てを実装**。`src/calc/columns.ts`（BR22.1〜BR22.4。区分ごとの列数 1・2・1・3・3・3。配合に使うビンが先、動的な読み込みだけのビンが後。`usedInMix` の旗）。（AC6.1.2、BR22.x）
- [ ] **Step 9: 順算を実装**。`src/calc/forward.ts`（BR23.1〜BR23.5。バッチごとに、ビンごとの結果。表面水の補正・丸め。練量が 0 以下・空欄なら j・k・m だけ空欄）。（BR23.x）
- [ ] **Step 10: 判定を実装**。`src/calc/judge.ts`（BR24.1〜BR24.5。ビンごとの判定と、区分 4・5 の合計の行。基準の差の桁 0〜2。設定値の合計と計量値の合計は、呼ぶ側が渡す）。（BR24.x）
- [ ] **Step 11: 逆算を実装**。`src/calc/backward.ts`（BR25.1〜BR25.3。バッチごと。練量で重みを付ける。表面水の補正）。（BR25.x）
- [ ] **Step 12: 納入書の項目を実装**。`src/calc/deliveryNote.ts`（BR26.1〜BR26.4。伝票の並べ方・累計・水結合材比。列の割り当てを使う。表示は公開の `formatDecimal`）。（AC6.2.x の u2 の分、BR26.x）
- [ ] **Step 13: 公開の入り口を実装**。`src/calc/index.ts`（7 つの公開の操作と型だけを出す。内部のファイルを、外に出さない）。（T15、`logical-components.md` §1）
- [ ] **Step 14: 業務の規則のテスト**（実装のあとに実行）。操作ごとに 5〜8 件以上、BR20〜BR27 の各規則に少なくとも 1 件（規則とテストの対応表を、`code-summary.md` に作る）。調査メモの例（843 を 40/35/25 → 337・295・211、173.0 × 1.015 → 175.6、100.3 を 50/50 → 50.2 と 50.1、累計 7.50）、空欄と 0 の区別、失敗する入力、入力の並びを入れ替えても同じ結果、同じ入力を続けて呼んで同じ結果、有効数字 28 桁に近い値の掛け算・足し算、割り切れない割り算（手計算の正解）、入力を書き換えないこと。（50〜60 件）

### D. 規則の機械的な守りと時間

- [ ] **Step 15: 禁止の規則と時間のテスト**。わざと破るコード（`Number(...)`・`Math.round`・単項の `+`・`eval`・`process`・`src/server` の import など）を ESLint に通して、失敗することを確かめるテスト（`ESLint` の Node API で、メモリ上の文字列を検査する）。時間のテスト（`tests/u2/timing/`。1 伝票（ビン 13 個・バッチ 50 件）の計算を 1000 回の平均で 5 ミリ秒以内、36 伝票の合計が 0.2 秒以内。直列の `timing` の実行）。（NFR8.22・NFR8.23・NFR9.1、T19）
- [ ] **Step 16: 確認を通す**。`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。u1 のテストが、変わらず通ること。`npm audit` で高い重大度の指摘がないこと（接続できなければ、飛ばしたことを記録）。

### E. 文書と追跡

- [ ] **Step 17: 文書と追跡**。`code-summary.md`（作ったもの・テストの数・規則とテストの対応表・u1 の設定への追加）、`traceability.json`（AC と BR の対応）、`source-manifest.json`（`src/calc/`・`tests/u2/` と、追加した設定）。

### F. 修正: 計算の性能（Loop-back 1）

Build and Test（`build-and-test/test-results.md` の `## Loop-Back Log` の「Loop-back 1」）で、`tests/u2/timing/performance.test.ts` の「1 伝票の計算は、1000 回の平均で 20 ミリ秒以内」（NFR9.1(a)）が、パソコンがすいている状態（CPU 7%）でも平均約 24 ミリ秒（4 回中 3 回が 24.0〜26.8 ミリ秒で失敗）だった。36 伝票の合計 1 秒以内（NFR9.1(b)）は通っている。**目標（20 ミリ秒 / 1 秒）は下げない。** 直すのは `src/calc/` の中の実装だけで、次は変えない: 丸め（BR20.2。0 から遠ざかる向き）・桁・有効数字 28 桁の精度（NFR1.3〜NFR1.5）・計算の順序・納入書の数値・7 つの公開の操作の入出力と失敗の文（Problem）・ESLint の禁止（`Number`・`parseFloat`・単項 `+`・`Math`・`process`。T19）・テストの期待・既存のテスト。コードの変更は、Step 19 の 1 回の作業として行い、Write/Edit だけで書く。

- [x] **Step 18: 計測と、重い箇所の特定**。まず読んで特定する（この計画を書くときに、`tests/u2/timing/performance.test.ts` の `computeOneSlip` と `src/calc/` の呼び出し経路を読んだ）。`computeOneSlip` は、配合の反映 1 回・列の割り当て 1 回・**順算 50 回**（ビン 13 個）・判定 1 回・**逆算 1 回（50 バッチ × 13 ビン ＝ 650 の組）**・納入書 1 回で、重いのは順算と逆算。次を、重い箇所の候補として、効果の見込みの大きい順に挙げる（実測の前の読みによる見立てで、確かめるのは実装担当）。
  1. **逆算の除算の重複**（`backward.ts`）: 1 つの組ごとに `t.div(w)` を 2 回計算している（`v` の丸めの `roundTo(t.div(w), …)` と、`volumeGuaranteed` の `serializeDecimal(c.t.div(w))`）。28 桁の除算は、10 進の演算の中で最も重いので、1 回にまとめる（同じ値）。ほかに、同じ表面水率から `rate.times(PERCENT).plus(1)` を組ごとに作り直している点も候補。
  2. **文字への変換の回数**（`formatDecimal.ts` の `formatFixed`・`serializeDecimal`）: 1 つの組で、逆算が約 6 回、順算が約 5 回、`toFixed` を呼ぶ。`formatFixed` は、すでに `roundTo` で丸めた値にも、丸めの引数つきの `toFixed(places, ROUND_HALF_UP)` を呼んでいる（丸めの二重）。丸め済みの値の変換で、結果（文字）が変わらないことが確かめられる範囲に限って、丸めの工程を省く。
  3. **検査済みの文字の再検査**（`validate.ts`・`parseDecimal.ts`）: `checkDecimal` が書式・長さ・有効数字を検査したあと、`parseDecimal` がもう一度 `checkDecimalText` を呼ぶ（すべての値で、検査が 2 回）。順算は、同じビンの同じ値を、50 回の呼び出しのたびに、検査して 10 進に変換する。公開の入口の検査は変えず、内部で検査済みの文字を変換する小さな関数に分けて、再検査を省く。
  4. **検査の中の文字の組み立て**（`validateOps.ts`・`validate.ts`）: 値が正しくても、場所の文字（`` `${field}.instructionValue` `` など）を毎回作っている。誤りが出るときだけ作る形にする（失敗の文・field の文字は同じ）。
  5. **小さな複製**: `sortByBin` の写し・`sumPresent` の `filter`・配列の展開、`Map` の毎回の作成。効果が小さければ、手を付けない。
  - 特定の方法（実装担当）: `computeOneSlip` を、操作ごとに分けて 1000 回の時間を測る（反映・列・順算 50 回・判定・逆算・納入書）か、`node --cpu-prof` で上位の関数を見る。測るのは、パソコンの負荷が低いときに、3 回以上、中央値を使う。測った内訳と、上の候補のうち実際に効いたものを、`code-summary.md` に書く。実測が見立てと違うときは、実測を優先する（この Step の見立てに、実装を縛られない）。計測用の一時のスクリプトは、リポジトリに置かず、作業用の場所に置いて、あとで消す。
- [x] **Step 19: 修正**（Step 18 で特定した順に、1 つずつ直して、そのたびに測り直す）。方針: 10 進数の生成・変換・正規化の繰り返しを減らす、同じ値の再計算をやめる、検査済みの値の再検査を省く。**変えないもの**は、上の節の冒頭のとおり（丸め・桁・計算順序・公開関数の入出力・失敗の文・NFR1.3〜NFR1.5 の丸めと精度の規則・ESLint の禁止・目標・テストの期待・既存テスト）。10 進の計算の順序を入れ替えない（結合の順序を変えると、28 桁の丸めの位置が変わりうる）。丸めは、`round.ts` の `roundTo` だけを通す決まりを守る。変更は、**振る舞いが同じことの確認**を伴う: 修正の前後で、同じ入力（`tests/u2` の入力と、タイミングのテストの入力、ビンの小数桁 0〜4・骨材の表面水率あり・なし・指示値の空欄・練量 0 を混ぜた入力）の全操作の戻り値（`JSON.stringify`）が一致することを、作業用の一時のスクリプトで確かめる（リポジトリには置かない）。`npm run lint` を通す。
- [x] **Step 20: 確認を通す**。次のとおり（すべて通ること。目標・テストの期待は変えない）。
  1. `npx vitest run tests/u2`（168 件。数値の一致のテストを含む）。
  2. `npx vitest run --project timing tests/u2/timing`: **3 回連続で、1 伝票の平均 20 ミリ秒以内・36 伝票の合計 1 秒以内**（パソコンの負荷が低いときに測り、測ったときの CPU の負荷を記録する）。余裕（目標の 8 割以内、16 ミリ秒を目安）があれば、そのことも記録する。
  3. u2 を使う u3〜u7 の数値のテスト: `npx vitest run tests/u3 tests/u4 tests/u5 tests/u6 tests/u7`（`tests/u8` は u2 を直接使わないが、全体の `npm run check` で通す）。
  4. `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ。`src/calc/` の行 80% を保つ）。
  5. 目標を満たせないときは、値を下げず、測った内訳と、足りない点を報告する（`Step 18` の候補のうち試したもの・試していないもの）。
- [x] **Step 21: 文書と追跡**。(1) `unit-test-instructions.md` の「時間のテストだけを動かす」の目標（現在は「5 ミリ秒以内」「0.2 秒以内」）を、正の値（1 伝票 **20 ミリ秒**、36 伝票の合計 **1 秒**）に直す。(2) `nfr-design/security-design.md` の 70 行目（「時間のテスト」の項。同じ 5 ミリ秒・0.2 秒の記述）も、同じ正の値に直す（Build and Test の指摘。値の直しだけで、設計の内容は変えない）。(3) `code-summary.md` に「性能の修正（Loop-back 1）」の節を足す: 診断（修正前の約 24 ミリ秒）・Step 18 の測った内訳・効いた変更・変えなかったもの・修正後の実測（3 回の値と CPU の負荷）・確かめたテストと結果。(4) `traceability.json`・`source-manifest.json` は、変えたファイル（`src/calc/` の修正したファイル。NFR9.1 の対応先は `tests/u2/timing/performance.test.ts` のまま）があれば直す。センサー（traceability・required-sections・upstream-coverage）を再実行する。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC2.2.3・AC2.2.4（配合の反映・比率の合計） | Step 7・14 |
| AC6.1.2（列の割り当て） | Step 8・14 |
| AC6.1.x（順算・判定・逆算。画面と帳票の分は u7） | Step 9〜11・14 |
| AC6.2.x（納入書の項目。画面と帳票の分は u7） | Step 12・14 |
| AC2.2.1・AC2.2.5・AC2.2.6（マスタの保存と画面。u3 の分） | 対象外（u3 へ受け渡し） |
| AC6.1.1・AC6.1.6・AC6.1.7・AC6.2.1・AC6.2.5（帳票の画面・印刷。u7 の分） | 対象外（u7 へ受け渡し） |

正確な対応は、Step 17 の `traceability.json` で、`functional-design/traceability.json` と同じ表にする。

## 品質の目標（要件の値。下げない）

`src/calc/` に行 80% 以上（`npm run check`。全体の下限とは別に設定する）。1 伝票の計算が平均 20 ミリ秒以内、36 伝票の合計が 1 秒以内（NFR9.1）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`、`nfr-requirements/security-requirements.md`・`tech-stack-decisions.md`、`nfr-design/security-design.md`・`logical-components.md`、`inception/contract-design/contract-summary.md`（C2）、`inception/units-generation/unit-of-work.md`・`requirements.md`。
- `team.md`（develop ブランチ、test-after、80%、CI なし）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- ファイルの分け方は目安で、実装のときに、`logical-components.md` の依存の向き（逆向きなし）を保つ範囲で調整してよい。
- 旧システムの正解の数値は、まだ手元にない。u2 のテストは、調査メモの例と、手計算の正解で確かめ、旧アプリの数値との突き合わせは u8 で行う。
- `decimal.js` の版は、生成のときに確かめる。ネットワークに届かず、導入できなければ、手を止めて報告する。
- ESLint の選択子（T19）が、意図どおりに書けない部分があれば、テストとレビューで補い、報告する。
- 性能の修正（Step 18〜21）の「重い箇所」は、コードを読んだ見立てで、実測していない。実測が見立てと違えば、実測を優先する。20 ミリ秒に届くかは、修正して測るまで分からない。届かないときは、目標を下げず、足りない点を報告し、依頼者が決める。丸めの規則に触れる案（丸めを寄せるなど）は、NFR1.3〜NFR1.5 の変更になるので、この修正の範囲に入れない。[assumption]
- 既存の `unit-test-instructions.md`・`nfr-design/security-design.md` に残っている 5 ミリ秒・0.2 秒の記述は、2026-12-10 の目標の見直し（20 ミリ秒・1 秒。`performance.test.ts` のコメントにある）が、文書に反映されていなかったもの。正の値は 20 ミリ秒・1 秒（NFR9.1）。Step 21 で直す。[assumption]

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

u2 は、データの層・API・画面を持たない。このため、契約の層のうち、業務の規則（Business logic）だけが当てはまる。ほかの層（データの層・リポジトリ・API・画面）は、u2 では該当しないので、手順にない。
