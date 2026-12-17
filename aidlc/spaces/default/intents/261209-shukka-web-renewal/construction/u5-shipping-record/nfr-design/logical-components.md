# 論理的な部品の一覧 — u5-shipping-record

元になった資料: 同じ `nfr-design/` の 5 つの設計（`security-design.md`・`performance-design.md`・`scalability-design.md`・`reliability-design.md`・`observability-design.md`）、`tech-stack-decisions.md`（T34〜T40）、`contract-summary.md`（C3・C4・C5・C7・C9・C10）、u4 の `logical-components.md`。

NFR の設計が、どの部品のどこに効くかの一覧。コードの置き場所（サーバー側 `src/server/slip/`、画面 `src/web/slip/`、テスト `tests/u5/`）は、コード生成の計画の元になる。クラウドの部品は使わない。

## 1. 部品の一覧

| 部品 | 置き場所 | 役割 | 効く設計 | 失敗の範囲 |
|---|---|---|---|---|
| slipRoutes | サーバー `slip/routes.ts` | 5 つの操作（C8 `/api/slips`）を、u1 の `RouteDef`（`auth: 'required'`・本文のスキーマ・`bodyLimit`）で登録する。`SLIP_OPERATIONS`（操作の一覧） | 安全 §1・§2 | 1 つの要求 |
| schemas | サーバー `slip/schemas.ts` | 本文・宛先のスキーマ（Zod）。日付・時刻・製造量の形 | 安全 §2 | 1 つの要求 |
| validateSlipInput | サーバー `slip/validateSlipInput.ts` | 欄ごとの業務の検査をすべて集める（BR40.2）。10 進は `DecimalCodec` | 安全 §2、信頼性 §2 | 1 つの要求 |
| slipTarget | サーバー `slip/slipTarget.ts` | 宛先（出荷日・出荷No・枝番・伝票No）の形の検査 | 安全 §2 | 1 つの要求 |
| slipService | サーバー `slip/slipService.ts` | 登録・修正・削除（BR40〜BR43）。書き込みの型（reliability §1）。`hooks`（`afterChecks`・`beforeInsert`） | 信頼性 §1 | 1 つの要求（取引は取り消される） |
| slipTransaction | サーバー `slip/slipTransaction.ts` | `slipWriteTransaction`。一意・主キーの違反（戻り値の `duplicate`）と外部キーの違反（`sqliteCode`）を conflict にする小さな包み | 拡張性 §3 | 1 つの要求 |
| numbering | サーバー `slip/numbering.ts` | 伝票No・当日伝票累計台数の採番（BR41.1・BR41.2）。取引の中の `MAX` | 信頼性 §1、拡張性 §2 | 同上 |
| slipStore | サーバー `slip/slipStore.ts` | slips の SQL（固定の文・プレースホルダー。準備した文の使い回し。行値の `IN`〔u4 から複製した小さな入れ物 `KeyTupleQuery` を `slip/keyTupleQuery.ts` に置く〕） | 安全 §3、性能 §1・§3 | 1 つの要求 |
| slipReference（C5） | サーバー `slip/reference.ts` | getSlip・listSlipsByDate・listSlipDates・findSlips・listSlipsOfPlan（読み出しだけ。まとめて読む）。画面の一覧は、u3 の C3 で名前を足す | 性能 §1・§2 | 呼ぶ側の要求 |
| SlipUsagePort（C7） | サーバー `slip/usagePort.ts` | u5 自身の口。u6 の見張りの登録・`usage`・`registrants`。件数の足し合わせ | 信頼性 §4 | 1 つの要求 |
| slipGuard | サーバー `slip/guards.ts` | u4 の口に登録する見張り `PlanUsageGuard`（`countUsages`・`countMany`）。`registerSlipGuards` | 性能 §3、信頼性 §4 | 1 つの要求 |
| slipKey | サーバー `slip/slipKey.ts` | `formatSlipKey`・`parseSlipKey`。u6 が使う | 信頼性 §4 | なし（純粋な関数） |
| slipPortCheck | サーバー `slip/portCheck.ts` | 起動のときの、u5 の口の登録の確認（`SLIP_PORT_EXPECTED = ['u6']`・`SlipPortCheckError`・`verifySlipPortRegistrations`） | 信頼性 §4、観測 §3 | 起動（失敗で止める） |
| module / index | サーバー `slip/module.ts`・`slip/index.ts` | `createSlipModule`（`SlipModule` = `{ slips, reference, port, guard }`）・`SLIP_UNIT`・公開の入口 | 信頼性 §4 | 起動 |
| operationLog | サーバー `slip/operationLog.ts` | 書き込みの記録（`slip.write`。操作・キー・結果・時間） | 観測 §1・§2 | 記録が出ないだけ。操作は続く |
| limits | サーバー `slip/limits.ts` | `SLIP_BODY_LIMIT_BYTES`（64KB）・`MAX_KEY_LOG_LENGTH` | 安全 §2 | なし |
| schema（拡張） | サーバー `db/schema.ts`（u1・u3・u4 の拡張） | slips の表・制約（冪等。予定の表のあと） | 信頼性 §3、拡張性 §1 | 起動（失敗で止める） |
| 組み立ての変更 | サーバー `main.ts`・`app.ts`・`logger.ts`、`eslint.config.js`、`vitest.config.ts`、u4 の `plan/index.ts` | `SLIP_UNIT` を一覧に・`AppDeps.slip`・`REDACT_PATHS` の 3 名・ESLint の 4 種類（禁止の区画 2 つ・テストの node/browser の区画。security §3）・vitest の 3 か所・u4 の入口への再公開（`localToday`・`Today`・`digitsToInt`・`isValidShipDate`・`formatNumbers`・`mergeCounts`。export の追加だけ） | 信頼性 §4・§6、安全 §3・§4 | 起動 |
| 出荷実績の画面 | 画面 `web/slip/` | S-3。u1 の共通の枠と、u3・u4 の共通の部品を使えるものは使う。`React.lazy` で分ける。表とカードの切り替え | 性能 §5 | 画面（API は別） |
| テスト | `tests/u5/server`・`tests/u5/web`・`tests/u5/timing`・`tests/u5/support` | u4 の `harness`・`explain`・`queryCounter`・`testGuard` と同じ作りの支えと、各設計の確かめ方 | 各設計 | なし |

