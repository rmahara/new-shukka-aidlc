# 論理的な部品の一覧 — u4-shipping-plan

元になった資料: 同じ `nfr-design/` の 5 つの設計（`security-design.md`・`performance-design.md`・`scalability-design.md`・`reliability-design.md`・`observability-design.md`）、`tech-stack-decisions.md`（T27〜T33）、`contract-summary.md`（C3・C4・C7・C9・C10）、u3 の `logical-components.md`。

NFR の設計が、どの部品のどこに効くかの一覧。コードの置き場所（サーバー側 `src/server/plan/`、画面 `src/web/plan/`）は、コード生成の計画の元になる。クラウドの部品は使わない。

## 1. 部品の一覧

| 部品 | 置き場所 | 役割 | 効く設計 | 失敗の範囲 |
|---|---|---|---|---|
| planRoutes | サーバー `plan/routes.ts` | 5 つの操作（C8 `/api/plans`）を、u1 の `RouteDef`（`auth: 'required'`・本文のスキーマ・`bodyLimit`）で登録する | 安全 §1・§2 | 1 つの要求 |
| schemas | サーバー `plan/schemas.ts` | 本文・宛先のスキーマ（Zod）。日付・時刻・数量の形 | 安全 §2 | 1 つの要求 |
| validatePlanInput | サーバー `plan/validatePlanInput.ts` | 欄ごとの業務の検査をすべて集める（BR30.2）。10 進は `DecimalCodec` | 安全 §2、信頼性 §2 | 1 つの要求 |
| planService | サーバー `plan/planService.ts` | 登録・修正・削除（BR30〜BR34）。書き込みの型（reliability §1） | 信頼性 §1 | 1 つの要求（取引は取り消される） |
| numbering | サーバー `plan/numbering.ts` | 出荷No・枝番の採番（BR31.1・BR31.2）。取引の中の `MIN`・`MAX` | 信頼性 §1、拡張性 §2 | 同上 |
| planStore | サーバー `plan/planStore.ts` | plans・instruction_values の SQL（固定の文・プレースホルダー。準備した文の使い回し） | 安全 §3、性能 §1 | 1 つの要求 |
| planReference（C4） | サーバー `plan/reference.ts` | getPlan・listPlansByDate・listPlanDates・getPlans（読み出しだけ。まとめて読む） | 性能 §2 | 呼ぶ側の要求 |
| PlanUsagePort（C7） | サーバー `plan/usagePort.ts` | 予定の使用状況の口。見張りの登録・`usage`・`usageMany`。件数の足し合わせ | 信頼性 §4 | 1 つの要求 |
| planGuards | サーバー `plan/guards.ts` | u3 の口に登録する見張り（契約・配合・ビン）。予定の件数と、口で数えた伝票の件数 | 性能 §3、信頼性 §4 | 1 つの要求 |
| planKey | サーバー `plan/planKey.ts` | `formatPlanKey`・`parsePlanKey`。u5 が使う | 信頼性 §4 | なし（純粋な関数） |
| planPortCheck | サーバー `plan/portCheck.ts` | 起動のときの、u4 の口の登録の確認（期待する登録者 `u5`） | 信頼性 §4、観測 §3 | 起動（失敗で止める） |
| operationLog | サーバー `plan/operationLog.ts` | 書き込みの記録（操作・キー・結果・時間） | 観測 §1・§2 | 記録が出ないだけ。操作は続く |
| schema（拡張） | サーバー `db/schema.ts`（u1・u3 の拡張） | plans・instruction_values の表・索引・制約（冪等） | 信頼性 §3、拡張性 §1 | 起動（失敗で止める） |
| 出荷予定の画面 | 画面 `web/plan/` | S-2。u1 の共通の枠と、u3 の共通の部品を使えるものは使う。`React.lazy` で分ける。表とカードの切り替え | 性能 §5 | 画面（API は別） |

## 2. 依存の向き

```mermaid
flowchart LR
  routes[planRoutes] --> svc[planService]
  svc --> num[numbering]
  svc --> store[planStore]
  svc --> val[validatePlanInput]
  svc --> mref[u3: MasterReference C3]
  svc --> port[PlanUsagePort]
  svc --> oplog[operationLog]
  ref[planReference C4] --> store
  guards[planGuards] --> store
  guards --> port
  guards -.登録.-> u3port[u3: DeletionGuardPort]
  port -.登録.-> u5[u5 の見張り]
  store --> db[(SQLite: 1 つの接続)]
```

- サービスは、権限を確認しない（操作の定義の `auth` だけが確認する）。
- u4 は、u3 の公開の入口（`src/server/master/index.ts`）だけを使う。u3 から u4 へは依存しない（C7）。u5 から u4 へは、C4 の参照と、口への登録の 2 つだけ。
- u2（`src/calc`）は使わない。

## 3. 失敗の範囲と影響（blast radius）

- 失敗の単位は 2 つ: ①1 つの要求（業務上の失敗は Result、想定外は unexpected。取引は取り消され、何も変わらない）、②プロセス全体（起動の失敗: 表の準備・見張りの確認）。
- u4 の失敗が影響する先: u5（予定の参照が失敗すると、伝票の登録の「予定」の選択肢が出ない）、u7（帳票の対象が読めない）。どちらも、読み出しの失敗として、呼ぶ側の画面で扱う。
- u3 の削除の見張りが u4 の見張りの失敗で例外になったとき、u3 の削除は unexpected になり、何も削除されない（安全側に倒れる）。

## 4. 外部への依存

なし（クラウドの部品・外部のサービスは使わない）。

## Sources

- 同じ `nfr-design/` の 5 つの設計。`tech-stack-decisions.md`。u3 の `logical-components.md`。

## Assumptions & Open Questions

- ファイルの分け方は、コード生成の計画で、行数（800 行以内）を見て調整する。[assumption]
