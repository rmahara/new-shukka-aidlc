# ユニットの依存の関係 — 出荷処理の Web システム刷新

元になった資料: `unit-of-work.md`、`components.md`（部品の依存）、`decisions.md`（ADR-004・ADR-007・ADR-008）、`units-generation-questions.md`。

このファイルは、「どれがどれを必要とするか」だけを書く。作る順番や重要な経路は、書かない。（Delivery Planning で決める）

## 依存の図

```mermaid
graph TD
  u3-master --> u1-foundation
  u3-master --> u2-calculation
  u4-shipping-plan --> u1-foundation
  u4-shipping-plan --> u3-master
  u5-shipping-record --> u1-foundation
  u5-shipping-record --> u4-shipping-plan
  u6-dynamic-load --> u1-foundation
  u6-dynamic-load --> u3-master
  u6-dynamic-load --> u5-shipping-record
  u7-reporting --> u1-foundation
  u7-reporting --> u2-calculation
  u7-reporting --> u3-master
  u7-reporting --> u4-shipping-plan
  u7-reporting --> u5-shipping-record
  u7-reporting --> u6-dynamic-load
  u8-dev-tools --> u2-calculation
  u8-dev-tools --> u3-master
  u8-dev-tools --> u4-shipping-plan
  u8-dev-tools --> u5-shipping-record
  u8-dev-tools --> u6-dynamic-load
  u8-dev-tools --> u7-reporting
```

矢印は「必要とする」向き（A → B は、A が B を必要とする）。循環はない。

## 依存の機械が読む形

```yaml
units:
  - name: u1-foundation
    kind: service
    depends_on: []
  - name: u2-calculation
    kind: library
    depends_on: []
  - name: u3-master
    kind: service
    depends_on: [u1-foundation, u2-calculation]
  - name: u4-shipping-plan
    kind: service
    depends_on: [u1-foundation, u3-master]
  - name: u5-shipping-record
    kind: service
    depends_on: [u1-foundation, u4-shipping-plan]
  - name: u6-dynamic-load
    kind: service
    depends_on: [u1-foundation, u3-master, u5-shipping-record]
  - name: u7-reporting
    kind: service
    depends_on: [u1-foundation, u2-calculation, u3-master, u4-shipping-plan, u5-shipping-record, u6-dynamic-load]
  - name: u8-dev-tools
    kind: packaging
    depends_on: [u2-calculation, u3-master, u4-shipping-plan, u5-shipping-record, u6-dynamic-load, u7-reporting]
```

## 依存の理由

| ユニット | 必要とするもの | 理由 |
|---|---|---|
| u3-master | u1-foundation | 管理者だけが変更できる判定（Identity）と、共通の枠・画面の部品 |
| u3-master | u2-calculation | 配合表単位量への反映の計算 |
| u4-shipping-plan | u1-foundation、u3-master | 共通の枠。予定の契約・配合・ビンが存在するかの確認 |
| u5-shipping-record | u1-foundation、u4-shipping-plan | 共通の枠。伝票の元になる予定の参照 |
| u6-dynamic-load | u1-foundation、u3-master、u5-shipping-record | 共通の枠。計量ビン（区分・小数桁）の参照。バッチの元になる伝票の参照 |
| u7-reporting | u1・u2・u3・u4・u5・u6 | 共通の枠。数値の計算。配合・ビン・設定の読み出し。予定・伝票・バッチの読み出し |
| u8-dev-tools | u2〜u7 | 取り込み先のデータの形（u3〜u6）と、突き合わせの対象（帳票の数値：u2・u7） |

## 結びつきの点（統合の点）

| 点 | 内容 | 持ち主 | 使う側 |
|---|---|---|---|
| 管理者かの判定 | 現在の利用者の権限を答える | u1 | u3 |
| 配合表単位量への反映の計算 | 比率と単位量から配合表単位量を作る | u2 | u3 |
| 契約・配合・ビンの参照 | 存在の確認と読み出し | u3 | u4、u6、u7 |
| 予定の参照 | 予定の存在確認と読み出し | u4 | u5、u7 |
| 伝票の参照 | 伝票の存在確認と読み出し | u5 | u6、u7 |
| バッチの読み出し | バッチと明細 | u6 | u7 |
| 設定の読み出し | 会社名・工場名・基準・差の桁 | u3 | u7 |
| 数値の計算 | 順算・逆算・判定・納入書の計算項目 | u2 | u7 |
| 削除の見張り | 使用中の判定を、登録の仕組みで受け付ける | u3、u4、u5（受け付ける側） | u4、u5、u6（見張りを登録する側。ADR-007） |
| 共通のデータベース | 番号の振り方（最大＋1）を、同じ取引の中で行う | 全ユニット | 全ユニット |

- 削除の見張りは、依存の矢印を逆向きに足さない。見張りの登録の形（インターフェースの形）は、Contract Design で決める。
- 保存先は 1 つのデータベース（Q2: A）。表（テーブル）の持ち主は、`components.md` のエンティティの持ち主のとおり。

## 並行して作れる組み合わせ（依存のない組）

間に矢印（直接も、ほかを経由した道も）がないユニットは、同時に作れる。ただし、同時に作るとき、各ユニットは、自分のコードと、必要とするユニットと、いまのプロジェクトだけで、テストが通る必要がある。

- 同時に作れるのは、u1-foundation と u2-calculation だけ（どちらも、何も必要としない）。
- ほかは、u3 → u4 → u5 → u6 → u7 → u8 のように、前のユニットを必要とする道でつながっているため、同時には作れない。（u3 は u1・u2 の両方を必要とする）

作る順番と、人数に合わせた進め方は、Delivery Planning で決める。

## Assumptions & Open Questions

- 「同時に作れる」組み合わせは、ユニット間に矢印がないという意味だけで、実際の進め方（人数）は決めていない。[assumption]
- 削除の見張りの登録の形（インターフェースか、設定による登録か）は、Contract Design で決める。（ADR-007）[assumption]
- u7 が、u3・u4・u5・u6 を読む回数が多く、まとめて読む方法が必要になる可能性がある。[assumption]
