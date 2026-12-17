# コード生成の計画 — u4-shipping-plan

## Summary

- Builds: 出荷予定（予定と出荷指示配合値）の、保存・検査・採番・重複の拒否・削除の拒否・下流への参照・削除の見張りの登録と、画面 S-2 出荷予定
- Touches: 新規は `src/server/plan/`、`src/web/plan/`、`tests/u4/`。u1・u3 への追加は、`src/server/db/schema.ts`（表と索引の追加）、`src/server/db/decimalCodec.ts`（`isPositiveDecimal`・`toFixedDecimalText`）、`src/server/app.ts`・`src/server/main.ts`（組み立て・起動の確認）、`src/server/logger.ts`（伏せる項目）、`src/server/master/guardCheck.ts`（`BUILT_IN_UNITS` に `u4`）、`src/web/App.tsx`・`menuItems.ts`（画面の経路。すでにあれば変更なし）、`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`tsconfig.web.json`
- Tests: 約 110 件（表・保存の層・規則・API・画面。Vitest）。全体で行 80% 以上を `npm run check` で確かめる

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u4`（`unit-test-instructions.md`）。

## 前提と、この計画が変えるもの

- 使う技術・書き方の規則は、`nfr-requirements/tech-stack-decisions.md`（T27〜T33）、`nfr-design/` の 5 つの設計と `logical-components.md` のとおり。依存の向きは `logical-components.md` §2 の図（逆向きなし）。u3 の作り（`createMasterModule`・`withOperationLog`・`StoreError`・`writeTransaction`・`reference.ts` の `IN` の分割）を手本にし、使えるものは使う。
- u1・u3 の設定・コードへの追加は、次の 8 点だけ（u1・u2・u3 のテストは、変えずに通ること）:
  1. `ensureSchema` に、u4 の 2 つの表（plans・instruction_values）と索引を足す（`CREATE ... IF NOT EXISTS`。冪等。`reliability-design.md` §3）。
  2. `decimalCodec.ts` に、`isPositiveDecimal`・`toFixedDecimalText` を足す（decimal.js。number を通さない）。
  3. `REDACT_PATHS` に、u4 の項目の名前（`remarks`・`plannedQuantity`・`contractCode`・`mixNumber`・`instructionValue` と `*.` の形。すでにあるものは重ねない）を足す。
  4. `app.ts` の `AppDeps` に `plan?: PlanModule` を足し、渡されたときだけ u4 の操作を登録する。`main.ts` で、`createPlanModule`・`registerPlanGuards`・`verifyPlanPortRegistrations` を、`reliability-design.md` §4 の順に呼ぶ。
  5. u3 の `BUILT_IN_UNITS` に `'u4'` を足す（`EXPECTED_REGISTRANTS` は、すでに u4 を期待している）。
  6. ESLint の number への変換の禁止の規則を、`src/server/plan/**` にも、`dangerouslySetInnerHTML` の禁止を `src/web/plan/**` にも掛ける（u3 の区画の規則を、すべて含める）。
  7. `vitest.config.ts` の変更: `coverage.thresholds` に `src/server/plan/**`・`src/web/plan/**` の行 80% を 2 行、`TIMING_SENSITIVE` に `tests/u4/timing/**/*.test.ts`、`server`・`web` の include に `tests/u4/...`（`reliability-design.md` §6）。
  8. 画面の経路（`/plans`）と、メニューの項目を、u1 の `App.tsx`・`menuItems.ts` に足す（メニューの項目と経路が最初からあれば、変更しない）。
- 設計のレビューで出た、次の決定を、実装に反映する（`nfr-design/` の文書に書いた）:
  - 同時の登録は、取引（`BEGIN IMMEDIATE`）の中で、確認 → 採番 → 挿入。主キー違反のやり直しはしない。制約は、取引を使わない書き込みへの最後の裏付け。UNIQUE 違反は duplicate（u3 と同じ）。duplicate のとき、既存の番号を取引の外で引き直す。
  - 見張りは 2 つの別の型: u4 が u3 の口に登録する `DeletionGuard` と、u5 が u4 の口に登録する `PlanUsageGuard`（`countUsages`・`countMany`）。
  - `createPlanModule(db, master, planPort, hooks?)` の `hooks`（`afterChecks`・`beforeInsert`）は、テスト用の差し込み。本番は渡さない。
  - 起動の確認の失敗は `PlanPortCheckError` で、`main.ts` の `reasonOf` に足す。
