# ビルドの手順 — 出荷処理の Web システム（u1〜u8 全体）

実行日: 2026-12-17。作業の場所はワークスペースの根（`D:\_source\_work\hikiai\20261223-ai\new-shukka-aidlc`）。テストは手元で実行する（`team.md`。自動の実行〔CI〕は、この段階では使わない）。

## 前提の環境

- Node.js 22 以上と npm。今回の実行は Node 24.22.3・npm 11.19.1・Windows 11（論理 24 コア）。
- 外部のサービス・ローカルのサービス（データベースの常駐など）は要らない。保存先は SQLite のファイル（`better-sqlite3`）で、アプリが開く。
- ネットワークは、依存の取得（`npm install`）と `npm audit` のときだけ使う。

## 依存の取り込み

```
npm install
```

- `package-lock.json` の版で入る。今回は、新しいライブラリを足していない（`package.json` は変更していない）。
- `npm audit` の結果（0 件）は、`test-results.md` に記録した。

## 環境の設定

- 秘密の値は、リポジトリに入れない。`.env.example` は、名前だけのひな型（`ADMIN_PASSWORD`・`USER_PASSWORD`・`PORT`・`HOST`・`LOG_LEVEL`・`DB_PATH`・`ALLOWED_ORIGINS`）。実際の値は `.env`（`.gitignore` 済み）か環境変数で渡す。
- ビルドとテストには、環境変数は要らない（テストは、乱数のパスワード・メモリ上または一時のデータベース・空きポートを自分で用意する）。
- 旧システムの取り込み・突き合わせ（u8）の作業用の置き場所は `local-data/`（`.gitignore` 済み）。テストがこの下に一時のフォルダを作り、終了時に片付ける。

## ビルドと検査の実行（1 つのコマンド）

```
npm run check
```

中身は、次の順に実行する（途中で失敗したら、そこで止まる）。

1. `npm run typecheck`: `tsc -p tsconfig.server.json && tsc -p tsconfig.web.json`
2. `npm run lint`: `eslint .`
3. `npm run format:check`: `prettier --check .`
4. `npm run build`: `vite build`（画面のファイルを `dist/web` に作る）
5. `npm run test:coverage`: `vitest run --coverage`（カバレッジの下限は `vitest.config.ts` に置いてある。下限を割ると、この工程が失敗する）

所要時間は、約 3 分 40 秒〜6 分（今回: 15:54:11〜16:00:00。うち Vitest が 270.2 秒。別のプロジェクトのテストが同じ PC で動いていた間は遅い。静かなときは 3 分 40 秒）。2 分を超えるので、バックグラウンドで実行して完了を待つ。

`npm run check` には `npm audit` が含まれない。別に 1 回実行する。

```
npm audit
```

## ビルドの確認

- 終了コードが 0 であること。
- `vite build` が `✓ built in …` で終わり、`dist/web/index.html` と `dist/web/assets/` ができること。最初に読む塊（`index-*.js`）は 272.24 kB、CSS は 2.60 kB（NFR3.5 の 500KB 以内。`tests/u1/server/bundleSize.test.ts` も確かめる）。
- Vitest の最後に `Test Files … passed`・`Tests … passed` が出て、`FAIL` がないこと。
- カバレッジの要約に、全体の行カバレッジ（80% 以上）が出ること。

## 起動の確認（手元。参考）

```
npm run build
npm start
```

- 既定は `http://127.0.0.1:3000`。`admin`（管理者）・`user`（一般）でログインする。パスワードを環境変数で渡さないと、乱数のパスワードが標準エラーに 1 回だけ出る。
- 起動そのもの（5 秒以内・設定の誤りで止まる・再起動で Session が無効になる）は `tests/u1/server/startup.test.ts` が、別プロセスで確かめる。この段階では、ブラウザでの起動の目視はしていない（`build-and-test-summary.md` の Unverified を参照）。

