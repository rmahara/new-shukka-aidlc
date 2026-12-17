# Units Generation — 質問

この段階では、前の段階で決めた 9 つの部品（Identity、MasterData、Settings、ShippingPlan、ShippingRecord、DynamicLoad、ReportCalculation、Reporting、WebInterface）を、「作る単位（ユニット）」にまとめます。ここで決めるのは、まとめ方と、ユニットどうしの依存の関係（どれがどれを必要とするか）だけです。作る順番は、次の Delivery Planning で決めます。

ユニットの案を、先に示します（案 A の場合）。

| ユニット | 含む部品 | 種類 |
|---|---|---|
| u1-foundation | Identity、WebInterface の共通部分（ログイン・メニュー・共通の枠・入力の動き） | service |
| u2-calculation | ReportCalculation | library |
| u3-master | MasterData、Settings と、その画面 | service |
| u4-shipping-plan | ShippingPlan と、その画面 | service |
| u5-shipping-record | ShippingRecord と、その画面 | service |
| u6-dynamic-load | DynamicLoad と、その画面 | service |
| u7-reporting | Reporting と、帳票の画面（単位量計量印字記録・納入書） | service |
| u8-dev-tools | 初期データの取り込みと、旧システムとの突き合わせ | packaging |

## Q1. [設計担当] ユニットは、どのくらいの大きさにしますか？

- A. 8 つ（上の表）。部品のまとまりごとに、画面もそのユニットに入れる（1 つが小さく、1 つ終えるごとに動かして確かめやすい）
- B. 5 つ。基盤＋計算、マスタ＋設定、出荷（予定・実績・動荷重）、帳票、開発用の道具（1 つが大きいが、ユニット間の取り決めは少ない）
- C. Not yet defined（まだ決まっていない）
- X. Other (please specify)

[Answer]: A

## Q2. [設計担当] システムは、どんな形で動かしますか？（デプロイの形）

画面とサーバーを、1 つのアプリにするか、別々にするかです。使う言語・製品は、あとの設計の段階で決めます。前の段階で、番号の振り方（最大＋1）は、同じデータベースを使う前提が強いと書きました。

- A. 1 つのアプリ（画面も業務の規則も、1 つのプログラムで動かす。データベースは 1 つ）。自分の PC で動かす前提に合い、番号の重複を防ぎやすい
- B. 画面（ブラウザ側）と、サーバー側を、別々に作る（データベースは 1 つ）。分ければ、あとで差し替えやすいが、作る単位が増える
- C. Not yet defined（まだ決まっていない）
- X. Other (please specify)

[Answer]: A

## Q3. [設計担当] 画面は、どのユニットが作りますか？

- A. 画面は、それぞれの業務のユニットが作る（出荷予定の画面は u4、帳票の画面は u7 など）。共通の枠（ログイン・メニュー・Enter の動きなど）だけ、u1 が作る
- B. 画面は、すべて 1 つの「画面」のユニットが作る（見た目の統一はしやすいが、業務のユニットを終えても、画面がなく、動かして確かめにくい）
- C. Not yet defined（まだ決まっていない）
- X. Other (please specify)

[Answer]: A

## Consolidated Summary Confirmation

- ユニットの大きさ: 8 つ（u1-foundation、u2-calculation、u3-master、u4-shipping-plan、u5-shipping-record、u6-dynamic-load、u7-reporting、u8-dev-tools）。種類は、u2 が library、u8 が packaging、ほかは service (Q1: A)
- 動かし方: 1 つのアプリ（画面も業務の規則も 1 つのプログラム、データベースは 1 つ）。自分の PC で動かす (Q2: A)
- 画面: 業務のユニットがそれぞれ作る。共通の枠（ログイン・メニュー・Enter の動き・メッセージ欄・確認の枠）だけ u1 が作る (Q3: A)
- ユニットの依存は、部品の依存（`components.md`）に従う。作る順番は、次の Delivery Planning で決める
- 上記以外は、前の段階の資料のとおり

- Looks correct
- Request changes

[Answer]: Looks correct
