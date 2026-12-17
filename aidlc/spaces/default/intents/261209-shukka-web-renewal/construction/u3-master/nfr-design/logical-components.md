# 論理的な部品の一覧 — u3-master

元になった資料: 同じ `nfr-design/` の 5 つの設計（`security-design.md`・`performance-design.md`・`scalability-design.md`・`reliability-design.md`・`observability-design.md`）、`tech-stack-decisions.md`（T21〜T26）、`contract-summary.md`（C3・C7・C9・C10）、u1 の `logical-components.md`。

ここは、NFR の設計が、どの部品のどこに効くかの一覧。コードの置き場所（サーバー側 `src/server/master/`、画面 `src/web/master/`、共通の部品 `src/server/db/decimalCodec.ts`）は、コード生成の計画の元になる。クラウドの部品は使わない（自分の PC で、1 つのプロセス）。

## 1. 部品の一覧

| 部品 | 置き場所 | 役割 | 効く設計 | 失敗の範囲 |
|---|---|---|---|---|
| masterRoutes | サーバー `master/routes.ts` | 19 の操作（C8）を、u1 の `RouteDef`（`auth`・本文のスキーマ）で登録する | 安全 §1・§4 | 1 つの要求 |
| schemas | サーバー `master/schemas.ts` | 操作ごとの本文のスキーマ（Zod）。桁・文字数・文字の種類 | 安全 §2 | 1 つの要求 |
| contractService | サーバー `master/contractService.ts` | 契約の登録・修正・削除（BR11.x）。書き込みの型（reliability §1） | 信頼性 §1 | 1 つの要求（取引は取り消される） |
| mixService | サーバー `master/mixService.ts` | 配合の登録・修正・削除（BR12.x）。反映の一致の検査（BR12.4） | 信頼性 §1・§2 | 同上 |
| reflectService | サーバー `master/reflectService.ts` | 反映の操作（BR13.1）。ビンのマスタから区分・小数桁を読み、u2 を呼ぶ | 信頼性 §2、性能 §2 | 1 つの要求 |
| binService | サーバー `master/binService.ts` | 計量ビンの登録・修正・削除（BR14.x）。警告（BR14.5） | 信頼性 §1 | 同上 |
| settingsService | サーバー `master/settingsService.ts` | 会社名・工場名、基準・差の桁（BR15.x）。未設定の初期値 | 信頼性 §1 | 同上 |
| contractStore・mixStore・binStore・settingsStore | サーバー `master/*Store.ts` | 表ごとの SQL（固定の文・プレースホルダー）。準備した文の使い回し | 安全 §2、性能 §1 | 1 つの要求 |
| masterReference（C3） | サーバー `master/reference.ts` | getContract・getMix・listBins・getBins・getCompanySetting・getReportCriteria・getMixesAndContracts（読み出しだけ） | 性能 §1 | 呼ぶ側の要求 |
| DeletionGuardPort（C7） | サーバー `master/deletionGuard.ts` | 見張りの登録（register）・使用状況（usage）・削除の確認（checkDelete）。種類ごとの件数の足し合わせ・優先度の並べ替え。自分の「配合表」の数えを持つ | 信頼性 §1・§4 | 呼ぶ側の要求 |
| guardCheck | サーバー `master/guardCheck.ts` | 起動のときの、見張りの登録の確認（期待する登録者の表と、組み込みのユニットの一覧） | 信頼性 §4、観測 §3 | 起動（失敗で止める） |
| operationLog | サーバー `master/operationLog.ts` | 書き込みの記録（操作の名前・キー・結果・時間）。`safeError` | 観測 §1・§2 | 記録が出ないだけ。操作は続く |
| DecimalCodec | サーバー `db/decimalCodec.ts`（共通） | 10 進の文字の検査・先頭の 0 の直し・数値の比較。number を通さない | 信頼性 §2 | 1 つの要求 |
| schema（拡張） | サーバー `db/schema.ts`（u1 の拡張） | u3 の 6 つの表と索引の作成（冪等） | 信頼性 §4 | 起動（失敗で止める） |
| マスタの 4 画面 | 画面 `web/master/` | S-6a 契約・S-6b 配合・S-6c ビン・S-6d 会社名と工場名。u1 の共通の枠を使う。`React.lazy` で分ける | 性能 §4 | 画面（API は別） |