- 追加のライブラリは入れない。
- コードに、実在の取引先名・単価を書かない（project.md）。テストの値は、架空のもの（`C0001`・`テスト施工`・`テスト現場`・`M1`）だけ（NFR5.4）。
- 1 つのファイルは 800 行以内、1 つの関数は 50 行以内、入れ子は 4 段以内（チームの決まり）。経路の登録の関数が 50 行を超えるときは、宣言の表を分ける。

## 実装の手順

### A. 準備（構成の骨組みとテストの実行環境）

- [x] **Step 1: 構成の骨組み**。`src/server/plan/`・`src/web/plan/`・`tests/u4/{server,web,timing,support}/` を作り、`tsconfig.server.json`・`tsconfig.web.json` の include に `src/server/plan`・`tests/u4/...` を足す。
- [x] **Step 2: テストの実行環境**。`vitest.config.ts` に、前提 7 の変更を入れる。`npx vitest run tests/u4` が実行できることを確かめる（最初のテストの前に）。テストの共通の部品（`tests/u4/support/`）に、インメモリのデータベース・一般／管理者の利用者の Session つきでアプリを組み立てる道具（u3 の道具を再利用）・架空のデータの作り手・第 2 の接続を開く道具（一時ファイルのデータベース）を置く。

### B. データの層（表と 10 進の部品）

- [x] **Step 3: 表と 10 進の部品を実装**。`src/server/db/schema.ts` に、plans（主キー・(出荷日・契約・配合) の一意・CHECK・契約と配合への外部キー〔RESTRICT〕・契約コードと配合番号の `COLLATE NOCASE`）と instruction_values（予定への外部キー〔CASCADE〕・ビンへの外部キー〔RESTRICT〕）、補足の索引（契約コード・配合番号・ビン番号）。`decimalCodec.ts` に `isPositiveDecimal`・`toFixedDecimalText`。（NFR1.9・NFR7.23・NFR7.20）
- [x] **Step 4: データの層のテスト**（実装のあとに実行）。表の作成が冪等であること（2 回実行）、主キー・一意の制約・CHECK（出荷No・枝番・数量の範囲外）・外部キー（存在しない契約・配合・ビン、使用中の契約・配合・ビンの削除の拒否）・予定の削除で指示値が連鎖して消えること、`isPositiveDecimal`（`0`・`0.00`・`0.01`・`-1`・空・全角）、`toFixedDecimalText`（`12.5` → `12.50`・`999.99`・桁あふれ）。（NFR1.9・NFR7.23）

### C. リポジトリ（保存と読み出し）

- [x] **Step 5: ストア・予定のキー・口を実装**。`src/server/plan/planStore.ts`（固定の SQL・準備した文の使い回し。一覧・日の候補・1 件・`getPlans` の行値 `IN`〔件数別の文の入れ物・500 件ずつ〕・採番の `MIN`/`MAX`・重複の確認・挿入・更新・削除・指示値の削除・見張りの数え）、`planKey.ts`（`formatPlanKey`・`parsePlanKey`）、`usagePort.ts`（`PlanUsagePort`: register・usage・usageMany・registrants。件数の足し合わせ）、保存の例外を `StoreError`（UNIQUE 違反は duplicate の印）に包む。（NFR9.6〜NFR9.8・NFR8.37）
- [x] **Step 6: ストアのテスト**。保存・読み出し・更新・削除、`getPlans` の 500 件の分割（501 件で 2 回ずつ）、一覧の問い合わせの回数（`tests/u4/support/queryCounter`）、実行計画（`EXPLAIN QUERY PLAN`）に全件の走査がないこと（一覧・日の候補・採番・見張り・`getPlans`）、`planKey` の往復と、解析できない文字（null）、口の足し合わせ。（NFR7.20・NFR9.7・NFR9.8）

### D. 業務の規則（サービス・見張り・参照・記録）

