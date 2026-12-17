# 観測性の設計 — u1-foundation

元になった資料: `nfr-requirements/observability-requirements.md`（NFR8.15〜NFR8.18・NFR7.10）、`security-requirements.md`（NFR8.2）、`tech-stack-decisions.md`（T11）。

監視の仕組み（メトリクス・追跡・警告・ダッシュボード・health check）は設けない。設計するのは、記録（ログ）だけ。

## 1. 出力の経路（NFR8.15・NFR8.17）

| 経路 | 出すもの | 出さないもの |
|---|---|---|
| 標準出力（stdout） | 構造化ログ（1 行 1 件の JSON）だけ | パスワード・Session の識別子・環境変数の値・要求の本文 |
| 標準エラー（stderr） | 起動の失敗の理由（値は含めない）。起動時の乱数のパスワードを 1 回だけ（BR1.2） | ログの仕組みを通したものは出さない |

- ログの仕組みは、stdout だけを出力先にする。stderr には書かない。アプリは、ログをファイルに書かない（stdout をファイルへ流すのは、起動する側の責任。パスワードは stdout に入らないので、流しても漏れない）。
- 起動の手順（README）に、「stderr をファイルや共有の場所に流さない」と書く。

## 2. ログの形（NFR8.15・NFR8.16・NFR8.18）

- 土台は、Fastify 標準の pino。1 行 1 件の JSON で、時刻・水準・イベント名・requestId・利用者名（分かるとき）・結果を持つ。
- 要求ごとに requestId を作り、その要求の全ログに揃える。unexpected の応答では、画面の文には出さず、ログとの対応づけのために応答の `details.requestId` に入れる。
- 記録するイベント: ログインの成功・失敗、ログアウト、無操作での期限切れ、拒否（unauthenticated・forbidden）、起動・停止、想定外の失敗（unexpected。詳細つき）。

| イベント | 水準 | 主な項目 |
|---|---|---|
| `auth.login.success` | info | 利用者名 |
| `auth.login.failure` | warn | （理由は区別しない。入力された利用者名は記録しない） |
| `auth.logout` | info | 利用者名 |
| `auth.session.expired` | info | 利用者名 |
| `auth.denied` | warn | 理由（unauthenticated / forbidden）、操作の場所 |
| `app.start` / `app.stop` | info | 待ち受けのアドレス（パスワードは含めない） |
| `app.unexpected` | error | requestId、例外の内容（値の秘密は伏せる） |

## 3. 秘密を伏せる設計（NFR8.17）

- pino の `redact` で、次の項目を伏せる: `req.headers.cookie`、`req.headers.authorization`、`res.headers["set-cookie"]`、要求の本文（`req.body`）、`password`・`passwordHash`・`sessionId` を含む項目。要求のログは、本文を最初から含めない形（`req` の項目を、場所・メソッド・requestId だけに絞る）にする。
- 確かめ方: 起動・ログインの成功と失敗のテストで、stdout と stderr を別々に取り、stdout に、パスワード・Session の識別子が含まれず、stderr には乱数のパスワードが 1 回だけ含まれること（NFR8.2・NFR8.17）。

## 4. 水準の切り替え（NFR7.10）

- 環境変数（例: `LOG_LEVEL`）で、info・warn・error・silent を切り替える。既定は info。テストの実行では silent にできる。warn にしたとき、info が出ないことをテストで確かめる。

## 5. 設けないもの

- メトリクス・追跡（トレース）・警告・ダッシュボード・health check の操作・ログの保存期間とローテーション。必要になったら、`logical-components.md` の「ログ」の部品の後ろに足す。

## Sources

- `observability-requirements.md` の NFR8.15〜NFR8.18・NFR7.10。`security-requirements.md` の NFR8.2。`tech-stack-decisions.md` の T11。

## Assumptions & Open Questions

- 要求の識別子を応答の `details.requestId` に入れる点は、C0 の `errors.details` の使い方の範囲内とみなす。C0 を変えない。[assumption]
