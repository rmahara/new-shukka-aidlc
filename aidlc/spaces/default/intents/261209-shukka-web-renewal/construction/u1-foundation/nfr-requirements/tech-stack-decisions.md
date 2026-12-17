# 使う技術の決定 — 出荷処理の Web システム刷新（u1-foundation で決める。全ユニットに適用）

元になった資料: `nfr-requirements-questions.md`（Q1〜Q4）、`team-practices.md`、`requirements.md`（NFR1・NFR3〜NFR8）、`contract-summary.md`（C8 の OpenAPI）、`unit-of-work.md`。この決定は、最初のユニット（u1）で決めるが、後のユニットも、これに従う。変えるときは、影響するユニットの設計を見直す。

## 決定の一覧

| # | 分野 | 決定 | 理由 | 検討した別の案 |
|---|---|---|---|---|
| T1 | 言語 | TypeScript（strict）。ESLint と Prettier で、書き方と書式を揃える | 本人の選択（Delivery Planning）。チームの進め方（NFR6）に、Prettier / ESLint がある | C#（旧アプリと同じ .NET）。decimal の挙動は揃うが、本人が TypeScript を選んだ |
| T2 | 実行環境 | Node.js（LTS。この PC では 24 系）。パッケージの管理は npm（確認コマンド `npm run check` のため） | 自分の PC で起動できれば足りる（NFR7） | Bun / Deno。確認コマンドと、既存の道具の都合で、使わない |
| T3 | アプリの構成 | 1 つのリポジトリに、サーバー（Fastify）と画面（React、Vite でビルド）を置く。サーバーが画面のファイルも配り、1 つのコマンドで起動する。画面とサーバーは、C8 の OpenAPI の操作でやりとりする（Q1: A） | C8 が OpenAPI。突き合わせのテスト（u8）が同じ操作を呼べる。部品ライブラリを使える | Next.js（C8 への合わせ込みの手間）、サーバーが HTML を作る（Enter の動き・一覧の細かい動きを自分で書く量が増える） |
| T4 | 保存先 | SQLite（1 つのファイル。ライブラリは better-sqlite3）。番号の振り方は、`BEGIN IMMEDIATE` で書き込みを始めた 1 つの取引の中で行い、一意の制約（UNIQUE）を後ろ盾にする（NFR2。u4〜u6 が使う） | 旧アプリと同じ種類。取り込みが素直。別のサーバーが要らない（Q2: A） | PostgreSQL（別のサーバーが要る。この規模には重い）。Node 組み込みの `node:sqlite`（Node 24 の時点で、実験的な機能の扱いが残っており、API が変わりうるため。better-sqlite3 は、同期の API で取引を書きやすい。安定したら見直す）[assumption: 版の状態は、コード生成の最初に、公式の文書で確かめる] |
| T5 | 10 進数 | decimal.js。丸めは ROUND_HALF_UP（0 から遠ざかる向き。旧アプリの AwayFromZero に合わせる）。精度は、旧アプリの 28 桁を目安に設定する。u2 で確定する | NFR1。JavaScript の通常の数値（2 進の浮動小数点）は、計算に使わない | big.js（丸めの方式の指定が少ない）、BigInt の自作（桁の管理が複雑） |
| T14 | 10 進数の保存と受け渡し（全ユニットに適用） | SQLite には TEXT（10 進の文字列）で保存する。C8 の JSON では文字列で受け渡す。decimal.js の値との変換だけを行う層を 1 か所に置き、数値（number）への変換を ESLint の規則で禁止する（`reliability-requirements.md` NFR1.1・NFR1.2） | SQLite に厳密な 10 進の型がなく、REAL や number を通すと、NFR1（2 進の浮動小数点を使わない）が破れる | 整数のスケール値（桁の違う欄で、変換の誤りが起きやすい）、REAL（NFR1 に反する） |
| T6 | 入力の検査と、OpenAPI | スキーマで、入力の検査と OpenAPI の元を兼ねる（Zod と、Fastify の型つきプラグイン、OpenAPI の生成）。C8 の操作の一覧と、実装が、食い違わないようにする。すべての失敗は、共通のエラー処理で C0 の `Result` に揃える（Fastify の既定の応答を使わない。`security-requirements.md` NFR8.19）。生成した OpenAPI と C8 を突き合わせるテストを置く（NFR8.20） | C8 の OpenAPI。入力の検査を、サーバー側で必ず行う（NFR8.13） | 検査と OpenAPI を別々に書く（食い違う恐れ） |
| T7 | パスワード | Node.js 標準の scrypt（塩 16 バイト以上、鍵の長さ 64 バイト、N は 2^15 以上、r=8、p=1。比較は `timingSafeEqual`。`maxmem` を 64MB 以上に設定する（Node の既定では N=2^15・r=8 が足りないため）。N は 2^15 を下げない。ログインが NFR3.3 を超えるときは、先に NFR3.3 の目標を見直す）。外部のライブラリは使わない | 依存が少ない。Windows で、ネイティブの追加の準備が要らない（Argon2 は、ビルドの準備が要る場合がある） | Argon2id（推奨度は高いが、追加の依存）、bcrypt（72 バイトの制限、追加の依存） |
| T8 | Session | サーバーのメモリ。Cookie（HttpOnly・SameSite=Strict）に識別子。保存先は、小さな窓口（作る・取る・更新する・取り除く・掃除する）の後ろに置く。時刻を差し替えるテストのために要る。データベース版は作らない（Q3: A）。同時の Session は 100 個まで、10 分ごとに掃除する（NFR7.1・NFR7.11） | 利用者 2 人、自分の PC。簡単で、期限切れ・無効化がすぐ反映できる | データベースに保存（再起動でも残るが、掃除の仕組みが要る）、JWT（無操作の数え直しと無効化に、追加の仕組みが要る） |
| T9 | 画面の部品 | React。部品ライブラリは、NFR Design で決める（`design-system-mapping.md` の「部品ライブラリ前提」） | キーボード操作・色だけに頼らない表示の要件（NFR4）を満たす部品が必要 | — |
| T10 | テスト | Vitest（単体・サーバー操作・画面の部品）。サーバー操作は、Fastify の inject で HTTP を通さずに呼ぶ。画面の部品は、Testing Library。カバレッジは、行 80% 以上。ブラウザを動かす通しのテスト（E2E）は、`npm run check` に含めず、Build and Test の段階で別に動かす（Q4: A） | チームの進め方（NFR6: test-after、手元で実行、80%） | Jest（Vite との相性が劣る）、Playwright を含める（ブラウザの取得が要り、時間が長い） |
| T11 | 記録（ログ） | Fastify 標準の構造化ログ（pino）。伏せる設定（redaction）を入れる（`observability-requirements.md`） | 依存が増えない | 別のログのライブラリ（追加の依存） |
| T12 | 確認コマンド | `npm run check` = 型チェック（tsc）・ESLint・Prettier の確認・ビルド（vite build）・Vitest（カバレッジつき。画面のファイルの大きさのテストを含む）。u1 のコード生成で作る | 本人が承認した確認コマンド | — |
| T13 | 設定 | 環境変数。必須の秘密は、環境変数だけ。リポジトリには `.env.example`（名前だけ）を置き、`.env` は置かない（`.gitignore`） | NFR5、NFR8、project.md の決まり | 設定ファイル（秘密が入るおそれ） |

