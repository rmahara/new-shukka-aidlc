# コード生成の計画 — u3-master

## Summary

- Builds: マスタ管理（契約・配合・計量ビン・会社名と工場名・合否判定基準）の、保存・検査・削除の拒否・下流への参照と、4 つの画面（S-6a 契約・S-6b 配合・S-6c ビン・S-6d 会社名と工場名）
- Touches: 新規は `src/server/master/`、`src/server/db/decimalCodec.ts`、`src/web/master/`、`tests/u3/`。u1 への追加は、`src/server/db/schema.ts`（表の追加）、`src/server/app.ts`・`src/server/main.ts`（組み立て・起動の確認）、`src/server/http/routeDef.ts`（`bodyLimit` の項目）、`src/server/logger.ts`（伏せる項目）、`src/web/App.tsx`・`menuItems.ts`（画面の経路）、`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`README.md`
- Tests: 約 150 件（表・保存の層・規則・API・画面。Vitest）。全体で行 80% 以上を `npm run check` で確かめる

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`。このユニットだけのテストは `npx vitest run tests/u3`（`unit-test-instructions.md`）。

## 前提と、この計画が変えるもの

- 使う技術・書き方の規則は、`nfr-requirements/tech-stack-decisions.md`（T21〜T26）、`nfr-design/` の 5 つの設計と `logical-components.md` のとおり。依存の向きは `logical-components.md` §2 の図（逆向きなし）。
- u1 の設定・コードへの追加は、次の 6 点だけ（u1 のテストは、変えずに通ること）:
  1. `ensureSchema` に、u3 の 6 つの表と索引を足す（`CREATE ... IF NOT EXISTS`。冪等）。
  2. `RouteDef` に、省略できる `bodyLimit` の項目を足す（操作ごとの本文の上限。u3 は 64KB。u1 の `BODY_LIMIT_BYTES` より小さい値だけ使う）。
  3. `REDACT_PATHS` に、u3 の項目の名前（`contractorName`・`siteName`・`siteAddress`・`phone`・`remarks`・`companyName`・`factoryName`・`mixName`・`materialName` と `*.` の形）を足す。
  4. `app.ts`・`main.ts` に、u3 の経路の登録と、見張りの確認（起動の手順の最後）を足す。
  5. ESLint の number への変換の禁止の規則を、`src/server/master/**`・`src/server/db/decimalCodec.ts` にも掛ける（`src/calc/**` と同じ。T14）。`dangerouslySetInnerHTML` の禁止を `src/web/master/**` に掛ける。
  6. 画面の経路（`/master/contracts` など）と、メニューの項目を、u1 の `App.tsx`・`menuItems.ts` に足す。
- 設計のレビューで出た、次の決定を、実装に反映する（`nfr-design/` の文書に書いた）:
  - 本文のスキーマの誤りは、u1 の共通の処理で、欄名つきの固定の文になる。旧システムの文・ビン番号つきの欄名が要る誤りは、サービスの業務の検査（`validateMasterInput`）で、`fail('invalid_input', 文, { field })` として集める（BR10.3・BR13.2）。
  - 保存の例外は、`StoreError`（`code` と固定の文だけ。元の例外の `message` を引き継がない）に包んで投げ直す。値が記録に出ない（NFR8.30・NFR8.33）。
  - 登録（BR12.4）の反映の一致の確認は、取引の中で、ビンのマスタを読み直して行う（`reflectInput.ts`）。取引の外では行わない。
- 追加のライブラリは入れない（decimal.js は u2 で導入済み。u3 は、比較を `decimalEquals` に集めて使う）。
- コードに、実在の取引先名・単価を書かない（project.md）。テストの値は、架空のもの（`C0001`・`テスト施工`・`テスト現場`・`S1`）だけ（NFR5.3）。
- 1 つのファイルは 800 行以内、1 つの関数は 50 行以内、入れ子は 4 段以内（チームの決まり）。

## 実装の手順

### A. 準備（構成の骨組みとテストの実行環境）

