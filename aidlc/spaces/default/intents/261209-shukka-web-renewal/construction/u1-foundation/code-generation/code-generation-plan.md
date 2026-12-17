# コード生成の計画 — u1-foundation

## Summary

- Builds: ログイン・権限・Session の土台（サーバー）と、全画面に共通の枠・ログイン画面・メニュー画面（Fastify + React + SQLite、TypeScript）
- Touches: リポジトリ直下の `package.json` などの設定、`src/server/`、`src/web/`、`tests/u1/`、`.gitignore`（追記のみ）、`.env.example`、`README.md`（新規）。`develop` ブランチを作る
- Tests: 約 100 件（サーバーの単体・操作の呼び出し・画面の部品。Vitest）。行カバレッジ 80% 以上を `npm run check` で確かめる

テストの進め方は、チームの決まりの test-after（各層を先に実装し、そのあとで、その層のテストを書いて実行する）。確認のコマンドは `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。

## 前提と、この計画が変えるもの

- アプリのコードは、リポジトリ直下（`aidlc/` の外）に作る。この計画が作る最初のコードなので、直下には `.gitignore` と `.claude/`・`aidlc/` しかない。
- `.gitignore`（本人のファイル）は、ビルドに必要なので、次を **追記だけ** する: `node_modules/`、`dist/`、`coverage/`、`.env`、`*.db`、`*.sqlite`、`data/`、`*.log`（NFR5.1）。既存の行は変えない。
- チームの決まり（`team.md`）に従い、作業は `develop` ブランチで進める（Step 1 で作る。`main` は触らない）。
- 使う技術は `nfr-requirements/tech-stack-decisions.md` のとおり（T1〜T14）。版は、生成のとき、安定版を選び、`package.json` で固定する。
- コード中に、パスワード・秘密を書かない。設定は環境変数（`.env.example` は名前だけ）。
- 10 進数は、u1 では扱わない（共通の決まりを `README.md` の「開発の決まり」に写すだけ）。

## 実装の手順

### A. 土台

- [x] **Step 1: `develop` ブランチの作成**（`team.md`）。`git switch -c develop`（作業ツリーはそのまま持ち越す）。記録（コミット）は、本人に頼まれたときだけ行う。
- [x] **Step 2: プロジェクトの骨組みと設定**。作るもの: `package.json`（scripts: `dev`・`build`・`start`・`typecheck`・`lint`・`format:check`・`test`・`check`）、`tsconfig.json`（strict。サーバー用と画面用の参照）、`eslint.config.js`（TypeScript・React・Prettier との整合。SQL のテンプレートリテラルの禁止。デバッグ出力の禁止）、`.prettierrc`、`.env.example`（`ADMIN_PASSWORD`・`USER_PASSWORD`・`PORT`・`HOST`・`LOG_LEVEL`・`DB_PATH`・`ALLOWED_ORIGINS`。値は空または例）、`.gitignore` への追記。（NFR6.2、NFR5.1、T1・T2・T13）
- [x] **Step 3: テストの実行環境**。`vitest.config.ts`（サーバーは node、画面は jsdom。カバレッジの下限: 行 80%）。この段階で、ユニットの実行コマンド `npx vitest run tests/u1` を動かせる状態にし、`unit-test-instructions.md` に記録する。（NFR6.2、T10）

### B. データの層（SQLite）

- [x] **Step 4: データベースの層を実装**。`src/server/db/database.ts`（better-sqlite3 を開く。ファイルの場所は `DB_PATH`。書き込みの取引は `BEGIN IMMEDIATE`。T4）、`src/server/db/schema.ts`（起動時に `CREATE TABLE IF NOT EXISTS` を実行）。
  - 作るテーブルと列（`entities.md` の User）:
    - テーブル `users`（User。BR1.1）
    - 列 `user_name`（TEXT、主キー。利用者名 `admin`・`user`。一意）
    - 列 `role`（TEXT、NOT NULL、`administrator`・`general` のみ許す CHECK。BR2.x）
    - 列 `password_hash`（TEXT、NOT NULL。ハッシュだけを持つ。BR1.3）
  - ほかの列・テーブル（作成・更新の時刻、版の管理の表など）は、上流の要件にないので作らない。
- [x] **Step 5: データの層のテスト**（実装のあとに実行）。表がつくられる・2 回実行しても壊れない・`role` の CHECK が効く・`user_name` が一意・ファイルを開けないときに失敗が分かる、など。（5〜8 件）

### C. 利用者の層（UserStore と初期の利用者）

- [x] **Step 6: UserStore と初期の利用者の用意を実装**。`src/server/identity/userStore.ts`（利用者の取得・保存）、`src/server/identity/initialUsers.ts`（起動のたびに、`admin`（administrator）と `user`（general）の 2 人にそろえる。パスワードは環境変数から。未設定なら、暗号用の乱数（16 文字以上）を作って保持する。この時点では出さない）。（BR1.1・BR1.2、F1: B、W1）
- [x] **Step 7: UserStore・初期の利用者のテスト**。2 人にそろう・2 回目の起動でも 2 人のまま・パスワードを変えると作り直される・環境変数ありは使われる・なしは乱数（長さ・毎回違う）・ハッシュだけが保存される、など。（6〜8 件）

### D. 業務の規則（Identity）

- [x] **Step 8: PasswordService を実装**。`src/server/identity/passwordService.ts`: scrypt（塩 16 バイト以上・鍵 64 バイト・N=2^15・r=8・p=1・`maxmem` 64MB 以上）でハッシュ化、`timingSafeEqual` で照合、ダミーのハッシュ（起動時に 1 回作って使い回す）に対する照合。（NFR8.1・NFR8.3、BR1.3・BR1.5、T7）
- [x] **Step 9: SessionStore を実装**。`src/server/identity/sessionStore.ts`: 作る・取る・更新する・取り除く・掃除する。`sessionId` は 128 ビット以上の乱数（base64url）。同時の Session は 100 個まで（超えたら、最も古い無操作のものから取り除く）。10 分ごとの掃除（`unref`）。時計は差し替えられる。Session の項目は、`sessionId`・`userName`・`role`・`startedAt`・`lastActivityAt`（`entities.md` の Session に、`role` を足す。ログイン時に User から写す値。`security-design.md` §1）。（NFR7.1・NFR7.11・NFR8.4・NFR8.5、BR1.4・BR1.7・BR1.8・BR1.9）
- [x] **Step 10: AuthService と戻り先の検査を実装**。`src/server/identity/authService.ts`（login・logout・me・requireAdmin の判断。期限は `>= 30 分`。me は更新しない。期限切れは `reason = expired`。ログインは新しい `sessionId` で作る。空・空白・存在しない利用者名・誤パスワードは同じ 400 `invalid_input` の応答）、`src/server/identity/returnTo.ts`（`/` で始まり `//`・`\`・`:` を含まないものだけ受ける）。（BR1.1〜BR1.10、BR2.1〜BR2.3、NFR8.3・NFR8.5・NFR8.7・NFR8.12）
- [x] **Step 11: 業務の規則のテスト**。PasswordService（正しい・誤り・ダミーの照合が同じ回数 scrypt を呼ぶ・塩が毎回違う）、SessionStore（期限 29 分 59 秒と 30 分ちょうど・掃除・上限 100 の追い出し・ログアウト後・毎回違う ID）、AuthService（login の成功と失敗の同一応答・me が時刻を更新しない・reason = expired・requireAdmin の 3 通り・複数の同時ログイン）、returnTo（外のアドレスなどを捨てる）。（合計 25〜30 件）