- [x] **Step 7: 検査・採番・サービスを実装**。`validatePlanInput.ts`（BR30.2・BR30.3 の検査。誤りは欄ごとにすべて集める。旧システムの文を使う。u3 の C3 で契約・配合を確かめ、保存済みの綴りにそろえる）、`numbering.ts`（BR31.1・BR31.2）、`planService.ts`（書き込みの型 = 1 つの取引の中で、対象の確認 → 重複の確認 → 採番 → 保存。BR31.3・BR32.1・BR33.1・BR33.2・BR34.1。サービスは権限を確認しない）。（AC3.1.x・AC3.2.3・AC3.2.4）
- [x] **Step 8: 参照・見張り・記録・起動の確認を実装**。`reference.ts`（C4: getPlan・listPlansByDate・listPlanDates・getPlans。一覧の施工者名・現場名・呼び方は u3 の `getMixesAndContracts`）、`guards.ts`（BR34.2: 契約・配合・ビンの見張り。予定の件数と、口で数えた伝票の件数）、`portCheck.ts`（`verifyPlanPortRegistrations`・`PlanPortCheckError`）、`operationLog.ts`（`withOperationLog`。操作・キー・結果・時間だけ。NFR8.41）、`today()` の差し替え口（T31）、`logger.ts` の伏せる項目の追加。u3 の `BUILT_IN_UNITS` に `u4`。（BR34.2・BR34.3・BR35.1・BR36.1・NFR8.39・NFR8.41・NFR8.42・NFR7.24）
- [x] **Step 9: 業務の規則のテスト**。サービスと参照で 25 件以上、BR30〜BR36 の各規則に少なくとも 1 件（規則とテストの対応表を、`code-summary.md` に作る）。採番（同じ契約で枝番が増える・新しい契約で出荷No が増える・欠番を埋めない・999 と 99 の上限）、重複（既存の番号つき）、修正できる項目だけ（出荷日・契約・配合を送っても変わらない）、実績があっても修正できる、削除（伝票があれば in_use・件数つき。なければ指示値も消える）、見張りが取引の中で呼ばれること（`db.inTransaction` が真）、途中の失敗で何も残らないこと・番号が使われないこと、`getPlans` が見つからないキーを含めないこと、表示日の既定（今日・なければ最新・なければ空。`today()` を差し替える）、起動の確認（u3 の見張りが欠けると止まる。u4 の口の u5 が欠けると止まる）、記録に入力の値が出ないこと（想定外の失敗を含む）。（AC3.1.x・AC3.2.x・BR30〜BR36）

### E. API（経路・本文の検査・組み立て）

- [x] **Step 10: 経路と組み立てを実装**。`schemas.ts`（本文・宛先のスキーマ）、`routes.ts`（C8 の 5 操作。すべて `auth: 'required'`。`bodyLimit` 64KB）、`limits.ts`、`module.ts`（`createPlanModule`・`PlanModule`）、`index.ts`（公開の入口: `registerPlanRoutes`・`registerPlanGuards`・`createPlanUsagePort`・C4 の参照・`formatPlanKey`・`parsePlanKey`・`PlanUsageGuard` の型）。`app.ts`・`main.ts` の組み立て（前提 4）。（AC1.2.x・C8・NFR8.35〜NFR8.38・NFR8.40）
- [x] **Step 11: API のテスト**。Fastify の `inject` で、5 操作それぞれの成功と主な失敗の状態（400・401・404・409）。**一般の Session で登録・修正・削除が成功すること**（NFR8.35）。ログインなしで 401。形の誤った宛先が 400、存在しない予定が 404。JSON でない本文・大きすぎる本文が 400 でデータが変わらないこと。応答に内部の情報が出ないこと。口・見張りが OpenAPI に出ないこと（NFR8.40）。同時の登録のテスト（`scalability-design.md` §2 の 3 段。第 2 の接続を使う）。操作の一覧（C8）と実装の突き合わせのテスト（u1 の NFR8.20）に u4 が入ること。（NFR2.4・NFR2.5・NFR8.x）

### F. 画面

