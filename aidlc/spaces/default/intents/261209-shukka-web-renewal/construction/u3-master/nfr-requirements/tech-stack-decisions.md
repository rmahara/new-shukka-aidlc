# 使う技術の決定 — u3-master

元になった資料: u1 の `tech-stack-decisions.md`（T1〜T14。全ユニットに適用）、u2 の `tech-stack-decisions.md`（T15〜T20）、`functional-design/rules.md`・`entities.md`、このユニットの `security-requirements.md`・`performance-requirements.md`・`reliability-requirements.md`。

u3 は、u1 の決定（TypeScript・Node.js・Fastify・React・SQLite〔better-sqlite3〕・Zod・pino・Vitest・decimal.js）をそのまま使う。ここでは、u3 で新しく決めることだけを書く。

## 決定の一覧

| # | 分野 | 決定 | 理由 | 検討した別の案 |
|---|---|---|---|---|
| T21 | 保存先の表 | `src/server/db/schema.ts` に、u3 の表（契約・配合・配合のビン別の値・計量ビン・会社名と工場名・合否判定基準と差の桁）を足す。`CREATE TABLE IF NOT EXISTS` を、起動のたびに実行する（u1 の `ensureSchema` を拡張）。10 進の値は TEXT。識別子の一意は、大文字小文字を同一視する照合（`COLLATE NOCASE`）の一意の制約（UNIQUE）で、保存先でも守る | NFR1.7・NFR2.2・NFR7.15。コードの文字は半角英数字だけなので、`NOCASE`（英字の大文字小文字だけを同一視）で足りる | 移行の道具（マイグレーション）を入れる（この規模では過剰。u1 の `ensureSchema` で足りる） |
| T22 | 設定の表 | 会社名・工場名と、基準・差の桁は、それぞれ 1 行だけの表（行の固定の識別子 `company`・`report-criteria`）にする。旧アプリの「キーと値」の表（M_SETTEI）は、真似ない。取り込み（C9）は、旧アプリの値を、この 2 つの表の項目に写す | ADR-005（設定は、マスタと別の部品）。項目ごとに型・桁の検査ができる | 「キーと値」の表（旧アプリと同じ。型の検査が弱くなる） |
| T23 | 見張り（C7）の実装 | 見張りの口は、`src/server/master/` に置く小さな登録の仕組み（種類ごとの見張りの配列と、足し合わせ）。見張りは、同期の関数（キーを受け取り、件数の配列を返す）で、同じデータベースの接続を使う。書き込みの取引（T4 の `BEGIN IMMEDIATE`）の中で、確認と保存を続ける。起動の確認は、「種類ごとの、期待する登録者」の表と、アプリに組み込まれたユニットの一覧を比べる | BR10.5・BR16.2・BR16.3。better-sqlite3 は同期の API で、1 つの接続を共有するため、取引を見張りに渡す必要がない | 見張りが自分の接続を持つ（取引の外で数えることになり、確認と保存がずれる）。イベントの仕組み（同期の確認に向かない） |
| T24 | 入力の検査 | Zod のスキーマで、型・必須・文字数・桁を検査する（u1 T6）。10 進の入力は、u2 の C2 に渡す前に、先頭の不要な 0 を直す関数を、u3 に 1 つ置く（`007` → `7`）。数値の変換は、10 進の文字のまま行う（number にしない。T14） | BR10.3・BR13.1・BR13.2。u2 は、先頭の不要な 0 を失敗にする（C2） | 検査を手で書く（OpenAPI と食い違う恐れ） |
| T25 | 画面 | u1 の共通の枠（C10）と React で、S-6a〜S-6d を作る。部品ライブラリは、u1 の NFR Design の決定（T9）に従う。表（一覧・配合のビン別の表）は、横スクロールの入れ物に入れる（NFR3.6）。配合の画面の「未反映」の状態は、画面が持つ（サーバーは持たない） | NFR3・NFR4、functional-spec.md の W4 | 画面の状態をサーバーに持たせる（反映済みかの確認は、サーバーが値から行う BR12.4 で足りる） |
| T26 | テスト | Vitest。サーバーの操作は、Fastify の `inject` で呼ぶ（u1 T10）。見張りの口は、テスト用の見張りを登録して確かめる。時間の目標（NFR9.2・NFR9.4・NFR9.5）は、直列の `timing` の実行に入れ、カバレッジの計測なしで測る（u2 と同じ）。u3 のコードの行カバレッジは 80% 以上（`vitest.config.ts` に u3 の下限を足す） | NFR6、team.md（test-after） | 見張りを本物の u4・u6 で確かめる（まだ存在しない。結合は u4・u6 の作成で行う） |

## 使わないと決めたもの

- 新しい依存の追加。u3 は、u1・u2 の依存（Fastify・Zod・better-sqlite3・decimal.js・React など）だけで作る。
- 設定のキーと値の表（旧アプリ）、マイグレーションの道具、ページ分けの仕組み。

## 影響

- u4・u6: 起動のときに、u3 の口に、見張りを登録する（C7）。登録の関数の形は、`src/server/master/` の公開の入口で決める。
- u7: C3 の `getMixesAndContracts` を使う（NFR9.3）。
- u8: u3 の表の形（T21・T22）に、元の値のまま取り込む（C9）。取り込みのときは、比率 0 の行を空欄にする。

## Sources

- u1 の `tech-stack-decisions.md`（T1〜T14）。u2 の `tech-stack-decisions.md`（T15〜T20）。`rules.md` の BR10.5・BR12.4・BR13.1・BR13.2・BR16.2・BR16.3。`contract-summary.md` の C3・C7・C9・C10。

## Assumptions & Open Questions

- `COLLATE NOCASE` は、英字（ASCII）だけの大文字小文字を同一視する。コードは半角英数字とハイフンだけなので足りる。ビン記号も半角英数字。[assumption]
- 起動の確認の、「アプリに組み込まれたユニットの一覧」の持ち方は、NFR Design で決める。[assumption]
- 見張りの口の置き場所（`src/server/master/`）は、NFR Design で、u4・u6 から使いやすい形に確かめる。[assumption]