### E. API の層（Fastify）

- [x] **Step 12: 共通の型と失敗の統一を実装**。`src/shared/result.ts`（C0 の `Result`: `ok`・`value`・`errors{kind,field,message,details}`・`warnings`）、`src/server/http/errors.ts`（共通のエラー処理: 入力の検査の失敗・`/api/` の存在しない場所・大きすぎる本文（413 を 400 `invalid_input` に）・想定外を `Result` と C8 の HTTP の状態（400・401・403・404・409・500）に揃える。想定外は詳細をログだけに）。（NFR7.8・NFR8.19、C0）
- [x] **Step 13: 要求の流れ（RequestPipeline）を実装**。`src/server/http/pipeline.ts`・`origin.ts`・`headers.ts`・`routeDef.ts`: requestId の付与 → Origin の確認（見出しなしは受ける。許可する Origin は設定。localhost と 127.0.0.1 の両方）→ Session の確認（操作の宣言 `auth: none | peek | required | required-admin`）→ 入力の検査（Zod）→ 権限の確認 → Result 化。安全の見出し（`no-store`・`nosniff`・`DENY`・CSP）。（NFR8.6〜NFR8.8・NFR8.10〜NFR8.11・NFR8.13・NFR8.18、BR1.10）
- [x] **Step 14: 認証の操作と画面の配信を実装**。`src/server/identity/routes.ts`（`POST /api/auth/login`・`POST /api/auth/logout`・`GET /api/auth/me`。Cookie は `HttpOnly; SameSite=Strict; Path=/`）、`src/server/http/spa.ts`（`/api/` 以外の GET は `index.html` を 200 で返す。`index.html` は `no-cache`、ハッシュ付きのファイルは長い期限）、`src/server/http/openapi.ts`（スキーマから OpenAPI を生成）。C8 の操作の一覧と、生成した OpenAPI を突き合わせるテストの土台（u1 は auth の 3 操作から）。（NFR8.4・NFR8.6・NFR8.20、BR1.4・BR1.8〜BR1.10、C1・C8）
- [x] **Step 15: API の層のテスト**（Fastify の inject）。login の成功・失敗（4 通りで同じ応答と 400）・Cookie の属性・logout の 3 通り（未ログイン 401・ログイン中 POST・GET）・me（未ログイン 401・期限切れ reason=expired・更新しない）・管理者だけの操作の 403・Origin の確認（別の Origin は 403、見出しなしは受ける）・安全の見出し・存在しない `/api/` が JSON の 404・`/api/` 以外の GET が `index.html`・413 が 400・想定外が 500 `unexpected` で詳細が応答に出ない・OpenAPI と C8 の突き合わせ。（25〜30 件）