- [x] **Step 1: 構成の骨組み**。`src/server/master/`・`src/web/master/`・`tests/u3/{server,web,timing,support}/` を作り、`tsconfig.server.json` の include に `src/server/master`・`tests/u3` を足す。`README.md` に、データベースのファイルのバックアップ（アプリを止めて、ファイルごとコピー。NFR7.18）を 1 行足す。
- [x] **Step 2: テストの実行環境**。`vitest.config.ts` の `server` の `include` に `tests/u3/server/**/*.test.ts`、`web` の `include` に `tests/u3/web/**/*.test.{ts,tsx}`、`timing` の一覧に `tests/u3/timing/**/*.test.ts` を足す。`npx vitest run tests/u3` が実行できることを確かめる（最初のテストの前に）。テストの共通の部品（`tests/u3/support/`）に、インメモリのデータベース・管理者／一般の利用者の Session つきでアプリを組み立てる道具・架空のデータの作り手を置く。

### B. データの層（表と 10 進の部品）

- [x] **Step 3: 表と DecimalCodec を実装**。`src/server/db/schema.ts` に、`contracts`・`mixes`・`mix_bin_lines`・`bins`・`company_settings`・`report_criteria` と索引（`reliability-design.md` §4。`COLLATE NOCASE` の一意・`CHECK`・`mix_bin_lines.bin_number` の索引・`mix_bin_lines` の `mix_number` から `mixes` への外部キー（削除は連鎖）。`PRAGMA foreign_keys = ON` が接続で有効かを確かめ、無効なら有効にする）。`src/server/db/decimalCodec.ts`（`normalizeDecimalText`・`decimalEquals`。number を通さない。T14・NFR1.7・NFR1.8）。（NFR1.7・NFR1.8・NFR7.15）
- [x] **Step 4: データの層のテスト**（実装のあとに実行）。表の作成が冪等であること（2 回実行）、一意の制約（契約コード・配合番号・ビン記号が大文字小文字を同一視して重複を拒否する）、`CHECK`（ビン番号・区分・小数桁・差の桁の範囲外を拒否）、連鎖の削除、`normalizeDecimalText` の境界（`007`・`0.50`・`1e3`・空・符号・全角・桁あふれ）、`decimalEquals`（`337` と `337.0`・空欄どうし・28 桁の値）、10 進の値の往復（保存して読み直し、文字が同じ）。（NFR1.7・NFR1.8・NFR2.2・NFR7.15）

### C. リポジトリ（保存と読み出し）

- [x] **Step 5: ストアを実装**。`src/server/master/{contractStore,mixStore,binStore,settingsStore}.ts`。表ごとの固定の SQL（プレースホルダーだけ）、準備した文の使い回し、配合の一覧は 2 回の読み出し（見出し・ビン別の値）でまとめる。`getMixesAndContracts` 用の、`IN (?, …)` の文は、個数別に作って使い回し、500 件ずつに分ける。保存の例外を `mapStoreError` で `StoreError`（一意の制約なら duplicate の印）に包む。（NFR8.27・NFR9.2・NFR9.3・NFR7.17）
- [x] **Step 6: ストアのテスト**。各ストアの保存・読み出し・更新・削除、配合の見出しとビン別の値の一括の保存、一意の制約の `StoreError` への包み、`IN` の 500 件の分割（501 件で 2 回）、一覧の問い合わせの回数（配合の一覧は 2 回。`db.prepare` を包んで数える）。（NFR9.3・NFR8.27）

### D. 業務の規則（サービス・見張り・参照・記録）