## 2. 依存の向き

```mermaid
flowchart LR
  routes[masterRoutes] --> svc[各サービス]
  svc --> store[各ストア]
  svc --> codec[DecimalCodec]
  svc --> guard[DeletionGuardPort]
  svc --> reflect[reflectService]
  reflect --> calc[u2: src/calc]
  svc --> oplog[operationLog]
  ref[masterReference] --> store
  guard -.登録.-> u4u6[u4・u6 の見張り]
  store --> db[(SQLite: 1 つの接続)]
  guard --> db
```

- サービスは、権限を確認しない（操作の定義の `auth` だけが確認する。安全 設計の方針）。
- u2（`src/calc`）は、`reflectService` からだけ呼ぶ（u2 の import の隔離の規則に合う入口 `src/calc/index.ts`）。
- u4・u6 は、`DeletionGuardPort.register` で登録する。u3 から u4・u6 へは依存しない（C7）。

## 3. 失敗の範囲と影響（blast radius）

- 失敗の単位は 2 つ: ①1 つの要求（業務上の失敗は Result、想定外は unexpected。取引は取り消され、何も変わらない）、②プロセス全体（起動の失敗: 表の作成・見張りの確認）。
- 部品間は、同じプロセスの中の関数の呼び出し。ネットワーク越しの呼び出し・再試行・サーキットブレーカーは要らない。

## 4. 共有の資源

| 資源 | 共有する相手 | 扱い |
|---|---|---|
| データベースの接続（1 つ） | u1・u3（・u4〜u6） | 書き込みは `runWriteTransaction` の 1 つの取引。見張りも、同じ接続・同じ取引の中で数える |
| 見張りの登録の一覧（メモリ） | u3 の口と、u4・u6 | 起動のときに登録し、あとは読むだけ |
| DecimalCodec | u3・u4〜u6（10 進を保存する側） | 共通の部品として、u3 が最初に作る |
| 記録（logger） | 全ユニット | u1 の 1 つの記録。伏せる設定に、u3 の項目の名前を足す |

## 5. 呼び出す側（C3・C7）

| 呼ぶ側 | 使うもの |
|---|---|
| u4（出荷予定） | getContract・getMix・listBins・getBins（存在の確認）。起動のとき、Contract・Mix・Bin の見張りを登録する |
| u6（動荷重） | getBins。起動のとき、Bin の見張りを登録する |
| u7（帳票） | getMixesAndContracts・getBins・getCompanySetting・getReportCriteria |
| u8（取り込み） | 表の形（C9。T21・T22）に、アプリを止めて取り込む |

## 要件との対応

| 要件 | 部品 |
|---|---|
| NFR8.24・NFR8.25・NFR8.26・NFR8.28 | masterRoutes・schemas |
| NFR8.27・NFR8.29 | 各ストア・ErrorMapper（u1）・画面（`dangerouslySetInnerHTML` の禁止） |
| NFR8.30・NFR8.31・NFR8.32・NFR8.33・NFR8.34 | operationLog・伏せる設定・guardCheck |
| NFR5.3・NFR6.4 | テストと `npm run check`（部品ではなく、進め方） |
| NFR1.7・NFR1.8 | DecimalCodec・reflectService・各ストア |
| NFR2.2・NFR2.3・NFR7.12・NFR7.19 | schema（一意の制約）・各サービス・1 つの接続 |
| NFR7.13〜NFR7.18 | 各サービスの書き込みの型・guardCheck・schema |
| NFR9.2〜NFR9.5・NFR3.6・NFR4.3 | 各ストア・masterReference・reflectService・マスタの 4 画面 |

## Assumptions & Open Questions

- ファイルの分け方（サービス・ストアの単位）は、コード生成で、行数と責任の大きさに合わせて見直してよい。依存の向き（上の図）は、変えない。[assumption]
- DecimalCodec は、u3 が最初に作る共通の部品で、u1 の決まり（T14）に従う。u4〜u6 が使うときは、u3 の公開の入口から使う。[assumption]
