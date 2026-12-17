# Feasibility & Constraints — 質問

前のステージの `intent-statement.md`（意図のまとめ）をもとに、刷新を進める上での制約や連携先を確認します。

複数選べる質問は「(複数選択可)」と書いてあります。選択肢に合うものがなければ X で自由に書いてください。

## Q1. [業務担当] 現在の出荷管理アプリは、ほかの機器やシステムとつながっていますか？(複数選択可)

連携があると、Web に移すときの作りと確認項目が変わります。

- A. 計量器・印字機などの機器とつながっている
- B. 他の基幹システム（販売・会計など）とデータをやり取りしている
- C. 単独で動いていて、連携はない
- D. Not yet defined（まだ確認できていない）
- X. Other (please specify)

[Answer]: C

## Q2. [業務担当] 刷新の過程で扱うデータに、実在の取引先名や単価などの業務データは含まれますか？

作業内容は GitHub の公開リポジトリ（new-shukka-aidlc）に置かれるため、公開してよい内容かどうかに関わります。

- A. 含まれない（サンプルデータだけを使う）
- B. 含まれる可能性がある（公開前に確認や置き換えが必要）
- C. 含まれる（非公開にする必要がある）
- D. Not yet defined（まだ確認できていない）
- X. Other (please specify)

[Answer]: A

## Q3. [業務担当] 刷新の期限や、かけられる時間に決まりはありますか？

- A. 決まりはない（検証が目的なので、納得できるまで進める）
- B. 数週間以内を目安にしている
- C. 特定の日までに見せたいものがある
- D. Not yet defined（まだ決まっていない）
- X. Other (please specify)

[Answer]: A

## Q4. [業務担当] 新しい Web システムは、最終的にどこで動かす想定ですか？

動かす場所によって、守るべき条件（アクセス制限など）が変わります。

- A. 自分の PC の中だけ（検証用）
- B. 社内のネットワーク内
- C. インターネットに公開する
- D. Not yet defined（まだ決まっていない）
- X. Other (please specify)

[Answer]: A

## Q5. [業務担当] 進める上で、ほかの仕事との兼ね合いや、変更できない時期などの制約はありますか？

- A. 特にない
- B. 他の仕事と並行で、使える時間が限られる
- C. 変更を控える時期（繁忙期・システム停止の禁止期間など）がある
- D. Not applicable（制約を確認する相手がいない）
- X. Other (please specify)

[Answer]: A

## Q6. [開発者] Web システムを作る上で、普段使い慣れている開発言語はどれですか？(複数選択可)

使い慣れた技術だと、検証の負担が小さくなります。ここでは決めずに、経験の範囲を確認するだけです。

- A. C#（.NET）
- B. TypeScript / JavaScript
- C. Python
- D. Not yet defined（特にこだわりはない／AI に任せたい）
- X. Other (please specify)

[Answer]: B

## Consolidated Summary Confirmation

- 連携: 旧アプリは他の機器・システムとつながっていない (Q1: C)
- データ: 実在の取引先名・単価などの業務データは含まれない。サンプルデータだけを使う (Q2: A)
- 期限: 決まりはない (Q3: A)
- 動かす場所: 自分の PC の中だけ (Q4: A)
- 他の制約: 特にない (Q5: A)
- 使い慣れた開発言語: TypeScript / JavaScript (Q6: B)

- Looks correct
- Request changes

[Answer]: Looks correct
