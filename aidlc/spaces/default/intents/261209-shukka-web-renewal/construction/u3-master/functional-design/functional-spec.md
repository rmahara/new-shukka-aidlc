# 機能の仕様 — u3-master

元になった資料: `unit-of-work.md`（U3）、`entities.md`・`rules.md`（このユニット）、`stories.md`（US1.2・US2.1〜US2.4）、`mockups.md`（S-6a〜S-6d）、`contract-summary.md`（C0・C1・C2・C3・C7・C8・C9・C10）、`legacy-investigation.md` §1.0〜§1.4・§2.4・§3.3。

## 実装するストーリーと、このユニットの範囲

- US1.2（マスタ・設定の権限の部分）、US2.1（契約）、US2.2（配合。反映の計算は u2）、US2.3（計量ビン）、US2.4（会社名・工場名）。
- 範囲: 契約・配合・計量ビン・会社名と工場名・合否判定基準と差の桁の、保存・検査・削除の拒否・参照。画面 S-6a〜S-6d。
- 範囲の外: 出荷のデータ（u4〜u6）、数値の計算そのもの（u2）、ログインと権限の判定そのもの（u1）、帳票の画面と、基準を使った表示（u7。合否判定基準の画面での見るだけの表示と、プレビューを押したときの保存の呼び出しは u7 の画面。保存の規則は u3 の BR15.3）。

## 操作（C8 の操作を、規則に合わせて整えたもの）

成功は 200、失敗は C0 の `Result`（invalid_input 400・unauthenticated 401・forbidden 403・not_found 404・duplicate／in_use／conflict 409）。書き込みは、すべて、管理者の確認（BR10.1）が先。

| 操作 | 内容 | 管理者だけ | 主な失敗 |
|---|---|---|---|
| `GET /api/contracts` | 契約の一覧（契約コード順） | いいえ | |
| `POST /api/contracts` | 契約の登録 | はい | invalid_input、duplicate |
| `PUT /api/contracts/{contractCode}` | 契約の修正（契約コードは変えない） | はい | invalid_input、not_found |
| `DELETE /api/contracts/{contractCode}` | 契約の削除 | はい | in_use、not_found |
| `GET /api/mixes` | 配合の一覧（ビン別の値を含む） | いいえ | |
| `POST /api/mixes` | 配合の登録（反映済みであること） | はい | invalid_input、duplicate、conflict |
| `PUT /api/mixes/{mixNumber}` | 配合の修正 | はい | invalid_input、conflict、in_use、not_found |
| `DELETE /api/mixes/{mixNumber}` | 配合の削除（ビン別の値と一緒に） | はい | in_use、not_found |
| `POST /api/mixes/reflect` | 配合表単位量への反映（保存しない） | はい | invalid_input |
| `GET /api/mixes/{mixNumber}/usage` | 配合の使用状況 | いいえ | not_found |
| `GET /api/bins` | 計量ビンの一覧（ビン番号順） | いいえ | |
| `POST /api/bins` | 計量ビンの登録 | はい | invalid_input、duplicate、conflict |
| `PUT /api/bins/{binNumber}` | 計量ビンの修正（成功に警告が付くことがある） | はい | invalid_input、duplicate、conflict、not_found |
| `DELETE /api/bins/{binNumber}` | 計量ビンの削除 | はい | in_use、not_found |
| `GET /api/bins/{binNumber}/usage` | 計量ビンの使用状況 | いいえ | not_found |
| `GET /api/settings/company` | 会社名・工場名 | いいえ | |
| `PUT /api/settings/company` | 会社名・工場名の変更 | はい | invalid_input |
| `GET /api/settings/report-criteria` | 合否判定基準・差の桁 | いいえ | |
| `PUT /api/settings/report-criteria` | 合否判定基準・差の桁の変更 | はい | invalid_input |

同じプログラムの中の呼び出し（C3）: getContract、getMix、listBins、getBins、getCompanySetting、getReportCriteria、getMixesAndContracts（BR16.1）。削除の見張りの口（C7）: register、usage、checkDelete（BR16.2）。

## ワークフロー

### W1 一覧を開く（S-6a〜S-6d 共通）

1. 画面を開くと、一覧を読む（読み込み中を出す）。0 件なら「登録がありません」、失敗なら「読み込めませんでした」と再読み込みを出す。
2. 一覧の行を選ぶと、入力欄に値を出し、識別子の欄（契約コード・配合番号・ビン番号）を変更できない状態にする（BR10.4）。「新規入力に戻す」で、欄を空にし、識別子の欄を入力できる状態に戻す。
3. 一般の利用者には、登録・変更・削除のボタンを、押せない状態で出す（BR10.1）。一覧と内容は見られる。

### W2 契約を登録・修正する（S-6a）

1. 欄を入れて「登録」を押す。画面は、欄の誤りを、その場で欄ごとに出す（BR10.3）。
2. 画面は確認を出す（登録は既定「はい」）。「はい」で、`POST`（新規入力の状態）か `PUT`（選んだ契約）を呼ぶ。
3. 管理者の確認 → 入力の検査（誤りはすべて集めて invalid_input）→ 重複の確認（新規のとき。duplicate）→ 保存（BR11.1）。
4. 成功なら「登録しました。」、一覧を読み直す。失敗なら、メッセージ欄と欄ごとに出し、入力済みの内容は消さない。

