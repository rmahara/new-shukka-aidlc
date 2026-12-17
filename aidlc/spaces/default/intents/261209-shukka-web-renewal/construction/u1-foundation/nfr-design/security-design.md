# 安全の設計 — u1-foundation

元になった資料: `nfr-requirements/security-requirements.md`（NFR8.x・NFR5.1）、`observability-requirements.md`、`tech-stack-decisions.md`（T3・T7・T8・T13）、`functional-design/functional-spec.md`・`rules.md`（BR1.x・BR2.x・BR3.x）、`contract-summary.md`（C0・C1・C8）。

## 設計の方針

- 防御は 3 層に分ける: ①入口（Session の確認と Origin の確認。全 API に一律）、②操作ごとの入力の検査（スキーマ）、③権限の確認（requireAdmin）。画面側の検査と表示の制御は、使いやすさのためで、防御に数えない。
- 利用者は 2 人、自分の PC。ネットワークへの公開を前提にしない（NFR7）。そのため、総当たりの対策・HTTPS は入れず、公開するときに足す箇所だけ、設計に印を付ける（下の「公開するときに足す箇所」）。

## 1. 要求の処理の流れ（入口から操作まで）

Fastify の `onRequest` から順に、次の部品を通す。順番は固定する。

```
要求 → [requestId 付与] → [Origin の確認] → [Session の確認] → [入力の検査] → [権限の確認] → 操作 → [Result 化] → 応答（安全の見出しつき）
```

| 順 | 部品 | 働き | 失敗のとき | 要件 |
|---|---|---|---|---|
| 1 | requestId 付与 | 要求ごとの識別子を作り、ログに揃える | — | NFR8.18 |
| 2 | Origin の確認 | 状態を変える操作（POST・PUT・DELETE）で、Origin の見出しがあれば、許可する Origin だけ受ける。見出しがなければ受ける（inject・u8・道具） | 403 forbidden | NFR8.8 |
| 3 | Session の確認 | Cookie の sessionId を Session の窓口で引く。有効なら lastActivityAt を現在にする（me は更新しない）。期限切れは取り除く | 401 unauthenticated（期限切れは details.reason = expired） | NFR8.5・NFR8.6 |
| 4 | 入力の検査 | OpenAPI と共用のスキーマ（Zod）で、形・長さ・範囲を検査する。10 進数は文字列として検査する | 400 invalid_input（欄の名前つき） | NFR8.13・NFR1.2 |
| 5 | 権限の確認 | 管理者だけの操作は requireAdmin を通す | 403 forbidden | NFR8.7 |
| 6 | Result 化 | 成功も失敗も C0 の `Result` に揃える。想定外の例外は unexpected（500）にし、詳細はログだけに残す | 500 unexpected | NFR8.19 |

- 3 の動きは、操作ごとの宣言 `auth` で決める。宣言は、操作の定義（ルート）に 1 か所だけ書き、C8 の操作の一覧と突き合わせて確かめる（NFR8.20）。値は 4 つ:

| auth | Session の確認 | 更新（lastActivityAt） | 未ログイン・期限切れ | 使う操作 |
|---|---|---|---|---|
| `none` | しない | しない | 通す | login（ログイン済みでも、新しい sessionId を作って置き換える） |
| `peek` | する | しない | 401（期限切れは reason = expired） | me（BR1.8: 更新しない） |
| `required` | する | する | 401 | logout（POST のみ。GET は受けない）、u3 以降の一般の操作 |
| `required-admin` | する | する | 401。role が administrator でなければ 403 | u3 以降の管理者だけの操作（requireAdmin） |

- role は、Session が持つ（`userName` と `role`。ログイン時に User から写す）。me と requireAdmin は、Session から読む（データベースを引かない）。
- Session は、`userName` と `role` を持つ（`entities.md` の Session には、コード生成のとき、`role` を足す。ログイン時に User から写した値で、BR2.x の判断に使う）。
- login の入力は、形の検査（4）では「文字列であること」だけを見る。本文の形が壊れている（JSON でない・項目がない・文字列でない）ときも、同じ 400 の応答（同じ文）に合流させる。空・空白だけ・存在しない利用者名・誤パスワードは、検査の失敗にせず、AuthService の中で、同じダミーの照合（§2）と同じ 400 の応答に合流させる（NFR8.3。「欄の名前つきの invalid_input」を返さない）。login 以外の操作は、4 で欄の名前つきの invalid_input を返す。
- 画面のファイル（静的）は、1〜6 の外で配る（誰でも取得できる。データを含めない）。画面の保護は、API の 401 と、画面側のログイン画面への移動で行う（NFR8.6）。
- 画面の直接のアドレス（ブックマーク・再読み込み・BR1.10 の戻り先）: `/api/` 以外の GET で、見つからない場所は、`index.html` を 200 で返す（画面側のルーターが扱う）。`/api/` 以下の見つからない場所は、JSON の 404（not_found）。`index.html` には `Cache-Control: no-cache`（毎回、更新を確かめる）。ハッシュ付きのファイルには長い期限（`performance-design.md` §2）。`index.html` の応答にも、§3 の見出しを付ける。

## 2. パスワードと Session

### パスワード（NFR8.1・NFR8.3）

