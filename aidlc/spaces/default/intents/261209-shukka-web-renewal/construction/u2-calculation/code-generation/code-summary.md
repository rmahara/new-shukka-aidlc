# u2-calculation コードの要約

## 作ったもの
出荷の計算だけを行う、10 進数の部品（`src/calc/`）。保存・通信・画面は持たない。公開の入口は `src/calc/index.ts` の 1 つだけ。

- 配合の反映（`reflect.ts`）、列の割り当て（`columns.ts`）、順算（`forward.ts`）、判定（`judge.ts`）、逆算（`backward.ts`）、納入書の項目（`deliveryNote.ts`）、表示用の文字（`formatDecimal.ts`）
- 土台: `types.ts`、`decimalContext.ts`（有効数字 28 桁・四捨五入）、`round.ts`、`parseDecimal.ts`、`validate.ts` と `validateOps.ts`（入力の検査）、`outcome.ts`、`common.ts`
- u1 の設定への追加（追加のみ）: `package.json`（decimal.js 10.6.0 を固定）、`package-lock.json`、`tsconfig.server.json`、`eslint.config.js`（`src/calc/**` の禁止規則）、`vitest.config.ts`（u2 のテストの入口と `src/calc/` 行 80% の下限）、`README.md`

## 主な実装の判断
- 数は文字列で出し入れし、number に変換しない（ESLint で禁止し、わざと破るコード 27 件で検査）。
- 入力は 1 回の呼び出しで、問題をすべて集めて返す。不正な入力で例外は出さない。
- 逆算の `batchIndex` は 0 始まり。判定の細骨材計・粗骨材計の a・b は、丸めた値の合計を末尾の 0 を足さない形で返す。
- BR21.2 の「そのまま写す」は `serializeDecimal` を通すため、`'843.50'` は `'843.5'` で返る（値は同じ）。
- `formatFixed` は `toFixed(places, ROUND_HALF_UP)` の 1 回（丸め→符号→`toFixed` と結果は同じで、速い）。

## テスト
- u2 は 168 件（規則ごと・入力の検査・丸めの境界・禁止規則・時間）。全体は 308 件で全件成功、`npm run check`（型・ESLint・Prettier・ビルド・テスト・カバレッジ）が通る。
- カバレッジ: `src/calc/` の行 97.18%（下限 80%）、全体 90.93%。
- 時間のテストは、カバレッジ計測付きでは 2〜3 倍遅くなるため、`npm run check` では飛ばす。測るときは `npx vitest run --project timing tests/u2/timing`。`npx vitest run tests/u2` にも時間のテストは含まれる（パスの絞り込みが `timing` の実行にも効く）。

## 性能の目標を見直した件（本人の判断、2026-12-10）
実測は 1 伝票が約 16.5 ミリ秒、36 伝票が約 0.58 秒で、当初の目標（5 ミリ秒・0.2 秒）に届かなかった。本人が、目標を 1 伝票 20 ミリ秒・36 伝票 1 秒に見直すと決めた。計算方法（decimal.js）は変えない。security-requirements.md（NFR9.1）、security-design.md、計画、テスト、テストの手順を揃えて直した。

## 性能の修正（Loop-back 1）

**診断**: Build and Test で、NFR9.1(a)「1 伝票の計算は 1000 回の平均で 20 ミリ秒以内」が、パソコンがすいている状態でも約 24 ミリ秒（4 回中 3 回が 24.0〜26.8 ミリ秒）で未達だった（36 伝票の合計 1 秒以内は通っていた）。目標は下げず、`src/calc/` の中の実装だけを直した（計画の Step 18〜21）。

**変えたファイル（`src/calc/` の 5 つ）**:
- `parseDecimal.ts`: 文字から 10 進への変換結果を使い回す（上限 4096 件）。
- `common.ts`: `surfaceFactor`（骨材の表面水率の係数）を新設（上限 256 件の使い回し）。
- `backward.ts`: `t ÷ 容積割増` を 1 回にまとめた（以前は組ごとに 2 回）。骨材の係数は `surfaceFactor`。
- `forward.ts`: 骨材の係数は `surfaceFactor`。
- `formatDecimal.ts`: 内部関数 `formatRounded`・`formatRoundedNullable` を新設し、すでに丸めた値への二重の丸めをやめた。公開の `formatDecimal`・`formatFixed` は変えていない。