- [x] **Step 7: 検査・反映・サービスを実装**。`src/server/master/validateMasterInput.ts`（BR11.1・BR12.1・BR13.2・BR14.1・BR15.1・BR15.3 の検査。誤りは欄ごとにすべて集める。旧システムの文を使う）、`reflectInput.ts`・`reflectService.ts`（ビンのマスタから区分・小数桁・使用中を読み、u2 の `reflectMixUnitQuantities` を呼ぶ。BR13.1）、`contractService.ts`・`mixService.ts`・`binService.ts`・`settingsService.ts`（書き込みの型 = 1 つの取引の中で、対象の確認 → 業務の検査 → 使用中の確認 → 保存。BR10.2・BR10.4・BR10.5・BR11.x・BR12.x・BR14.x・BR15.x。サービスは権限を確認しない）。（AC2.1.x・AC2.2.x・AC2.3.x・AC2.4.x・BR10〜BR15）
- [x] **Step 8: 見張り・参照・記録を実装**。`deletionGuard.ts`（C7: register・usage・checkDelete。件数の足し合わせ・優先度 動荷重 > 出荷実績 > 出荷予定 > 配合表。自分の「配合表」の数えを持つ）、`reference.ts`（C3: getContract・getMix・listBins・getBins・getCompanySetting・getReportCriteria・getMixesAndContracts。getMixesAndContracts は問い合わせ 3 回）、`guardCheck.ts`（期待する登録者の表と組み込みのユニットの一覧。足りなければ起動を止める。BR16.3・NFR7.16）、`operationLog.ts`（`withOperationLog`・`safeError`。操作の名前・キー・結果・時間だけ。NFR8.32・NFR8.33）、`src/server/logger.ts` の伏せる項目の追加。（BR16.1〜BR16.3・NFR7.14・NFR7.16・NFR8.32〜NFR8.34）
- [x] **Step 9: 業務の規則のテスト**。サービスごとに 5〜8 件以上、BR10〜BR16 の各規則に少なくとも 1 件（規則とテストの対応表を、`code-summary.md` に作る）。重複（大文字小文字の違い）・使用中での削除拒否（優先度・件数つき）・出荷実績がある配合の配合表単位量の空欄の拒否（BR12.5）・反映の一致の検査（一致・不一致・保存済みと同じ入力のときは検査しない）・使用を外したビンの行の削除（BR12.2）・小数桁を減らしたときの警告（BR14.5）・基準の既定値（すべて 0・差の桁 0。BR15.4）・見張りが取引の中で呼ばれること（`db.inTransaction` が真）・途中の失敗で何も残らないこと（NFR7.13・NFR7.17）・見張りの登録の確認（欠けると起動が止まる）・記録に入力の値が出ないこと（想定外の失敗の `err` を含む。NFR8.30・NFR8.33）。（AC2.x の各項目・BR10〜BR16）

### E. API（経路・本文の検査・組み立て）

- [x] **Step 10: 経路と組み立てを実装**。`src/server/master/schemas.ts`（本文のスキーマ。形の粗い検査と、ビン別の行は 13 件以内）、`routes.ts`（C8 の 19 操作。`auth` は、読み出しは `required`、書き込みは `required-admin`。マスタの書き込みと反映は `bodyLimit` 64KB）、`index.ts`（公開の入口: `registerMasterRoutes`・`createDeletionGuardPort`・C3 の参照）。u1 の `routeDef.ts` に `bodyLimit` を足す。`app.ts`・`main.ts` に、経路の登録と、見張りの確認（起動の手順の最後）を足す。（AC1.2.x・C8・NFR8.24〜NFR8.29）
- [x] **Step 11: APIのテスト**。Fastify の `inject` で、19 操作それぞれの成功と主な失敗の状態（400・401・403・404・409）。書き込みの全操作に、一般の Session で、形の正しい本文と、形の誤った本文の両方を送り、403（形の誤りは 400 もありうる）でデータが変わらないこと（NFR8.24）。JSON でない本文・大きすぎる本文が 400 で、データが変わらないこと（NFR8.26・NFR8.28）。応答に内部の情報（SQL・テーブルの名前）が出ないこと（NFR8.29）。同じ値の登録を 2 回続けて、2 回目が duplicate（NFR2.2）、削除済みの対象の修正・削除が 404（NFR2.3）。操作の一覧（C8）と実装の突き合わせのテスト（u1 の NFR8.20）に u3 が入ること。（AC1.2.x・NFR2.2・NFR2.3・NFR8.x）

### F. 画面

- [x] **Step 12: 4 つの画面を実装**。`src/web/master/`: S-6a 契約・S-6b 配合（使用中のビンの表、反映ボタン、「未反映」の状態、反映で変わる行の確認、画面側の「反映してから登録」の止め）・S-6c ビン（小数桁を減らすときの使用状況の確認と警告）・S-6d 会社名と工場名。u1 の共通の枠（ScreenFrame・ListStates・FieldError・ConfirmDialog・EnterNavigation・SubmitGuard・useRowSelection・StatusMessage）を使う。経路は `React.lazy` で分ける。一般の利用者には、登録・変更・削除・反映のボタンを、押せない状態で出す。10 進の入力は文字のまま扱う。API の呼び出しは `src/web/master/api.ts` に集める。`App.tsx`・`menuItems.ts` に経路とメニューの項目を足す。（US2.1〜US2.4・US1.2・S-6a〜S-6d・NFR3.6・NFR4.3）
- [x] **Step 13: 画面のテスト**（Testing Library）。一覧の 3 つの状態（読み込み中・0 件・失敗と再読み込み）、行の選択で識別子の欄が変更不可になり「新規入力に戻す」で戻ること、登録・修正・削除の確認ダイアログの既定（登録は「はい」・削除は「いいえ」）、欄ごとの誤りの表示と入力済みの内容が消えないこと、配合の「未反映」の状態の遷移と、反映なしの登録の止め、ビンの小数桁を減らすときの警告、一般の利用者のボタンが押せないこと、キーボード（Tab・Enter・矢印）と、文字とアイコンの状態の表示。（NFR3.6・NFR4.3）

