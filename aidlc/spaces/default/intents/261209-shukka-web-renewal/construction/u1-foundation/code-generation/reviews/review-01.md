## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-10 (依頼文に `Date for this review:` の行がなかったため、実行環境の日付のみ)
**Iteration:** 1
**Verdict Dictated:** no

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| R-01 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/code-generation/traceability.json > coverage の NFR8.14・NFR7.7・NFR7.2・BR2.3・AC1.2.2 | 5 件の対応先が、その ID を実装していないファイルを指している。NFR8.14（`npm audit` で高い重大度なし）は `src/server/main.ts` を指すが、main.ts に `npm audit` は関係しない（確認は package.json と実行結果）。NFR7.7（再起動で User を 2 人に揃え、パスワードを作り直す）は `src/server/app.ts`（Fastify の組み立てだけ）を指す。実装は `identity/initialUsers.ts` と `main.ts`。NFR7.2（1 プロセスで動かす・Session はメモリ）は `db/database.ts` を指すが、該当するのは `identity/sessionStore.ts`。BR2.3（利用者名と権限を画面が知れる）は `http/pipeline.ts` を指すが、実装は `identity/routes.ts` の `GET /api/auth/me`。AC1.2.2（一般の利用者の変更操作をサーバーが拒否）は `http/pipeline.ts` を指すが、権限の判断は `http/routeDef.ts` の preHandler と `authService.requireAdmin`。このままだと、追跡表が実装の確かさを実際より高く見せる。 | 5 件の `target` を、実際に実装するファイルへ直す（NFR8.14: `package.json` と確認の記録、NFR7.7: `src/server/identity/initialUsers.ts`、NFR7.2: `src/server/identity/sessionStore.ts`、BR2.3: `src/server/identity/routes.ts`、AC1.2.2: `src/server/http/routeDef.ts`）。 | New |
| R-02 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/code-generation/traceability.json > AC1.2.1・AC1.2.5・AC1.1.6・AC7.1.5・NFR7.9・NFR2.1 | 対応先が、その基準を満たす実体ではなく、一部だけを支えるファイルになっている。AC1.2.1・AC1.2.5（一般の利用者のボタンを押せなくする）は、`rules.md` の前提で u3・u7 の画面が作るとされているのに、`menuItems.ts`・`shared/auth.ts` を OK にしている。AC1.1.6（元に戻せない保存と、ログ・画面にパスワードを出さない）は `initialUsers.ts` を指すが、中心は `passwordService.ts` と `logger.ts`。AC7.1.5（重複を重複として知らせる）は `messages.ts` を指すが、中身は Result の errors・warnings を表示に直すだけ。NFR7.9 は「要件ではなく前提」、NFR2.1 は Session を 1 プロセスで順に処理する前提で、`schema.ts`・`database.ts` では確かめられない。 | AC1.2.1・AC1.2.5 は「u1 は元の情報（me の role）だけ。ボタンの制御は u3・u7」と分かる書き方（部分、または後続ユニットへ委譲）にする。AC1.1.6 は `passwordService.ts` と `logger.ts` を併記する。AC7.1.5 は、u1 では kind `duplicate` の表示までと書く。NFR7.9・NFR2.1 は前提として N/A にして理由を書く。 | New |
| R-03 | Minor | src/server/http/pipeline.ts:45-46 | `request.routeOptions.config.auth` が未設定のときは `none` と同じに扱い、Session を確認しない（宣言のない操作は誰でも通る）。`registerRoute`（routeDef.ts）は `auth` を型で必須にしているので、通常の道では起きない。しかし、`registerRoute` を通さずに `app.get` などで直接ルートを足すと、保護されないまま公開される。u3 以降の操作が増えるほど、この抜けの危険は増える。設計（security-design §1）は、宣言のない操作の扱いを決めていない。 | 宣言がないときは拒否する（または 500 で止める）既定にし、画面の配信（`@fastify/static`）・swagger・404 の処理だけを明示的な除外にする。難しければ、宣言のない `/api/` のルートが 1 つもないことを、登録されたルートの一覧から確かめるテストを足す（NFR8.20）。 | New |
| R-04 | Minor | src/server/config.ts:48-54 | `ALLOWED_ORIGINS` に「,」だけなどを渡すと、空白除去と空要素の除外のあと、許可する Origin が 0 件になる。Origin の見出しのある POST がすべて 403 になる（ブラウザからのログインもできない）。値が誤りでも起動は成功するので、原因が分かりにくい。 | 除外後に 0 件になったときは、`ConfigError(['ALLOWED_ORIGINS'])` で止めるか、未設定と同じ既定に戻す。その場合のテストを 1 件足す。 | New |
| R-05 | Minor | src/server/main.ts:113-135 | `uncaughtException`・`unhandledRejection` の処理は、`startServer` が成功したあとにだけ登録される。起動の手順（データベース・scrypt でのハッシュ作り・待ち受け）の途中で起きた未処理の例外は、この処理を通らず、Node の既定の終了になる。`main()` の中身（92〜135 行）は、行カバレッジでも未測定（main.ts は 50%）。 | `startServer` の前に処理を登録するか、起動の失敗は `reasonOf` を通す今の道だけで足りることを、コメントで残す。シグナルの停止は、Build and Test の手の確認の手順に入れる。 | New |
| R-06 | Minor | src/server/identity/routes.ts:40-48 | 本文の形が壊れたログインは、検査の失敗（400）に合流し、scrypt を実行しない。正しい形の失敗は約 100 ミリ秒以上かかるので、本文の形の誤りかどうかが応答時間で分かる。利用者名の有無は漏れず、攻撃者は形を自分で決められるので、実害は小さい。設計（security-design §2）は「同じ 400 の応答」を求めるが、時間は求めていない。 | 対応は任意。気になるなら、設計に「時間は揃えない（利用者名の有無だけを揃える）」と 1 行残す。 | New |
| R-07 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/code-generation/code-summary.md > 計画からのずれ 4・5 | 作ったが計画にない `useRowSelection.ts`・`useLeaveWarning.tsx` を、追跡表は OK の対応先にしているのに、どの画面からも使われていない。`useLeaveWarning` の確認の文面は原文がなく自作で、ブラウザの「戻る」も捕まえない（まとめに書いてある）。AC7.2.2 は矢印キーの選択をテストで確かめている（`rowSelectionAndLeave.test.tsx`）が、離脱の確認が AC7.1.x のどれを満たすかは示されていない。 | BR3.9 の対応は「部品のみ。画面での利用は u3 以降。文面は確認待ち」と明記する。u3 の最初の画面で、離脱の確認の文面を人に確かめてもらう。 | New |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ） | PASS。13 ファイル 133 件が通過。行カバレッジ 95.11%（下限 80% は vitest.config.ts の `thresholds: { lines: 80 }` のまま）。最初に読むファイルは JS 268 KB と CSS 2.6 KB | まとめの数値と一致。下限は下げられていない。弱いのは `main.ts`（行 50%）だけで、起動・停止の実体は `startServer` の別プロセスのテストで確かめている |
| `npm audit --audit-level=high` | 脆弱性 0 件 | NFR8.14 は満たす。ただし対応先の指定は誤り（上の Major） |
| 計画と実装の突き合わせ（手の確認） | Step 1〜22 の成果物はすべてある。計画にない追加は `useRowSelection.ts`・`useLeaveWarning.tsx`・`.prettierignore`・`tsconfig.server.json`・`tsconfig.web.json` で、前 2 つはまとめに書いてある。テーブルは `users(user_name, role, password_hash)` だけで、余分な列・表はない | 計画どおり。`eslint-plugin-react` を入れなかった点は、まとめに書いてある |
| セキュリティ設計との突き合わせ（手の確認） | 流れの順（requestId → Origin → Session → 入力の検査 → 権限 → Result）、`auth` の 4 つの値、ログインの失敗がすべて同じ 400 `invalid_input`（ダミーのハッシュに scrypt を 1 回）、Cookie `HttpOnly; SameSite=Strict; Path=/`（Secure・期限なし）、期限 `>= 30 分`（`resolve` と `sweep` の両方）、me（`peek`）は更新しない、Session の上限 100（古い順に追い出す）、128 ビット以上の乱数（32 バイト）、安全の見出しと CSP は、設計の文面と一致。乱数のパスワードは、待ち受けに成功したあと stderr にだけ 1 回出る。ログは stdout のみで、redact に cookie・authorization・body・password・sessionId を指定 | 適合。Critical はない |
| コード品質の確認 | `src` と `tests` に `console.*` はない（ESLint の `no-console: error` もある）。最大のファイルはテストの 408 行で、800 行未満。パスワードの直書き・実データはない（テストの値は架空と明記）。SQL はプレースホルダーのみで、テンプレートリテラルは ESLint で禁止 | 適合 |
| テストの質 | `api.test.ts` はログイン失敗 4 通りの本文の一致、壊れた本文の合流、Cookie の属性、me が時刻を更新しないこと、expired、403、Origin、見出し、413 → 400 を確かめる。`startup.test.ts` は別プロセスで stdout と stderr を分けて確かめる。`passwordService.test.ts` は scrypt の呼び出し回数を数える。性能は 5 回の最大値 1 秒以内と 1000 回の平均 10 ミリ秒以内。大きさは Vite のマニフェストから最初の塊の合計を 500KB と比べる。常に通るテストは見つからなかった | 良好 |

### Summary

セキュリティ設計の流れ・認証の 4 つの値・ログインの失敗の同一性・Cookie・期限・Session の上限・秘密の扱いは、設計どおりに実装され、`npm run check` は通過し、目標（行 80%・性能・500KB）も下げられていない。重大な問題はなく、直すべきは `traceability.json` の誤った対応先 5 件（Major 1 件）で、そのほかは任意の改善（Minor）である。