**「状態を持たない」方針との関係**: `parseDecimal`（4096 件）と `surfaceFactor`（256 件）の使い回しは、モジュールの変数を持つ例外として、`security-design.md` の方針の文に明記した。結果は入力の文字だけで決まり、Decimal は不変で、使い回しがなくても戻り値は同じ。上限を超えたら全消去するので、メモリは増え続けない。呼び出しをまたいで結果に影響する状態（カウンター・前回の値の記憶）は置いていない。

**変えていないもの**: 丸め（0 から遠ざかる向き）・桁・有効数字 28 桁・計算の順序・公開の 7 つの操作の入出力と失敗の文・ESLint の禁止・目標（20 ミリ秒 / 1 秒）・テストの期待・既存のテスト。修正の前後で、全操作の戻り値を比べた（12008 件）。差は 0 件。

**効果**: 1 伝票あたり約 3 割減（中央値 20.9 → 14.3 ミリ秒。修正前に 24.6〜26.4 ミリ秒だった測定が、17.9〜20.5 ミリ秒）。

**余裕は小さい**: このパソコンは、高性能コアと高効率コアが混在していて、同じ処理でも 1.5〜2 倍の揺れがある。測定値が 20 ミリ秒の目標に近いので、負荷が高いときや別のパソコンでは、再び超えるかもしれない。この点は、依頼者に伝える。

**効かなかった・手を付けなかった案**:
- 検査の中の場所の文字（`` `${field}.…` ``）を、誤りのときだけ作る形にする案: 効果が見られなかったので、入れていない。
- 小さな複製（`sortByBin` の写し・`sumPresent` など）: 手を付けていない。
- 順算の出力の使い回し・`BigInt` の自前の除算: 計算の仕組みを変える範囲なので、この修正に入れていない（丸めの規則 NFR1.3〜NFR1.5 に触れうる）。

**確認**: 計画の Step 20 のとおり（`npx vitest run tests/u2`・時間のテスト・u3〜u7 の数値のテスト・`npm run check`）。結果は、Build and Test の再実行で確かめる。

## 規則（BR20〜BR27）とテストの対応表

BR22.4（配合に使うビンの旗 `usedInMix`）は、名指しのテストがない（`columns.test.ts` が、旗を持つ入力で、BR22.1 の並びを確かめている）。BR27.1 は表示用の文字（`formatDecimal`）。

| 規則 | 主なテスト（`tests/u2/`） |
|---|---|
| BR20.1・BR20.2（専用の 10 進の設定・丸め） | `foundation.test.ts`（「roundTo」「parseDecimal と専用の設定」）、`forward.test.ts` |
| BR20.3（0 と空欄は別） | `backward.test.ts`・`forward.test.ts` |
| BR20.4・BR20.5（入力の検査・マイナスの扱い） | `validation.test.ts`（段階①②③） |
| BR20.6（並びの入れ替えで結果が同じ） | `backward.test.ts`・`columns.test.ts`・`deliveryNote.test.ts`・`forward.test.ts`・`judge.test.ts` |
| BR21.1〜BR21.7（配合の反映） | `reflect.test.ts` |
| BR22.1〜BR22.3（列の割り当て・入りきらないビン） | `columns.test.ts` |
| BR22.4（使用の旗） | 名指しのテストなし（上記） |
| BR23.1〜BR23.5（順算） | `forward.test.ts` |
| BR24.1〜BR24.5（判定） | `judge.test.ts` |
| BR25.1〜BR25.3（逆算） | `backward.test.ts` |
| BR26.1〜BR26.4（納入書の項目） | `deliveryNote.test.ts` |
| BR27.1（表示用の文字） | `validation.test.ts`（「formatDecimal」） |
| NFR9.1（時間） | `timing/performance.test.ts` |

## 計画からの逸脱
- 検査を 2 ファイルに分け、`common.ts`・`outcome.ts` を足した（依存の向きは変えない）。
- コード生成中に、シェル経由で 1 回だけ `forward.ts` を書き換えた。内容は検査済みで、その後の型・ESLint・テストは通っている。
- `entities.md` に型の補足、`contract-summary.md` の C2 に 10 進入力の書式を 1 行追記した。

## 実行していないテスト・未確認のこと
- 旧アプリの数値との突き合わせは u8 で行う。今の正解は調査メモの例と手計算。
- 有効数字 28 桁を超える積は 28 桁に丸まる。旧システムの結果と合うかは u8 で確かめる。
- ESLint では、`Number` を別名で呼ぶ書き方までは防げない（T19 のとおり）。

## 実データの確認
テストの値は架空の値と調査メモの例だけ。実在の取引先名・単価は入れていない。コミットはしていない。