- [x] **Step 12: 画面 S-2 を実装**。`src/web/plan/`: 表示する出荷日の選択、入力欄（出荷日・契約・配合・予定数量・開始時刻・備考。選択した予定では出荷日・契約・配合を読み取りだけ）、一覧（幅に応じて表とカード）、登録・新規入力に戻す・削除、登録・修正・削除のあとの動き（BR35.2）。u1 の共通の枠と、u3 の共通の部品（`useMasterEditor` など）で使えるものは使う（使えなければ u4 で小さく足す）。経路は `React.lazy` で分ける。10 進の入力は文字のまま扱う。API の呼び出しは `src/web/plan/api.ts` に集める。`App.tsx`・`menuItems.ts` に経路とメニューの項目を足す（すでにあれば変更しない）。（US3.1・US3.2・S-2・NFR3.7・NFR4.4）
- [x] **Step 13: 画面のテスト**（Testing Library）。一覧の 3 つの状態（読み込み中・0 件の文・失敗と再読み込み）、行の選択で出荷日・契約・配合が読み取りだけになり「新規入力に戻す」で戻ること、登録（確認の既定は「はい」）・削除（既定は「いいえ」）の確認、欄ごとの誤りと入力済みの内容が消えないこと、重複のときに既存の番号を出すこと、登録のあとに、表示日がその日になり行が選ばれること、実績があるときの削除の拒否の文、表示日の切り替えで新規入力に戻ること、キーボード（Tab・Enter・矢印）と文字とアイコンの状態の表示、幅に応じた表とカード。（NFR3.7・NFR4.4）

### G. 規則の機械的な守り・時間・ビルド

- [x] **Step 14: 禁止の規則と時間のテスト**。ESLint の Node API で、メモリ上の文字列を検査するテスト: `src/server/plan/**` で `Number(...)`・`parseFloat`・単項の `+` が失敗すること、`src/web/plan/**` で `dangerouslySetInnerHTML` が失敗すること、SQL の文字列に値を連結するコードが失敗すること。時間のテスト（`tests/u4/timing/`。直列・カバレッジなし）: 予定 500 件規模で読み出し 200 回の平均 50 ミリ秒以内、書き込み 100 回の平均 200 ミリ秒以内、予定 1 万件で 1 日の一覧・日の候補・`getPlans` が NFR9.6 の目標に収まること。（NFR9.6〜NFR9.9・NFR7.20）
- [ ] **Step 15: 確認を通す**。`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。u1・u2・u3 のテストが、変わらず通ること。画面のファイルの大きさのテスト（u1 NFR3.5）が通ること。`npm audit` で高い重大度の指摘がないこと（接続できなければ、飛ばしたことを記録）。時間のテストを `npx vitest run --project timing` でも確かめ、u2 の時間のテストが失敗する場合は、CPU を使い続けている別のプロセスがないかを確かめて報告する（目標を下げない）。（NFR6.5）

### H. 文書と追跡

- [ ] **Step 16: 文書と追跡**。`code-summary.md`（作ったもの・テストの数・規則とテストの対応表・u1・u3 への追加の一覧・設計からの変更）、`traceability.json`（AC・BR との対応。対応先は 1 つのファイルだけを書く）、`source-manifest.json`（`src/server/plan/`・`src/web/plan/`・`tests/u4/` と、変更した u1・u3 のファイルと設定）。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC3.1.1〜AC3.1.5（登録・採番・重複・修正・上限） | Step 7・9・10・11・12・13 |
| AC3.1.6（指示値の保存と参照） | Step 3・5・8・9（C4 の参照） |
| AC3.2.1・AC3.2.2・AC3.2.5（一覧・表示日・0 件） | Step 5・8・9・12・13 |
| AC3.2.3・AC3.2.4（削除の拒否・削除） | Step 7・8・9・12・13 |

正確な対応は、Step 16 の `traceability.json` で、`functional-design/traceability.json` と同じ表にする。

## 品質の目標（要件の値。下げない）

プロジェクト全体で行 80% 以上（`npm run check`）。読み出し 50 ミリ秒・書き込み 200 ミリ秒（平均。NFR9.6・NFR9.9）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`、`nfr-requirements/*.md`、`nfr-design/*.md`、`inception/contract-design/contract-summary.md`（C0・C1・C3・C4・C7・C8）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- `team.md`（develop ブランチ、test-after、80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- ファイルの分け方は目安で、実装のときに、依存の向き（`logical-components.md` §2）を保つ範囲で調整してよい。
- u3 の共通の部品（`useMasterEditor` など）が、予定の画面（選んだ行の読み取りだけの欄）に使えるかは、実際の作りで確かめる。
- 行値の `IN` が、導入した SQLite（3.54.1）で使えることは確認済み。
- 旧システムの文（BR30.2 など）は、`rules.md` に書いた文を使う。
- 旧アプリの数値との突き合わせ（取り込みを含む）は、u8 で行う。

## Testing Contract