## 開発用の 2 つのコマンド（u8。ビルドには含まれない）

```
npm run import:legacy -- --legacy <旧 DB のコピー> --target local-data/<名前>.db --confirmed-fictional [--expect-sample-counts]
npm run compare:legacy -- --target local-data/<名前>.db --truth local-data/<控え>.json [--allow-partial]
```

- どちらも、利用者が手元の PC で、旧アプリのサンプルに対して行う作業（`unit-test-instructions.md`〔u8〕の「手の確認の手順」）。この段階では実行していない。テストは、架空の見本を自分で作って、同じ道具を通す。
- `nfr-requirements` の NFR4.8 の文面は `npm run reconcile` と書くが、実際の script 名は `compare:legacy`（`package.json`・`README.md`）。文面の食い違いとして記録した（`build-and-test-summary.md` の Known limitations）。

## 失敗したときの手がかり

| 症状 | 原因の見方 |
|---|---|
| `tsc` の失敗 | `tsconfig.server.json` と `tsconfig.web.json` の `include` に、新しい場所（`tools`・`tests/uN`）が入っているか。型は `npx tsc -p tsconfig.server.json --noEmit` で個別に見る。 |
| ESLint の失敗 | 禁止の規則（10 進を `Number` に変える・`eval` などの動的な実行・`src/**` から `tools/**` の読み込み など）に当たっている。`eslint.config.js` の区画を見る。 |
| Prettier の失敗 | `npm run format` で直す（`.prettierignore` は `local-data/` などを除く）。 |
| カバレッジの下限の失敗 | 出力の `ERROR: Coverage for lines (…) does not meet …` の行が、どの区画（全体・`src/calc/**`・`src/server/master/**` など）かを示す。下限は下げない。 |
| 画面のテストの時間切れ（`findBy…` が待ちきれない） | 全体実行の負荷で起きたことがある（u5・u6 の報告）。`tests/u1/web/setup.ts` の `asyncUtilTimeout`（5000 ミリ秒）で吸収している。期待の値は変えない。再実行の前に、ほかの重い処理が動いていないかを見る。 |
| 時間のテストの失敗（`npx vitest run --project timing`） | 機械の負荷の影響を受ける（u2 の 1 伝票は余裕が小さく、同じ PC で別の重い処理が動くと実際に割れた）。ほかの重い処理（別のプロジェクトのテストを含む）を止め、CPU の負荷と動いているプロセスを記録してから測る。目標の値は下げない。`test-results.md` の「時間のテスト」と `## Loop-Back Log` に、これまでの経過を書いた。 |
| `tests/u8` の `local-data/` の拒否（終了コード 2） | `.gitignore` に `local-data/` があるか（`git check-ignore -v local-data/x`）。 |
| `better-sqlite3` の読み込みの失敗 | Node の版が変わると、ネイティブの部品の作り直しが要る（`npm rebuild better-sqlite3`）。 |

## Sources

- `code-generation/code-generation-plan.md`（u1〜u8。`## Testing Contract` は 8 つとも同じ内容）、`code-generation/unit-test-instructions.md`（u1〜u8。コマンドの出どころ）、`code-generation/code-summary.md`（u1〜u8。実装の要約と、各ユニットで実測した値）。
- `package.json`（scripts）、`vitest.config.ts`（project と閾値）、`.env.example`、`README.md`。
- 実行の結果: `npm run check`・`npm audit`（`test-results.md`）。

## Assumptions & Open Questions

- 手順の「所要時間」は、今回の 1 回の実測で、機械の状態によって変わる。[assumption]
- `npm run check` に `npm audit` を足すかどうかは決めていない（今回は別に 1 回実行した）。足す場合は、ネットワークが要る点を依頼者が判断する。[assumption]

## Review

- 実行した手順（`npm run check`・`npm audit`）は、すべて終了コード 0。手順の文面は、実際の `package.json` の scripts と照らして書いた。
