# 論理的な部品の一覧 — u1-foundation

元になった資料: `security-design.md`・`performance-design.md`・`scalability-design.md`・`reliability-design.md`・`observability-design.md`（同じ `nfr-design/` 内）、`tech-stack-decisions.md`（T3〜T14）。

ここは、NFR の設計が、どの部品のどこに効くかの一覧。インフラの設計（次の段階）は、これを手がかりにする。クラウドの部品は使わない（自分の PC で、1 つのプロセス）。

## 1. 部品の一覧

| 部品 | 置き場所 | 役割 | 効く設計 | 失敗の範囲（影響） |
|---|---|---|---|---|
| App（サーバーのプロセス） | サーバー | Fastify を起動し、API と画面のファイルを配る。起動と停止の手順を持つ | 起動・停止（信頼性 §1・§2） | プロセス全体。止まると全員使えない |
| RequestPipeline | サーバー | requestId → Origin の確認 → Session の確認 → 入力の検査 → 権限の確認 → Result 化（共通の流れ） | 安全 §1・§5、観測 §2 | 1 つの要求。例外は unexpected にとどめる |
| SessionStore | サーバー（メモリ） | Session の作成・取得・更新・取り除き・掃除。時計は差し替え可。上限 100 | 安全 §2、拡張 §2 | 再起動で全消去（仕様） |
| PasswordService | サーバー | scrypt のハッシュ・照合（ダミーの照合を含む）。乱数のパスワードの生成 | 安全 §2 | 1 つのログイン要求 |
| UserStore | サーバー（SQLite） | User の 2 行の保存・取得 | 信頼性 §1 | 起動時に作り直せる |
| AuthService | サーバー | login・logout・me・requireAdmin の判断（BR1.x・BR2.x） | 安全 §1 | 1 つの要求 |
| ErrorMapper | サーバー | すべての失敗を C0 の Result と C8 の HTTP の状態に揃える | 安全 §5 | 1 つの要求 |
| Logger | サーバー | stdout への構造化ログ。秘密を伏せる。水準の切り替え | 観測 §1〜§4 | ログが出ないだけ。操作は続く |
| StartupNotice | サーバー | 起動時の乱数のパスワードを、stderr へ 1 回だけ出す | 安全 §2、観測 §1 | 起動時のみ |
| DecimalCodec（共通の決まりの置き場） | サーバー（共通） | 10 進数の、文字列と decimal.js の値の変換。number を通さない。決まりは u1 が置き、実装は、最初にデータを持つ u3 が作る（u2 は使わず、直接 decimal.js） | 信頼性 §4 | u3 以降が使う |
| ScreenFrame と部品群 | 画面（React） | 共通の枠・入力の検査（InputChecks）・StatusMessage・ダイアログ。見た目のない部品＋自分の CSS | 性能 §2・§3（[Q1] B） | 画面。API は別 |
| AuthGate（画面側） | 画面 | 401 でログイン画面へ移動し、戻り先を安全に扱う（BR1.10） | 安全 §1 | 画面 |

## 2. 失敗の範囲と影響（blast radius）

- 失敗の単位は 2 つだけ: ①1 つの要求（例外は、その応答の unexpected にとどめる）、②プロセス全体（起動の失敗・未処理の例外で、止まる）。
- 部品間は、同じプロセスの中の関数の呼び出し。ネットワーク越しの呼び出しはない（画面とサーバーの間は C8 の HTTP のみ）。再試行・サーキットブレーカーは要らない。

## 3. 共有の資源

| 資源 | 使う部品 | 注意 |
|---|---|---|
| SQLite のファイル | UserStore（u1）、u3 以降のデータの層 | 同時に書けるのは 1 つ。書き込みは `BEGIN IMMEDIATE`（T4）。ファイルは `.gitignore` に入れる |
| メモリ上の Session | SessionStore | 1 つのプロセスの中だけ |
| 環境変数 | App・PasswordService | 秘密を含む。リポジトリに置かず、ログに出さない |
| 時計 | SessionStore・掃除 | テストで差し替える |

## 4. 他のユニットとの境界

- u2 は、u1 の部品に依存しない（Result を使わない。C2）。u3 以降は、RequestPipeline・ErrorMapper・Logger・DecimalCodec・ScreenFrame を使う。
- u3 以降の操作は、操作の宣言（認証の要否・必要な権限）を 1 か所に書き、RequestPipeline がそれに従って通す。C8 の操作の一覧と、実装が食い違わないよう、突き合わせのテスト（NFR8.20）を各ユニットが足す。

## Sources

- 同じ `nfr-design/` の 5 つの設計。`tech-stack-decisions.md` の T3〜T14。`contract-summary.md` の C0・C2・C8・C10。

## Assumptions & Open Questions

- 部品の名前は、設計上の呼び名。コード生成で、ファイルの構成に落とすとき、名前を変えてよい。[assumption]