### F. 起動と記録

- [x] **Step 16: 設定・ログ・起動と停止を実装**。`src/server/config.ts`（環境変数の読み込みと検査。足りなければ名前だけを知らせて止まる）、`src/server/logger.ts`（pino。stdout のみ。`redact` で cookie・authorization・password・sessionId・要求の本文を伏せる。`LOG_LEVEL`）、`src/server/startupNotice.ts`（待ち受けに成功したあと、乱数のパスワードを stderr へ 1 回だけ）、`src/server/app.ts`（Fastify の組み立て）、`src/server/main.ts`（起動の手順 1〜5・停止の合図 SIGINT / SIGTERM で待ち受け・タイマー・ログ・データベースを閉じる。未処理の例外はログに残して止まる）。（NFR7.4〜NFR7.7・NFR7.10・NFR8.2・NFR8.9・NFR8.14〜NFR8.17）
- [x] **Step 17: 起動と記録のテスト**。stdout と stderr を別々に取り、stdout にパスワード・Session の識別子が含まれず、stderr に乱数のパスワードが 1 回だけあること（環境変数ありのときは出ない）・必須の設定がないと待ち受けずに止まる・既定の待ち受けは自分の PC のアドレス・水準の切り替え・停止の手順・ログの伏せ字。（8〜10 件）

### G. 画面（React）