### G. 規則の機械的な守り・時間・ビルド

- [x] **Step 14: 禁止の規則と時間のテスト**。ESLint の Node API で、メモリ上の文字列を検査するテスト: `src/server/master/**` で `Number(...)`・`parseFloat`・単項の `+` が失敗すること、`src/web/master/**` で `dangerouslySetInnerHTML` が失敗すること、SQL の文字列に値を連結するコードが失敗すること（u1 の規則が掛かること）。時間のテスト（`tests/u3/timing/`。直列・カバレッジなし）: 読み出し 200 回の平均 50 ミリ秒以内、書き込み 100 回の平均 200 ミリ秒以内、反映 100 回の平均 100 ミリ秒以内（サンプルの規模）、契約 1,000 件・配合 1,000 件の一覧が 1 秒以内（NFR7.12）。（NFR9.2〜NFR9.5・NFR7.12）
- [x] **Step 15: 確認を通す**。`npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。u1・u2 のテストが、変わらず通ること。画面のファイルの大きさのテスト（u1 NFR3.5）が通ること。`npm audit` で高い重大度の指摘がないこと（接続できなければ、飛ばしたことを記録）。

### H. 文書と追跡

- [x] **Step 16: 文書と追跡**。`code-summary.md`（作ったもの・テストの数・規則とテストの対応表・u1 への追加の一覧・本文の上限の値の決定・Zod の issues の扱い）、`traceability.json`（AC・BR との対応）、`source-manifest.json`（`src/server/master/`・`src/server/db/decimalCodec.ts`・`src/web/master/`・`tests/u3/` と、変更した u1 のファイルと設定）。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC1.2.1〜AC1.2.3・AC1.2.5（権限・設定の書き込み） | Step 10・11・12・13 |
| AC1.2.4（ログイン後の権限の表示） | 対象外（u1 へ受け渡し済み） |
| AC2.1.1〜AC2.1.5（契約） | Step 7・9・12・13 |
| AC2.2.1〜AC2.2.6（配合・反映・使用状況） | Step 7・8・9・12・13 |
| AC2.3.1〜AC2.3.5（計量ビン） | Step 7・8・9・12・13 |
| AC2.4.1〜AC2.4.4（会社名・工場名・基準） | Step 7・9・12・13 |

正確な対応は、Step 16 の `traceability.json` で、`functional-design/traceability.json` と同じ表にする。

## 品質の目標（要件の値。下げない）

プロジェクト全体で行 80% 以上（`npm run check`）。読み出し 50 ミリ秒・書き込み 200 ミリ秒・反映 100 ミリ秒（平均。NFR9.2・NFR9.4・NFR9.5）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`、`nfr-requirements/*.md`、`nfr-design/*.md`、`inception/contract-design/contract-summary.md`（C0・C1・C3・C7・C8）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- `team.md`（develop ブランチ、test-after、80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- ファイルの分け方は目安で、実装のときに、依存の向き（`logical-components.md` §2）を保つ範囲で調整してよい。
- u1 の `BODY_LIMIT_BYTES`（1MB）は 64KB より大きい。操作ごとの `bodyLimit` で小さくする。
- better-sqlite3 の例外の `code`（`SQLITE_CONSTRAINT_UNIQUE` など）と、`foreign_keys` の既定は、導入した版で確かめる。
- 旧システムの文（BR10.3・BR13.2）は、`rules.md` に書いた文を使う。
- ESLint の選択子が意図どおりに書けない部分は、テストとレビューで補い、報告する。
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

u3 は、データの層・リポジトリ・業務の規則・API・画面のすべての層を持つ。手順は、契約の層の順（データの層 → リポジトリ → 業務の規則 → API → 画面）に、実装とテストを並べた（Step 3〜13）。設定は Step 1・2・14・15、文書は Step 16。