## 使わないと決めたもの

- インターネットへの公開・ステージング・本番の仕組み・CI・コンテナ・クラウド（NFR7、チームの進め方の Deployment）。
- メトリクス・追跡の仕組み（`observability-requirements.md`）。

## 影響

- **全ユニット（u2〜u8）**: 10 進数は、T14 に従う（計算は decimal.js、保存は TEXT、C8 は文字列、number に変換しない）。u2・u3 は、桁の多い値の往復（保存して読み直す、JSON で往復する）で値が変わらないテストを置く。u8 の突き合わせは、この往復を前提にする。

- u2-calculation は、T5 の decimal.js を使う。u2 は、何も必要としない（依存の関係）ので、u1 の部品を使わず、小さなパッケージとして作る。[assumption]
- u3〜u6 は、T4 の SQLite（better-sqlite3）に保存し、番号の振り方（最大＋1）は、1 つの取引の中で行う（SQLite は、同時に書けるのが 1 つなので、取引の中で番号を振れば、重複しない）。
- u7 は、T3 のサーバー側で、帳票の中身を作り、画面（React）が表示・印刷する。
- u8 は、T4 のデータベースへ、アプリを止めて取り込む。突き合わせは、C8 の操作（帳票の中身）を呼ぶ。

## Sources

- [Q1]〜[Q4]（`nfr-requirements-questions.md`）。`team-practices.md`。`requirements.md` の NFR1・NFR3〜NFR8。`contract-summary.md`。
- この PC の Node.js のバージョン（24 系）と npm（11 系）を確かめた。

## Assumptions & Open Questions

- ライブラリの版は、コード生成のときに、そのときの安定版を選び、`package.json` で固定する。[assumption]
- 画面の部品ライブラリ（T9）は、NFR Design で決める。[assumption]
- decimal.js の精度と、旧アプリの decimal（28 桁）の違いは、u2 で、正解の数値で確かめる。[assumption]
- better-sqlite3 は、ネイティブの部品を含む。この PC で、導入できることを、コード生成の最初に確かめる。[assumption]