- 保存: scrypt（塩 16 バイト以上、鍵 64 バイト、N=2^15、r=8、p=1、`maxmem` 64MB 以上）。保存するのは、パラメータ・塩・ハッシュを 1 つの文字列にしたもの。元の値は持たない。
- 照合: 保存した文字列を分解して、同じパラメータで再計算し、`timingSafeEqual` で比べる。
- ダミーのハッシュは、起動時に、本物と同じパラメータ（塩・N・r・p・鍵の長さ）で 1 回作っておき、使い回す。
- 利用者名が存在しない・空・空白だけのときも、ダミーのハッシュに対して、同じ回数（1 回）の scrypt を実行し、同じ応答（`invalid_input`、400、同じ文）を返す。照合の関数は、存在の有無で処理の形が変わらないように、1 つの関数にまとめる。
- 初期パスワード（BR1.2）: 環境変数があればそれを使う。なければ乱数（暗号用の乱数、16 文字以上）を作り、起動時に stderr へ 1 回だけ出す。ログの経路（stdout）には出さない。

### Session（NFR8.4・NFR8.5・NFR7.1・NFR7.11）

- sessionId は、暗号用の乱数 128 ビット以上（base64url）。ログインのたびに新しく作る。
- Cookie: `HttpOnly; SameSite=Strict; Path=/`。Secure は付けない（ローカルの HTTP のため。HTTPS にしたとき付ける）。期限は付けない（ブラウザを閉じると消える）。サーバー側の無操作 30 分（`>= 30 分`で期限切れ）が、期限の正になる。
- 保存先は、メモリ上の小さな窓口 `SessionStore`（作る・取る・更新する・取り除く・掃除する）の後ろに置く。時計も窓口から差し替えられるようにする（期限・掃除のテストのため）。
- 掃除: 10 分ごとに、期限切れを取り除く。同時の Session は 100 個まで。超えたら、最も古い無操作のものから取り除く。

## 3. 応答の見出し（NFR8.10・NFR8.11）

保護された API の応答に、次を付ける。画面のファイルの応答には、2〜4 を付ける。

1. `Cache-Control: no-store`（API の応答のみ。戻るで古い画面が見えないように）
2. `X-Content-Type-Options: nosniff`
3. `X-Frame-Options: DENY`（`frame-ancestors 'none'` も CSP に含める）
4. `Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`（画面の読み込み元を、同じ場所に限る。見た目のない部品が、実行時に style を差し込むため、style だけ `'unsafe-inline'` を許す。script は許さない）

## 4. 入力の検査と SQL（NFR8.13）

- すべての操作の入力は、スキーマで検査してから、操作に渡す。操作の中では、検査済みの型だけを扱う。
- SQL は、値を後から埋める形（プレースホルダー）だけで書く。文字列の連結で SQL を組み立てない。これを ESLint の規則（テンプレートリテラルの SQL の禁止）と、レビューの確認項目にする。
- 戻り先（BR1.10 / NFR8.12）は、`/` で始まり、`//`・`\`・`:` を含まないものだけ受ける、1 つの関数で検査する。それ以外は捨てて、メニューへ。
- 本文の大きさは 1MB まで（NFR8.19）。超えたときの Fastify の 413 は、C8 の状態の対応にないため、`invalid_input`（400）に揃える。

## 5. 失敗の応答（NFR8.19・NFR8.20）

- Fastify の `setErrorHandler` と `setNotFoundHandler` を 1 組だけ置き、検査の失敗・`/api/` 以下の存在しない場所・大きすぎる本文・想定外の例外を（`/api/` 以外の GET は、§1 のとおり `index.html` を返す）、すべて C0 の `Result` に揃える。HTTP の状態は、C8 の対応（400・401・403・404・409・500）に従う。
- 生成した OpenAPI と、`contract-summary.md` の C8 の操作の一覧を突き合わせるテストを置く（場所・メソッド・応答の状態）。

## 6. 秘密と公開リポジトリ（NFR5.1・NFR8.14）

- 設定は環境変数だけ。リポジトリには `.env.example`（名前だけ）を置き、`.env`・データベースのファイル（`*.db`・`*.sqlite`・`data/`）・ログのファイルは `.gitignore` に入れる。
- 起動時に、必須の設定がそろっているかを検査する（足りなければ、理由を stderr に出して止まる。値は出さない）。
- `npm audit` の高い重大度のものがない状態を、ユニット完了の確認に入れる（手元で実行。接続できなければ、飛ばしたことを記録する）。

## 7. 公開するときに足す箇所（今は作らない）

- 総当たりの対策（ロック・待ち時間）、HTTPS と Cookie の Secure、Origin の許可リストの厳格化。部品の位置は、上の流れの 2・3 の前後に入れられるようにしてある。

## Sources

- `security-requirements.md` の NFR8.1〜NFR8.14・NFR8.19・NFR8.20・NFR5.1。`observability-requirements.md` の NFR8.15〜NFR8.18。
- `tech-stack-decisions.md` の T3・T6・T7・T8・T13。`rules.md` の BR1.1〜BR1.10・BR2.1。
- [Q1]（`nfr-design-questions.md`）は、画面の部品の選び方で、この設計に直接は影響しない。

## Assumptions & Open Questions

- 許可する Origin の既定は、同じポートの `http://localhost:<port>` と `http://127.0.0.1:<port>` の両方と、開発のときの Vite のアドレスとする。ポート番号は、コード生成のときに決める。[assumption]
- 開発のとき、画面は Vite の開発サーバーが配り、API だけを Fastify が受ける（プロキシ）。そのため、Fastify の見出し（CSP など）は画面に効かない。開発のときの画面の確認は、ビルド後の配信（Fastify）でも、Build and Test で行う。[assumption]
