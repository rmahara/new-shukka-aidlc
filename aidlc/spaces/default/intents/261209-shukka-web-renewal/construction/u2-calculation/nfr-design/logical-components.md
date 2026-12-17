# 論理的な部品の一覧 — u2-calculation

元になった資料: `security-design.md`（同じ `nfr-design/` 内）、`nfr-requirements/tech-stack-decisions.md`（T15〜T20）、`functional-design/functional-spec.md`（操作の一覧）。

u2 は、計算だけの部品で、1 つのプロセスの中の関数の集まり。クラウドの部品・ネットワーク・保存先は使わない。インフラの設計（次の段階）は、要らない見込み（u1 と同じ）。

## 1. 部品の一覧（`src/calc/` の中）

| 部品（ファイル） | 役割 | 効く設計 | 失敗の範囲 |
|---|---|---|---|
| `index.ts` | 公開の入り口。公開の操作（`reflectMixUnitQuantities`・`assignColumns`・`computeForward`・`judge`・`computeBackward`・`computeDeliveryNoteItems`・`formatDecimal`）と、型だけを出す | 安全 §7（入口以外を読ませない） | 呼び出し 1 回 |
| `decimalContext.ts` | 専用に複製した Decimal（精度 28、ROUND_HALF_UP）を、1 か所で作る | 安全 §1 | なし（定数） |
| `round.ts` | 丸めの関数。BR20.2 の表の場所だけが使う | 安全 §1 | 呼び出し 1 回 |
| `parseDecimal.ts` | 10 進の文字列の検査（書式・長さ・有効数字）と、Decimal への変換 | 安全 §3 | 呼び出し 1 回 |
| `validate.ts` | 操作に共通の検査（量の上限・書式・入力だけで決まる範囲と関係。BR20.4）。Problem をすべて集める（「最初の 1 件で止めない」）。操作の途中でしか決まらない検査は持たない | 安全 §3 | 呼び出し 1 回 |
| `formatDecimal.ts` | 公開の `formatDecimal(値, 桁)`（BR27.1。空欄は空の文字）と、内部の `serializeDecimal`（丸めない値用）。指数表記なし、−0 は 0 | 安全 §2 | 呼び出し 1 回 |
| `reflect.ts` | 配合の反映（BR21）。BR21.4（比率の合計 100）の検査は、BR21.1・BR21.3 の判断のあとに、ここで行い、Problem を集める | 安全 §3 | 呼び出し 1 回 |
| `columns.ts` | 列の割り当て（BR22） | 安全 §1 | 呼び出し 1 回 |
| `forward.ts` | 順算（BR23） | 安全 §1 | 呼び出し 1 回 |
| `judge.ts` | 判定（BR24） | 安全 §1 | 呼び出し 1 回 |
| `backward.ts` | 逆算（BR25） | 安全 §1 | 呼び出し 1 回 |
| `deliveryNote.ts` | 納入書の項目（BR26） | 安全 §1 | 呼び出し 1 回 |
| `types.ts` | 値の型（`entities.md` のとおり）。10 進の値は、文字列と null。桁・区分・ビン番号・台数などの整数の項目は、整数（number）で、計算には使わない | 安全 §1（T17） | なし（型だけ） |

ファイルの分け方は目安。コード生成の計画で、確定する。

## 2. 依存の向き

```
index.ts → { reflect, columns, forward, judge, backward, deliveryNote, formatDecimal }
{ reflect, columns, forward, judge, backward, deliveryNote } → { validate, parseDecimal, round, formatDecimal.ts（公開の formatDecimal と内部の serializeDecimal。納入書は公開の formatDecimal を使う）, decimalContext, types }
deliveryNote → columns        （納入書の項目は、列の割り当てを使う）
formatDecimal → round → decimalContext
validate → parseDecimal → decimalContext
```

- `validate` は、書式の検査だけを `parseDecimal` に頼み、検査を通った値の変換は、各操作が `parseDecimal` を通して行う。

- 逆向き（共通の部品から、操作のファイルへ）の依存を作らない。
- `src/calc/` の外（`src/server/`・`src/web/`・`src/shared/`）への依存は、ない（ESLint で禁止。T15）。

## 3. 失敗の範囲と影響（blast radius）

- 失敗の単位は、呼び出し 1 回だけ。誤った入力は、その呼び出しの結果（ok=false と problems）に閉じる。状態を持たないので、ほかの呼び出しには影響しない（NFR2.1）。
- 実装の誤りの例外は、上に出る。呼ぶ側のサーバーが、その 1 つの要求を unexpected にする（u1 の NFR7.8）。

## 4. 共有の資源

- なし。モジュールの変数を持たない。複製した Decimal の設定は、読み取り専用。

## 5. 呼ぶ側との関係

| 呼ぶ側 | 使う操作 | 渡し方 |
|---|---|---|
| u3（マスタ） | 配合の反映 | 文字列の 10 進と、null |
| u7（帳票） | 列の割り当て・順算・判定・逆算・納入書の項目・書き方 | 同上 |
| u8（突き合わせ） | u7 の操作を通して、全部 | 同上 |

## Sources

- `security-design.md`。`tech-stack-decisions.md` の T15〜T20。`functional-spec.md` の操作の一覧。

## Assumptions & Open Questions

- インフラの設計の段階は、新しい部品（サーバー・保存先）がないため、実施しない見込み。[assumption]