- [x] **Step 18: 共通の枠の部品を実装**。`src/web/frame/`: `ScreenFrame`（上部の帯: 画面名・利用者名・「メニューへ」・「ログアウト」。メッセージ欄）、`StatusMessage`（成功・エラー・警告を、色に加えてアイコンと文字で）、`ConfirmDialog`（確認の枠。見た目のない部品（Radix UI）＋自分の CSS。Escape・フォーカスの管理）、`FieldError`、`inputChecks.ts`（日付 yyyy-MM-dd・年 2000〜2099、時刻 HH:mm、コード、数値。画面内のみ。失敗は `invalid_input` と欄の名前）、`enterMove.ts`（Enter で次の入力欄へ。登録は送信しない。IME の変換中・プルダウンの選択中の Enter は除く）、`useSubmitGuard.ts`（処理中だけ登録ボタンを押せなくする）、`ListStates.tsx`（読み込み中・0 件・失敗の 3 表示）、`frame.css`（360px と 1024px の 2 段階）。操作できる要素に `data-testid` を付ける。（AC7.1.1〜AC7.1.6・AC7.2.1〜AC7.2.6、BR3.1〜BR3.12、C10、NFR3・NFR4）
- [x] **Step 19: 認証の画面側と 2 つの画面を実装**。`src/web/api/client.ts`（C8 の操作を呼ぶ。`Result` を扱う）、`src/web/auth/AuthGate.tsx`（401 でログイン画面へ。開こうとした場所を戻り先として覚える。`reason = expired` のときは、その旨を知らせる）、`src/web/auth/returnTo.ts`（画面側の戻り先の検査。サーバーと同じ決まり）、`src/web/screens/LoginScreen.tsx`（S-0）、`src/web/screens/MenuScreen.tsx`（S-1。メニューの項目は `functional-spec.md` の S-1 のとおり。権限に応じて項目を出し分けるのは、見た目だけで、防御はサーバー側）、`src/web/App.tsx`・`main.tsx`・`index.html`（ルートごとにコードを分ける）。（AC1.1.1〜AC1.1.6・AC1.2.1〜AC1.2.5、BR1.x・BR2.x、NFR3.5）
- [x] **Step 20: 画面のテスト**（Vitest + Testing Library）。ScreenFrame・StatusMessage（色に頼らない表示）・ConfirmDialog（キー操作・Escape）・inputChecks（日付・時刻・コード・数値の正しい・誤りの値）・enterMove（Enter の移動、IME 中・プルダウン中は動かない）・useSubmitGuard・ListStates・AuthGate（401 で移動・戻り先・expired の知らせ）・LoginScreen・MenuScreen（権限による項目）。キー入力から状態の変化まで同期で終わること（NFR3.2）。（35〜40 件）

### H. ビルド・確認・文書

- [x] **Step 21: ビルドと確認のコマンド**。`vite build`（マニフェストを出す）、画面のファイルの大きさのテスト（最初に読む塊の合計が 500KB 以内。NFR3.5）、`npm run check` を通す（型・ESLint・Prettier・ビルド・Vitest とカバレッジ 80%）。`npm audit` の高い重大度のものがないことを確かめる（接続できなければ、飛ばしたことを記録）。ログインの時間（NFR3.3）と入口の確認の時間（NFR3.4）のテストを含める。
- [x] **Step 22: 文書と追跡**。`README.md`（新規。起動の手順、環境変数、「stderr をファイルや共有の場所に流さない」、開発の決まり: 10 進数は文字列（T14）・実データをコミットしない）、`code-summary.md`、`traceability.json`、`source-manifest.json`。

## ストーリー（AC）と手順の対応

| 受け入れ基準 | 手順 |
|---|---|
| AC1.1.1〜AC1.1.6（ログイン） | Step 6・8・9・10・14・15・19・20 |
| AC1.2.1〜AC1.2.5（権限・無操作の期限） | Step 9・10・13・14・15・19・20 |
| AC7.1.1〜AC7.1.6（共通の枠の入力画面） | Step 18・20 |
| AC7.2.1〜AC7.2.6（共通の枠の一覧・削除・状態） | Step 18・20 |

## 品質の目標（要件の値。下げない）

行カバレッジ 80% 以上（`npm run check`）。ログイン 1 秒以内（NFR3.3）、入口の確認 10 ミリ秒以内（NFR3.4）、最初に読む画面のファイル 500KB 以内（NFR3.5）。目標を満たせないときは、値を下げず、足りない点を報告する。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`、`nfr-design/security-design.md`・`performance-design.md`・`reliability-design.md`・`observability-design.md`・`logical-components.md`、`nfr-requirements/tech-stack-decisions.md`、`inception/contract-design/contract-summary.md`（C0・C8・C10）、`inception/units-generation/unit-of-work.md`・`requirements.md`。
- `team.md`（develop ブランチ、test-after、80%、CI なし）、`project.md`（実データの確認）。

## Assumptions & Open Questions

- 依存ライブラリの版は、生成のとき、そのときの安定版を選んで固定する。better-sqlite3 は、ネイティブの部品を含み、この PC で導入できることを Step 2 で最初に確かめる。導入できなければ、手を止めて、報告する。
- 開発のときは、画面を Vite の開発サーバーが配り、API は Fastify が受ける（プロキシ）。確認は、ビルド後の配信（Fastify）でも、Build and Test で行う。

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