## 2. 依存の向き

```mermaid
flowchart LR
  routes[slipRoutes] --> svc[slipService]
  svc --> num[numbering]
  svc --> store[slipStore]
  svc --> val[validateSlipInput]
  svc --> tx[slipTransaction]
  svc --> pref[u4: PlanReference C4]
  svc --> port[SlipUsagePort]
  svc --> oplog[operationLog]
  ref[slipReference C5] --> store
  ref --> mref[u3: MasterReference C3]
  guard[slipGuard] --> store
  guard -.登録.-> u4port[u4: PlanUsagePort]
  port -.登録.-> u6[u6 の見張り]
  store --> db[(SQLite: 1 つの接続)]
```

- サービスは、権限を確認しない（操作の定義の `auth` だけが確認する）。
- u5 は、u3 の公開の入口（`src/server/master/index.ts`）と、u4 の公開の入口（`src/server/plan/index.ts`）と、u1 の `db/*` だけを使う。入口に出ていない u4 の部品は、u4 の入口へ再公開する（export の追加だけ。reliability §4）。u3 の入口は変えず、`isAtMost`・`isPositive` の代わりに u1 の `decimalCompare`・`isPositiveDecimal` を使う。行値 `IN` の入れ物（`KeyTupleQuery`）は、u5 に小さく複製する（performance §3）。u3・u4 から u5 へは依存しない（C7）。u6 から u5 へは、C5 の参照と、口への登録の 2 つだけ。
- u2（`src/calc`）は使わない。

## 3. 失敗の範囲と影響（blast radius）

- 失敗の単位は 2 つ: ①1 つの要求（業務上の失敗は Result、想定外は unexpected。取引は取り消され、何も変わらない）、②プロセス全体（起動の失敗: 表の準備・見張りの確認）。
- u5 の失敗が影響する先: u4（見張りが例外になると、予定・契約・配合の削除が unexpected になり、何も削除されない。安全側）、u6（伝票の参照が失敗すると、バッチの登録の「伝票」が出ない）、u7（帳票の対象が読めない）。どれも、読み出しの失敗として、呼ぶ側の画面で扱う。
- u6 の見張りの失敗で、u5 の削除は unexpected になり、何も削除されない（安全側に倒れる）。

## 4. 外部への依存

なし（クラウドの部品・外部のサービスは使わない）。

## Sources

- 同じ `nfr-design/` の 5 つの設計。`tech-stack-decisions.md`。u4 の `logical-components.md`。

## Assumptions & Open Questions

- ファイルの分け方・名前は、コード生成の計画で、行数（800 行以内）を見て調整する。[assumption]
