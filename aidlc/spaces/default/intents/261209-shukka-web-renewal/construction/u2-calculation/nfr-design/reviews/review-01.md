## Review

**Verdict:** NOT-READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| None | - | - | - |

### New findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-design/security-design.md > §3 入力の検査（「先の段階が失敗したら、後の段階に進まない」「計算の途中で、検査をしない」）、logical-components.md > validate.ts | BR20.4 は「誤りの Problem を、すべて集めて返す」、W1 手順 4 と BR21.4 は「複数の区分が誤りなら、すべて集める」と定めている。ところが §3 は、段階 ①（量の上限）②（10 進の文字）③（範囲・関係）のどこかで失敗したら後の段階へ進まない、と書いている。例えば書式の誤りが 1 件あると、同じ呼び出しの範囲・関係の誤りが返らず、BR20.4 の「すべて」と食い違う。さらに BR21.4（区分ごとの比率の合計 100）は、BR21.1（全ビン空欄なら比率を見ない）と BR21.3（単位量が全部空欄ならその区分は合計を見ない）の判定のあとで初めて決まる検査で、汎用の事前検査（validate.ts）では書けない。それなのに §3 は「計算の途中で検査しない」と言い、validate.ts の役割にも BR21.4 の置き場所がない。実装者は、BR21.1・21.3 の例外を無視して合計を先に検査し、本来は成功（空欄を返す）の入力を失敗にしてしまうおそれがある。数値が変わる。 | 検査の方針を、BR20.4 と合わせて書き直す。(1) 同じ呼び出しの誤りは、段階をまたいで、集められるだけ全部集める（書式が誤りの値に依存する検査だけを、その値について飛ばす）。または、段階ごとに止める方針を採るなら、BR20.4 と functional-spec の W1 を直す承認を取る。(2) BR21.4 は、reflect.ts の区分ごとの処理の中で、BR21.1 → BR21.3 の判定のあとに行い、全区分の Problem を集めて失敗にする、と明記する。validate.ts の役割（共通の検査）と、操作ごとの検査の置き場所を、logical-components.md に分けて書く。 |
| Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-design/security-design.md > §2 結果の文字列の書き方（「null を null のまま返し」「formatDecimal が結果の文字列を作る唯一の場所」）、logical-components.md > formatDecimal.ts と index.ts の公開操作 | BR27.1 は「値が空欄なら空の文字」「桁が 0〜4 の整数でないときは失敗（BR20.4）」、functional-spec は formatDecimal を「値と桁 → 文字」と定めている。設計は、空欄を null のまま返すと書いており、空の文字と食い違う。呼ぶ側の u7 は表示用の文字を空の文字として扱うので、null が返ると画面の表示が変わる。また、公開の `formatDecimal(値, 桁)`（常に Round して固定桁にする）と、§2 が言う「丸めない値を、有効数字のまま、末尾の 0 を足さずに書く」内部の書き方が、同じ名前の同じ関数として書かれている。前者は桁が必須で、後者には桁がない。さらに、桁が誤りのときに失敗を返すのか（戻り値が CalculationOutcome か文字か）、例外を出さない方針（§4）との関係が書かれていない。 | 公開の `formatDecimal(値, 桁)`（BR27.1: 空欄 → 空の文字、桁の誤り → 失敗の返し方、戻り値の型）と、結果の文字列を作る内部の関数（丸めない値の書き方。別の名前にする）を分けて書く。null の扱いを、BR27.1 に合わせる（公開の関数は空の文字。結果の入れ物の null とは別）。 |
| Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-design/traceability.json > coverage の NFR5.2・NFR6.3・NFR9.1、security-design.md > §8、logical-components.md | 追跡の行が指す先に、書かれていない内容がある。(a) NFR5.2 の target は「§8（架空の値だけでテストする）」だが、§8 に架空の値の記述はない。(b) NFR6.3 の target は「§8（規則ごとのテスト）」だが、§8 は丸めの境界・検査の 3 段階・禁止規則のテストだけで、BR20〜BR27 の規則ごとに 1 件以上という要件（NFR6.3）も、`src/calc/` 単独の行 80% の下限も、`tests/u2` を動かすための `vitest.config.ts` の変更（T18）も書かれていない。(c) NFR9.1（平均 5 ミリ秒・36 伝票 0.2 秒）の target は「状態・入出力なしの単純な計算」で、性能の確かめ方がない。T18 の「`timing` の実行に u2 の時間のテストを足す」も、設計にない。(d) T18・T20 が求める u1 の設定の追加（eslint.config.js・vitest.config.ts・package.json）は、設計のどこにも一覧がない。加えて、u1 の `tsconfig.server.json` の `include` には `src/calc` と `tests/u2` がなく、このままだと `npm run typecheck` が u2 を見ない。コード生成の計画が、この設定の追加を取りこぼす。 | §8（または新しい節）に、次を書く。架空の値だけを使うこと（NFR5.2）、BR20〜BR27 の規則ごとに 1 件以上のテスト（NFR6.3）、`src/calc/**` の行 80% の下限と vitest の `server`・`timing` の `include` の変更（T18）、時間のテストの形（NFR9.1）。u1 の設定の追加（eslint.config.js・vitest.config.ts・package.json の decimal.js・tsconfig.server.json の `include`）を、1 つの一覧にして logical-components.md に置く。traceability.json の target を、実際に書いた節に直す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-design/logical-components.md > §2 依存の向き | 図に、実際に要る依存がない。`deliveryNote` は W6 手順 4 で列の割り当て（`columns`）を使うが、`columns` への線がない。`round` と `formatDecimal` が `decimalContext` に依存する線、`formatDecimal` が `round` に依存する線もない。また、検査（`validate`）が文字を Decimal に直すのか、各操作が `parseDecimal` をもう一度呼ぶのかが読み取れない。循環はないが、図のとおりに作ると、コード生成で import を足すことになる。 | 図に `deliveryNote → columns`、`round → decimalContext`、`formatDecimal → round, decimalContext` を足す。検査と変換の受け渡し（検査済みの値を Decimal にして渡すのか）を 1 行で書く。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-design/security-design.md > §2（−0 は `0` と書く） | `toFixed(桁)` は、丸めた結果が 0 になる負の値（例: −0.004 を 2 桁）で `-0.00` を返す実装がある。BR27.1 と BR20.3 は「−0 は 0」と定めており、差（BR24.4）は負になりうる。順序（先に Round し、0 なら符号を落としてから文字にする）が書かれていない。 | formatDecimal の手順を「Round → 0 なら符号を落とす → toFixed」と明記し、−0.004（桁 2）が `0.00` になる境界値のテストを §8 に足す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u2-calculation/nfr-design/logical-components.md > §1 `types.ts`（「文字列と null だけ」）、§5 呼ぶ側の表 | `types.ts` は「文字列と null だけ」と書くが、`entities.md` には整数の項目（binNumber・category・decimalPlaces・runningCount・差の桁）がある。また §5 は u3 が列の割り当てを使うと書くが、functional-spec W2 の呼ぶ側は u7。§3 の「Problem には、場所（field）だけを書く」も、`Problem.message` が必須であることと読み違えやすい。 | `types.ts` を「10 進の値は文字列か null。整数の項目は number」と直す。§5 の u3 の行から列の割り当てを外す（または W2 の呼ぶ側を直す）。§3 は「message は固定の文。値を含めない」に揃える。 |

### Summary

整合の取れている点: 公開の操作の名前と数は functional-spec・C2 と一致する。丸めは `round` 1 か所に集める方針（BR20.2）、decimal.js の複製の設定（T16）、依存の向きに循環はない。ただし、(1) 入力の検査の止め方が BR20.4 と、BR21.4 の置き場所が BR21.1・21.3 と食い違う、(2) `formatDecimal` の null の扱いと役割が BR27.1 と食い違う、(3) 追跡の行が指す先と、u1 の設定の追加の一覧が欠けている、の 3 点が、コード生成の計画と数値に直接響くため、NOT-READY とする。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