```json
{
  "version": 1,
  "methodology": "test-after",
  "source": "team",
  "ordering": "各テスト対象の層を先に実装し、そのあとで、その層のテストを書いて実行する。",
  "scope": "mvp",
  "test_strategy": "standard",
  "project_type": "greenfield",
  "applicable_notes": [
    {
      "layer": "org",
      "text": "We treat tests as a first-class deliverable in every Bolt. The specific\nmethodology (TDD, BDD, ATDD, or classic test-after) is affirmed at\npractices-discovery and recorded in `team.md` under this heading with explicit\n`Methodology` and `Ordering` fields; Code Generation resolves those fields\nindependently from coverage, tooling, and scope notes.\n\nWhen no posture has been affirmed, our default per scope is:\n- **Methodology**: test-after\n- **Ordering**: implement each applicable testable layer, then write and run\n  that layer's tests.\n- `mvp`, `enterprise`, `feature`, `infra` add an 80% line-coverage\n  floor and CI execution before merge.\n- `bugfix`, `security-patch` add a targeted regression for the specific\n  bug/vulnerability and require the existing suite to remain green.\n- `express` uses the Minimal strategy: requirement-driven unit tests (one per\n  requirement, with a happy-path floor per component); existing tests remain\n  green.\n- `poc`, `refactor`, `workshop`, `classic` add no extra new-test floor and require the\n  existing suite to remain green.\n\nThe active `Test Strategy` still applies in every scope and determines test\nvolume/types. Scope floors are additive; they never reduce or replace the\nselected strategy.\n\nBuild and Test verifies defined coverage floors and affirmed quality targets;\nthey may not be weakened to make a step pass.\n\nAffirm a stricter posture in `team.md` if the team commits to one."
    },
    {
      "layer": "team",
      "text": "- **Methodology**: test-after\n- **Ordering**: 各テスト対象の層を先に実装し、そのあとで、その層のテストを書いて実行する。\n- **Methodology evidence**: 本人がインタビューで「先に実装し、あとからテストを書く」を選んだ（Q3）。\n- 旧アプリのサンプルとの突き合わせ（同じ入力から同じ数値が出ること）が最も重要な確認である。これは方法論を変えるものではなく、test-after のままとする。\n- 行カバレッジの下限は 80% を守る。\n- テストは手元で実行する。自動の実行（CI）は使わない。"
    }
  ],
  "obligations": {
    "strategy": "standard",
    "strategy_volume": [
      "Five to eight tests per component.",
      "Unit tests plus integration tests for key boundaries.",
      "Add E2E, performance, or security tests when requirements demand them."
    ],
    "scope_floor": [
      "Meet an 80% line-coverage floor.",
      "Run the selected tests in CI before merge."
    ],
    "combination_rule": "Apply every selected-strategy obligation and every scope-floor obligation; neither replaces the other, and a targeted scope regression may add the narrowest necessary test type beyond the strategy default."
  },
  "plan_profile": {
    "methodology": "test-after",
    "runner_step": "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
    "runner_ready_before_first_test": true,
    "testable_layers": [
      "Data model / database behavior",
      "Repository / data access",
      "Business logic",
      "API / endpoint",
      "Frontend behavior"
    ],
    "steps": [
      "Project structure and production configuration skeleton.",
      "Bootstrap the minimal test runner/configuration and record the exact unit-scoped command.",
      "Data model / database behavior - implement.",
      "Data model / database behavior - write and run its tests after implementation.",
      "Repository / data access - implement.",
      "Repository / data access - write and run its tests after implementation.",
      "Business logic - implement.",
      "Business logic - write and run its tests after implementation.",
      "API / endpoint - implement.",
      "API / endpoint - write and run its tests after implementation.",
      "Frontend behavior - implement.",
      "Frontend behavior - write and run its tests after implementation.",
      "Environment/build configuration.",
      "Documentation and traceability."
    ]
  },
  "input_sha256": "sha256:b72b6353ce6502591628f87e108b82451ac865230f78553a1d551b5419e82995",
  "contract_sha256": "sha256:ff0972cba4e3b81ed29a5b95dfcf995d5563ba7061e59385fc90dea1c5b90c3a"
}
```

u4 は、データの層・リポジトリ・業務の規則・API・画面のすべての層を持つ。手順は、契約の層の順（データの層 → リポジトリ → 業務の規則 → API → 画面）に、実装とテストを並べた（Step 3〜13）。設定は Step 1・2・14・15、文書は Step 16。
