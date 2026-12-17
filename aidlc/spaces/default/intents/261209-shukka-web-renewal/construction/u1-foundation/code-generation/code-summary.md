# コード生成のまとめ — u1-foundation

## 作ったもの

- ログイン・ログアウト・権限・Session の土台（サーバー: Fastify、SQLite、TypeScript）。
- 全画面に共通の枠（React）、ログイン画面（S-0）、メニュー画面（S-1）。
- 設定: `package.json`、`tsconfig*.json`、`eslint.config.js`、`.prettierrc`、`.prettierignore`、`vite.config.ts`、`vitest.config.ts`、`.env.example`、`README.md`。
- `.gitignore` には、追記だけをした（`node_modules/`・`dist/`・`coverage/`・`.env`・`*.db`・`*.sqlite`・`data/`・`*.log`）。既存の行は変えていない。
- ブランチ `develop` を作って切り替えた（記録（コミット）はしていない）。
- 詳しい一覧は `source-manifest.json`（`src/`、`tests/` と上の設定ファイル）。

## 主な実装の判断

- better-sqlite3（13.2.0）はこの PC で導入でき、読み込めた。
- テーブルは `users(user_name, role, password_hash)` だけ。計画にない列・テーブルは作っていない。
- Session は `role` を持つ。期限切れの理由 `reason=expired` は `errors.details` に入れる（設計どおり）。
- サーバーは Node の型の取り除き（`node src/server/main.ts`）で動かす。`dev` はサーバーのみ、画面は `dev:web`（Vite、`/api` をプロキシ）。
- 画面内の移動の離脱確認（LeaveWarning）は `requestLeave` で包む方式。BrowserRouter では `useBlocker` が使えないため。ブラウザの「戻る」は捕まえない。

## テストの結果

- `npm run check`: 通過（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）。
- `npx vitest run tests/u1`: 14 ファイル 140 件が通過。`npm run check` を連続 5 回流して、5 回とも通過。
- カバレッジ: 行 95.24%（下限 80% のまま。下げていない）。
- 点検のあとの直し: 起動の時間のテストが、並列の実行の負荷で 1 回だけ 5.045 秒になった。目標（5 秒）は変えず、時間に敏感な 3 ファイル（startup・performance・bundleSize）を直列の別プロジェクト（`timing`）にした。初期 2 人のハッシュ計算は並べて行う（scrypt の値は同じ）。
- 点検の軽微な指摘 2 件も反映: 宣言のない `/api/` の操作は既定で拒否（`pipeline.ts`）。壊れたログイン本文でもダミーの scrypt を 1 回行う（`authService.ts`・`routes.ts`）。テスト 7 件を追加（`apiHardening.test.ts`）。
- 最初に読む画面のファイル: 268 KB + CSS 2.6 KB（上限 500 KB 以内）。
- `npm audit`: 脆弱性 0 件。
- ビルド後の実機の確認: `/plans` が `index.html` を 200 で返し、`/api/auth/me` が 401 の `Result`、乱数のパスワードが stderr に出た。

## 書いたが、この段階で実行していないテスト

- ブラウザを動かす通しのテスト（E2E）と、画面幅 360px・1024px の見た目の確認: Build and Test の手の確認で行う。
- SIGINT・SIGTERM のシグナルの受信そのもののテスト: Windows で難しいため。停止の手順は `startServer().stop()` で確かめた。

## 計画からのずれ

1. `eslint-plugin-react` は入れなかった（ESLint 10 と衝突）。`eslint-plugin-react-hooks` のみ。
2. Step 15 と Step 16 の実装の順を入れ替えた（API のテストに `app.ts` が要るため）。
3. 「必須の設定がないと止まる」は、必須の項目がない設計なので、不正な値（`PORT=abc`）で止まることをテストした。
4. 認証のイベントのログに `requestId` が付かない（`auth.denied`・`app.unexpected` は付く）。
5. 計画の列挙になかった次の 2 つを、機能設計（BR3.11・AC7.2.2、C10）に照らして追加した: `useRowSelection.ts`（矢印キーでの行選択）、`useLeaveWarning.tsx`（入力途中の離脱の確認。確認の文面は自作）。どの画面からも、まだ使っていない（u3〜u7 の画面が使う）。
6. テストは計画の約 100 件に対し 133 件（性能・ファイルの大きさのテストを含む）。
7. 作業中、一部の小さな置換に、シェルの `sed` が使われた（内容は微修正）。

## 次のユニットへ

- LeaveWarning の確認の文面は `interaction-spec.md` に原文がない。画面の作成のときに、確認する。
- better-sqlite3 は `allowScripts` の警告を出すが、prebuilt で動いている。