### W3 契約・配合・計量ビンを削除する

1. 一覧で選んで「削除」を押す。画面は確認を出す（既定は「いいえ」）。
2. 「はい」で `DELETE` を呼ぶ。サーバーは、管理者の確認 → 対象の確認（not_found）→ 使用状況の確認（見張りの口。BR16.2）→ 使用中なら in_use（件数と使っているものの種類つき。実績が先）→ 削除（BR11.2・BR12.3・BR14.4）。確認と削除は、同じ取引の中。
3. 成功なら「削除しました。」。in_use なら、「使われているため削除できません」を件数つきで知らせ、削除しない。

### W4 配合を登録・修正する（S-6b）

1. 配合番号・呼び方・容積割増などの見出しの値と、使用中のビンの一覧（ビンごとの、区分・ビン記号・材料名・比率・単位量・配合表単位量）が 1 画面にある。ビンの一覧は、使用中のビンをビン番号順に出す。比率と単位量は、使用中のすべてのビンで入力できる（Q1: A）。配合表単位量は、反映の結果を出す欄で、直接は入力できない。
2. 「配合表単位量に反映」を押す。画面は、`POST /api/mixes/reflect` を呼び、結果を、配合表単位量の欄に出す（BR13.1）。保存はしない。反映で変わる行が、表示中の配合表単位量とも、入力した単位量とも違うときは、画面が、変わる行（先頭 3 行。超えるときは「など」）を知らせて確認する（既定は「はい」）。
3. 比率の合計が 100 でないときは、「比率の合計が 100 になっていません」を、その区分に出し、配合表単位量は更新しない。
4. 「登録」を押す。画面が送る行は、ビン番号・比率・単位量・配合表単位量だけ（区分・小数桁・使用中かは、サーバーがビンのマスタから読む。BR13.2）。画面は、反映していないままの変更を、「配合表単位量に反映してから登録してください。」で止める（画面側の確認）。サーバーも、送られた値から反映をやり直して比べ、一致しなければ conflict にする（BR12.4。画面を通さない呼び出しも守る）。
5. 管理者の確認 → 入力の検査（見出し・ビン別の値）→ 重複（新規のとき）→ 反映の一致の確認 → 出荷実績がある配合で、登録済みの配合表単位量を空欄にしないかの確認（BR12.5）→ 保存（見出しとビン別の値を、1 つの取引で。使用を外したビンの行は消す。BR12.2）。

### W5 計量ビンを登録・修正する（S-6c）

1. 欄を入れて「登録」を押す。画面は、欄の誤りを、その場で欄ごとに出す。修正で、小数桁を減らすときは、画面が、使用状況（`GET /api/bins/{binNumber}/usage`）を読み、配合表単位量または動荷重で使われていれば、確認のダイアログの頭に警告を足し、既定を「いいえ」にする（BR14.5）。
2. 管理者の確認 → 入力の検査 → ビン記号・ビン番号の重複（BR14.2）→ 区分ごとの上限（BR14.3）→ 保存。成功に、小数桁を減らして使用中のビンを保存したことの警告が付くことがある（warnings）。
3. 成功なら「登録しました。」、一覧を読み直す。

### W6 会社名・工場名、基準・差の桁（S-6d と、帳票の条件の画面）

1. 会社名・工場名の画面を開くと、現在の値を出す（保存済みがなければ空）。管理者は、変更して「登録」。一般の利用者は、見るだけ（BR15.1・BR15.2）。
2. 合否判定基準と差の桁は、帳票の条件の画面（u7）が、`GET /api/settings/report-criteria` で読み、管理者の場合だけ「プレビュー」を押したときに `PUT` で保存する（BR15.3）。保存のあと、画面（u7）が帳票の中身を作る操作を呼ぶ。まだ保存されていないときは、すべて 0・差の桁 0 を返す（BR15.4）。

### W7 下流への参照（C3）

1. u4・u6・u7・u8 が、契約・配合・ビン・設定を、読み出しの呼び出しで読む（BR16.1）。u7 は、`getMixesAndContracts` で、配合と契約を、1 回でまとめて読む。
2. 削除・更新の前の確認で、u3 の口が、登録された見張りをすべて呼び、件数を足し合わせて答える（BR16.2）。

## 状態の移り変わり

マスタの画面（S-6a〜S-6c）の入力の状態:

```mermaid
stateDiagram-v2
  [*] --> 新規入力: 画面を開く／新規入力に戻す
  新規入力 --> 登録済みを選択中: 一覧の行を選ぶ
  登録済みを選択中 --> 新規入力: 新規入力に戻す／削除した
  新規入力 --> 新規入力: 登録した（一覧を読み直し、欄を空に戻す）
  登録済みを選択中 --> 登録済みを選択中: 修正した
```

配合の画面（S-6b）の反映の状態（画面が持つ。サーバーは、状態を持たず、BR12.4 で値から確かめる）:

```mermaid
stateDiagram-v2
  [*] --> 反映済み: 配合を開く／反映した
  反映済み --> 未反映: 比率・単位量・使用中のビンを変えた
  未反映 --> 反映済み: 「配合表単位量に反映」が成功した
  未反映 --> 未反映: 「登録」を押した（止める）
```

- 識別子（契約コード・配合番号・ビン番号）は、「登録済みを選択中」では変更できない（BR10.4）。
- 「登録」は、「未反映」のとき、「配合表単位量に反映してから登録してください。」で止める。

## 派生の図（`entities.md` が元）

```mermaid
erDiagram
  Contract {
    text contractCode PK
    text contractorName
    text siteName
  }
  Mix {
    text mixNumber PK
    text mixName
    decimal volumeSurcharge
  }
  MixBinLine {
    text mixNumber PK
    integer binNumber PK
    decimal ratio
    decimal unitQuantity
    decimal tableUnitQuantity
  }
  Bin {
    integer binNumber PK
    integer category
    text binSymbol
    integer decimalPlaces
    boolean isInUse
  }
  CompanySetting {
    text settingKey PK
    text companyName
    text factoryName
  }
  ReportCriteria {
    text settingKey PK
    integer differenceDigits
  }
  Mix ||--o{ MixBinLine : "ビン別の値"
  Bin ||--o{ MixBinLine : "使われる"
```

テキストでの説明: 配合（Mix）は、ビン別の値（MixBinLine）を持ち、ビン別の値は、計量ビン（Bin）を指す。契約（Contract）と、設定の 2 件（CompanySetting・ReportCriteria）は、ほかのエンティティを指さない。契約・配合・ビンを使う側（出荷予定・動荷重）は、u4・u6 が持つ。

## 規則の要約（`rules.md` が元）

| 規則 | 要点 |
|---|---|
| BR10.x | 管理者だけが変更・重複は大文字小文字を同一視・誤りをすべて集める・識別子は変えられない・全部成功か何も変えない・並び |
| BR11.x | 契約の検査・使用中の契約の削除の拒否 |
| BR12.x・BR13.x | 配合の検査と保存・使用中の配合の削除の拒否・反映していない配合の拒否・出荷実績がある配合の配合表単位量・反映の計算（u2）・ビン別の値の検査 |
| BR14.x | 計量ビンの検査・ビン記号の重複・区分ごとの上限・削除の拒否・小数桁を減らす警告・使用を外したビン |
| BR15.x | 会社名・工場名・基準・差の桁（管理者だけが保存。未設定は 0） |
| BR16.x | 下流への参照・使用状況の答え・起動時の見張りの確認 |

## 要件の抜けの確認

- FR1.1（契約）: BR11.1・11.2。FR1.2・FR1.3（配合・反映）: BR12.x・BR13.x。FR1.4（計量ビン）: BR14.x。FR1.5（会社名・工場名）: BR15.1・15.2。FR7.2（権限）: BR10.1・BR15.3。NFR1（10 進数）: 小数は文字で保存し、number に変えない（u1 の決定 T 項目と u2 の C2 に合わせる）。
- 配合表単位量の計算そのものは u2。u3 は、入力を u2 の形に写し、結果と problems をそのまま使う。
- 画面の項目の配置・Enter の動き・メッセージ欄・確認の枠は、u1 の共通の枠（C10）を使う。

## Sources

- [Q1] 単位量は、使用中のすべてのビンで入力できる（A）。[Q2] 基準が未設定のときは、すべて 0・差の桁 0（A）。
- `legacy-investigation.md` §1.0（共通の動き）、§1.2〜§1.4（画面と検査）、§2.1（表）、§2.4（設定）、§3.3（反映）、§5.1 Q2・Q3・Q8・Q11・Q14。
- `requirements.md` の FR1.1〜FR1.5、FR7.2、NFR1。`stories.md` の AC1.2.1〜AC1.2.5、AC2.1.1〜AC2.4.4。
- `components.md` の MasterData・Settings、`contract-summary.md` の C0〜C3・C7〜C10、`mockups.md` の S-6a〜S-6d。

## Assumptions & Open Questions

- 画面の案（S-6b）に「単位量は先頭のビンだけ」とあったのは、Q1 の答え（A）で、使用中のすべてのビンに改める。`mockups.md` は、この段階では更新しない。[assumption]
- 「反映で変わる行の確認」（先頭 3 行、超えると「など」）は、旧システムの動き（調査メモ §3.3 の 3）で、受け入れ条件には書かれていない。画面の動きとして、u3 の画面で行う。[assumption]
- 保存済みの合否判定基準の保存は、管理者の「プレビュー」から呼ばれる。一般の利用者の「プレビュー」は、保存を呼ばない（呼んでも forbidden）。画面（u7）が、管理者かどうかで切り替える。[assumption]
- u4・u6 がまだない間は、削除の見張りは、u3 の単体のテストで確かめる（BR16.3）。u4・u6 の登録と、取引の中での確認は、それぞれのユニットの作成で結合して確かめる。[assumption]
