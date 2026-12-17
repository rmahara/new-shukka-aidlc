# 安全（認証・入力・ログ・依存）のテストの手順 — u1〜u8

テスト方針は Standard なので、この文書は必須ではない。認証・入力の検査・ログに値を出さない・依存・本番への混入の防止は、ユニットごとにテストがある。実行の仕方と、**今回の結果**を書いた。SAST・DAST などの外部の道具は使っていない（要件にない。新しいライブラリは入れない）。

## テストの道具と設定

- Vitest（サーバー: Node。画面: jsdom）。禁止の規則（`Number` への変換・SQL の文字列の連結・`dangerouslySetInnerHTML`・`eval` など）は、ESLint の Node API で、メモリ上の文字列を検査するテスト（各ユニットの `lintRules.test.ts`）と、`eslint .`（`npm run check` の中）で確かめる。
- 依存の脆弱性は `npm audit`（`npm run check` には含まれない）。

## 実行するコマンド

```
npm run check      # R1: ESLint・型・全テスト。下の「安全のテスト」を含む
npm audit          # RA: 依存の脆弱性
npx vitest run tests/u1/server tests/u3/server/apiSecurity.test.ts   # 認証と共通の守りだけを見るとき
```

## 安全のテストの対応（実行した結果）

| 守るもの | NFR | テスト | 場所 | 結果 |
|---|---|---|---|---|
| パスワード（scrypt・塩・定数時間の比較）・ログインの失敗を区別しない・ダミーの照合 | u1 NFR8.1・8.3 | `tests/u1/server/passwordService.test.ts`・`authService.test.ts`・`api.test.ts`・`apiHardening.test.ts` | Node | 成功 |
| Session（128 ビット・Cookie の属性・30 分の無操作・100 個の上限・再起動で無効） | u1 NFR8.4・8.5・7.1・7.6 | `sessionStore.test.ts`・`api.test.ts`・`startup.test.ts`（別プロセス） | Node | 成功 |
| 入口の確認（API すべて）・管理者だけの操作・Origin の確認・応答の見出し | u1 NFR8.6〜8.8・8.10・8.11、u3 NFR8.24・8.25・8.28 | `apiHardening.test.ts`・`api.test.ts`、`tests/u3/server/apiSecurity.test.ts` | Node | 成功 |
| 値の検査（サーバー側）・SQL のパラメーター・応答に内部の情報を出さない | u1〜u7 の NFR8.x | 各ユニットの `api.test.ts`・`validation.test.ts`・`lintRules.test.ts` | Node | 成功 |
| ログに値を出さない（パスワード・Session・車番・製造量・計量値・会社名など）・伏せ字 | u1 NFR8.2・8.17、u3〜u7 の記録の NFR | `startup.test.ts`・`apiSecurity.test.ts`・`logging.test.ts`（u4〜u6）・`api.test.ts`・`unitWeighing.test.ts`（u7） | Node | 成功 |
| 起動の既定は自分の PC だけ（`127.0.0.1`） | u1 NFR8.9 | `startup.test.ts` | Node | 成功 |
| 10 進の計算・u2 の入力の検査・動的な実行の禁止 | u2 NFR8.21〜8.23 | `tests/u2/validation.test.ts`・`lintRules.test.ts` | Node | 成功 |
| 開発用の道具: 場所の拒否・旧 DB を変えない・既存データを上書きしない・値を出さない・本番から読み込まれない・外へ通信しない | u8 NFR8.67〜8.77 | `tests/u8/guards/*`・`import/importGuards.test.ts`・`reconcile/reconcileSafety.test.ts`・`reconcileCompleteness.test.ts` | Node | 成功 |
| 依存の既知の脆弱性 | u1 NFR8.14、u2 NFR8.23 | `npm audit` | — | `found 0 vulnerabilities`（RA） |
| 画面の XSS（`<script>`・`<img onerror>` を含む架空の値が、文字としてそのまま出る） | u7 の画面 | `tests/u7/web/*.test.tsx` | jsdom（DOM エミュレータ） | 成功 |

- 画面の XSS・保護された画面の見えなさ（ログアウト後の戻る）は、jsdom の確認で、実ブラウザでの確認ではない。

## 手の確認（利用者。実データの混入。コミットの前）

- `project.md` の Mandated: 記録（コミット）の前に、サンプルデータに実データが混ざっていないかを確かめる。u8 の `unit-test-instructions.md`「実データの確認の手順」1〜5。
- 旧 DB のサンプルの中身が架空であることの目視（取り込みの前。`--confirmed-fictional` を付ける前提）は、利用者の作業（Matrix の `u8/NFR8.75(b)`）。この段階では実行していない。
- 今回書いた文書と、`src/`・`tests/`・`tools/` の語の検索（会社名らしい語）の結果は、`test-results.md` に書いた。

## 秘密の値

- ソース（`src/`・`tools/`）で、`password`・`secret`・`token`・`apikey` に文字列を代入する書き方を検索した。ヒットなし。`.env` はリポジトリに入れない（`.gitignore` 済み）。`.env.example` は名前だけ。

## Sources

- `nfr-requirements/security-requirements.md`（u1〜u8）、`nfr-design/security-design.md`（u1〜u8）。
- `code-generation/unit-test-instructions.md`・`code-generation-plan.md`・`code-summary.md`（u1〜u8）。
- 実行: R1・RA・RU1〜RU8（`test-results.md`）。

## Assumptions & Open Questions

- 認証・安全の確認は、ローカルの PC の 2 人の利用者を前提にした範囲（`127.0.0.1` だけで待ち受け）。他の PC から見せる運用にするときは、HTTPS（Cookie の `Secure`）・入力の制限の見直しが要る（u1 NFR8.4）。[assumption]

## Review

- 表の結果は、R1・RA・RU の出力による。ファイル名は、NFR の「確かめ方」の欄とテストの題で照らした。
