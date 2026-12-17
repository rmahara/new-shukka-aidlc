# ビルドとテストの要約 — 出荷処理の Web システム（u1〜u8 全体）

実行日: 2026-12-17（Loop-back 2 のあとの再実行。Modify）。テスト方針: Standard。方法論: test-after（`team.md`）。この段階では、ソース・テスト・目標を変えていない。

**判定（Build and Test）: 最終のコマンドはすべて成功。Not Met は 0。Unverified は 23 件残る（実ブラウザ 19・人の作業 4）。** ただし、1 回目の実行では、別のプロジェクトのテスト（`Tokyo.Hanbai.Api.Tests`。CPU 約 400% を使用）が同じ PC で動いていて、時間のテスト 3 回のうち 2 回（u2 の 1 伝票が 24.17・20.24 ミリ秒、1 回は 36 伝票の合計も 1,244 ミリ秒）と `tests/u8` の 1 回（取り込み 8,807 ミリ秒）が目標を超えた。目標は下げず、その別のプロセスが止まって CPU が静かになるのを待って（in-stage 修正 1 回）やり直したところ、時間のテスト 3 回・`tests/u8`・`tests/u2` がすべて成功した。両方の結果を `test-results.md` に残した。u2 の NFR9.1(a)（1 伝票 20 ミリ秒）は **Met** とするが、余裕が小さく、PC が忙しいと割れることが、今回あらためて確かめられた（「既知の限界」1）。Loop-back 2 の AC2.4.2・AC2.4.4 は、`tests/u7/server/companyName.test.ts`（11 件）が成功し、Unverified から Met になった。目標の確認（Target Verification Matrix）は、**Met 233・Not Met 0・Unverified 23・N/A 1（合計 257 行）**。Unverified 23 件の内訳は、実ブラウザが要るもの 19（Node と jsdom では確かめた。ゲートで伝える扱い）、人の作業が要るもの 4（u8 の `FR9.3`・`NFR6.10(b)`・`NFR7.57`・`NFR8.75(b)`）。**この段階は `report` を呼んでいない。**

## ビルドの状態と前提

| 項目 | 結果 |
|---|---|
| 依存の取り込み | 済み（`node_modules` あり。新しいライブラリは足していない） |
| 型・ESLint・Prettier・`vite build` | すべて通過（`npm run check`・終了コード 0） |
| 全体のテスト（カバレッジつき） | 119 ファイル成功・1888 件成功（前回 +11: `companyName.test.ts`）・36 件 skip（時間のテストを、カバレッジ中は飛ばす設計）・失敗 0 |
| 行カバレッジ | 全体 97.53%（6042/6195。下限 80%）。区画の下限もすべて通過 |
| 時間のテスト | `--project timing`: 1 回目の組（別のプロジェクトのテストが動いていた）は 1 回成功・2 回失敗（u2 の 1 伝票）。CPU が静かなときにやり直した組は 3 回とも 10 ファイル・50 件成功。`tests/u8` は 1 回目失敗・やり直しで成功、`tests/u2` はどちらも成功 |
| 依存の安全 | `npm audit`: 0 件 |
| 環境の前提 | Node 24.22.3（22 以上）・npm 11.19.1。外部サービスなし |

詳細は `build-instructions.md`・`test-results.md`。

## テストの種類の一覧

| 種類 | ファイル・コマンド | 状態 |
|---|---|---|
| 単体（ユニットごと） | `tests/u1`〜`tests/u8`。`npx vitest run tests/uN`（RU1〜RU8） | 実行した（8 本すべて成功） |
| 全体（カバレッジつき） | `npm run check` | 実行した（成功） |
| 統合（Standard。ユニットをまたぐ境界） | `integration-test-instructions.md`（既存のテスト） | 実行した（成功）。足りない境界 4 件を報告 |
| 時間（任意） | `performance-test-instructions.md`。`npx vitest run --project timing` | 実行した（3 回とも成功。u2 の 1 伝票は余裕が小さい） |
| 安全（任意） | `security-test-instructions.md`。`npm run check`・`npm audit` | 実行した（成功） |
| 実ブラウザ（E2E・画面幅・印刷） | なし。実ブラウザの道具が、プロジェクトに入っていない | **未実施**（Unverified） |

## カバレッジの期待と結果

| 範囲 | 期待（行） | 結果（行。`npm run check`） | 判定 |
|---|---|---|---|
| プロジェクト全体 | 80% 以上 | 97.53%（6042/6195） | 通過 |
| u2 `src/calc/` | 80% 以上 | 97.32%（Loop-back 1 の修正のあと。前回 97.18%） | 通過 |
| u3 `src/server/master/`・`src/web/master/` | 80% 以上（それぞれ） | 99.69%・97.89% | 通過 |
| u4 `src/server/plan/`・`src/web/plan/` | 80% 以上（それぞれ） | 100%・99.08% | 通過 |
| u5 `src/server/slip/`・`src/web/slip/` | 80% 以上（それぞれ） | 99.66%・97.65% | 通過 |
| u6 `src/server/batch/`・`src/web/batch/` | 80% 以上（それぞれ） | 100%・95.47% | 通過 |
| u7 `src/server/report/`・`src/web/report/` | 80% 以上（それぞれ） | 96.94%・94.91% | 通過 |
| u8 `tools/**`（入口を除く） | 80% 以上 | 97.53% の全体の内。`tools/common` 92.57%・`import-legacy` 97.16%・`reconcile` 96.08% | 通過 |
| u1（区画の下限なし。全体の内） | 全体の 80% | `src/server` 直下 81.19%（余裕が小さい）・`identity` 100%・`http` 100%・`web/frame` 100%・`web/auth` 97.5%・`web/screens` 92.5% | 通過 |

## 表の読み方（Target Verification Matrix）

- **Target ID**: `uN/NFRx.y` はそのユニットの非機能要件の細目（番号は全体で一意だが、NFR2.1 だけ u1・u2 の両方にあるため、ユニットを前に付けた）。`G/…` はプロジェクト全体（Testing Contract・全体の行カバレッジなど）。`uN/BRxx-yy` は、ユニットの指示書の「期待するカバレッジ」。
- **Source**: `uN:<種類>` は `construction/<ユニットのディレクトリ>/nfr-requirements/<種類>-requirements.md`（u2・u8 は `security-requirements.md` に全部ある）。`uN:plan` は `code-generation/code-generation-plan.md` の `## Testing Contract`、`uN:test` は `code-generation/unit-test-instructions.md`。`story` は `inception/user-stories/stories.md`、`req` は `inception/requirements-analysis/requirements.md`。
- **Evidence の略記**: `R1` = `npm run check`（終了コード 0）、`R2` = `npx vitest run --project timing`（1 回目の組 T1〜T3 は終了コード 0・1・1、静かなときにやり直した組 D-T1〜D-T3 は 0・0・0。`test-results.md`）、`RA` = `npm audit`（終了コード 0）、`RUn` = `npx vitest run tests/un`（1 回目は RU8 だけ失敗、やり直しの D-RU8 は成功。`test-results.md`）。`CN` = `npx vitest run tests/u7/server/companyName.test.ts`（11 件成功）。テストのファイルは、`uN name` = `tests/uN/server/name.test.ts`、`uN web/name` = `tests/uN/web/name.test.tsx`、`uN timing` = `tests/uN/timing/performance.test.ts`、`u2 name` = `tests/u2/name.test.ts`、`u8 dir/name` = `tests/u8/dir/name.test.ts`。
- **どこで動かしたか**: Evidence の頭に、`Node:`（Node の環境）、`jsdom:`（DOM エミュレータ。実ブラウザではない）、`手:`（人の手の確認）を付けた。**実ブラウザ（Chromium など）で動かした確認は、1 件もない。**
- **Met の意味**: そのテスト（または検査）が、今回の実行で成功したこと。テストが NFR の要求を実際に確かめているかは、各ユニットの Code Generation の点検（レビュー）で確かめたもので、今回、全件を個別に読み直してはいない。ID を名指しするテストがあるものは、その名前で確かめた。
- **Owning Stage**: 実行した確認は `build-and-test`。このプランに、後続の検証の段階（`performance-validation` など）はなく、`ci-pipeline` だけが残る。実ブラウザ・人の作業が要るものは、`none scheduled（…）` とし、誰が何をするかを Evidence に書いた。

## Target Verification Matrix

| Target ID | Source | Expected | Actual | Evidence | Owning Stage | Verdict |
|---|---|---|---|---|---|---|
| G/TC-volume | u1〜u8:plan（Testing Contract） | Standard: 部品ごとに 5〜8 件・主な境界の統合のテスト | 各ユニットの件数が計画の見込み以上（u1 140・u2 168・u3 366・u4 251・u5 234・u6 275・u7 229・u8 261。見込みは約 100・100・150・110・110・145・200・215）。部品ごとの件数は、今回数え直していない | Node: RU1〜RU8、`integration-test-instructions.md` | build-and-test | Met |
| G/TC-line80 | u1〜u8:plan（scope floor）、team.md | 全体の行カバレッジ 80% 以上 | 97.53%（6042/6195）。閾値を下げていない（`vitest.config.ts` 変更なし） | Node/jsdom: R1 のカバレッジの出力 | build-and-test | Met |
| G/TC-CI | u1〜u8:plan（scope floor） | 選んだテストを、マージの前に CI で実行する | CI Pipeline, later in this plan, sets up CI to run these tests before merge | `aidlc-state.md`: `ci-pipeline` は EXECUTE で `[ ]` | ci-pipeline | N/A |
| G/build-lint | team.md（Code Style）、u1:reliability NFR6.2 | 型・ESLint・Prettier・ビルドが通る | すべて通過 | Node: R1（typecheck・eslint・prettier・vite build） | build-and-test | Met |
| G/NFR9-e2e | req（NFR9） | サンプル全件（36 伝票）の単位量計量印字記録を、1 回の操作で表示し終えるまで 10 秒以内 | サーバーの中の時間は目標内（R2。u7 の NFR9.20(a)）。ブラウザでの表示までは未測定 | 手: 利用者が実ブラウザで「プレビュー」から先頭のページ表示までを計る（`u7:test` の手順 6）。ブラウザの名前・版・時間を記録 | none scheduled（利用者の手の確認） | Unverified |
| u1/NFR1.1 | u1:reliability | 10 進は TEXT で保存し、REAL・INTEGER に変換しない | u3〜u6 の保存先で TEXT の往復が一致（28 桁を含む） | Node: R1; u3 decimalCodec・u3 schema・u4 schema・u5 schema・u6 schema（u1 は 10 進を持たず、確かめは u3 以降） | build-and-test | Met |
| u1/NFR1.2 | u1:reliability | C8 の JSON は 10 進を文字列で渡し、number にしない | number への変換の禁止規則と往復のテストが成功 | Node: R1（`eslint .`）; u2 lintRules・u3 lintRules・u6 lintRules・u7 lintRules・u3 decimalCodec | build-and-test | Met |
| u1/NFR2.1 | u1:scalability | Session の操作は 1 プロセスで順に処理し、競合しない | 同期の SessionStore で競合なし | Node: R1; u1 sessionStore | build-and-test | Met |
| u1/NFR3.1 | u1:performance | 画面幅 360px・1024px で、ログイン画面・メニューが横スクロールなしで表示できる | 実ブラウザで未実施。jsdom では表が横スクロールの入れ物に入っていることまで | jsdom: R1; u1 web/frame。手: 利用者が Chrome か Edge で 360px・1024px にして横スクロールがないことを見る | none scheduled（利用者の手の確認） | Unverified |
| u1/NFR3.2 | u1:performance | 共通の枠のキー入力（Enter の移動・確認のダイアログ）に 100 ミリ秒以内に反応する | jsdom では、キー入力から状態の変化まで同期に終わることが成功。実ブラウザの反応は未測定 | jsdom: R1; u1 web/dialogAndInputs・web/rowSelectionAndLeave。手: 実ブラウザで体感を確かめる | none scheduled（利用者の手の確認） | Unverified |
| u1/NFR3.3 | u1:performance | ログイン 1 秒以内（scrypt を含む。5 回の最大） | 目標内（表明が成功） | Node: R2; u1 performance | build-and-test | Met |
| u1/NFR3.4 | u1:performance | 入口の確認の追加の時間が 1 操作あたり平均 10 ミリ秒以内（1000 回） | 目標内（表明が成功） | Node: R2; u1 performance | build-and-test | Met |
| u1/NFR3.5 | u1:performance | 最初に読む画面のファイルの合計が 500KB 以内 | `index-*.js` 272.24 kB + CSS 2.60 kB | Node: R1（`vite build` の出力）・R2; u1 bundleSize | build-and-test | Met |
| u1/NFR4.1 | u1:performance | すべての画面の操作をキーボードだけで行える。フォーカスの順は見た目の順で、位置が見える | jsdom で Tab・Enter・矢印の動きが成功。実ブラウザのフォーカスの見え方は未確認 | jsdom: R1; u1 web/authFlow・web/frame・web/dialogAndInputs。手: 実ブラウザでキーボードだけで操作する | none scheduled（利用者の手の確認） | Unverified |
| u1/NFR4.2 | u1:performance | 状態を色だけで示さず、アイコンと文字でも示す。読み込み中・空・エラーを別の表示にする | role=alert・role=status、読み込み中・0 件・失敗が別の表示になることが成功（マークアップの確認） | jsdom: R1; u1 web/frame | build-and-test | Met |
| u1/NFR6.2 | u1:performance | u1 のコードが型・ESLint・Prettier を通り、行カバレッジ 80% 以上 | 通過。u1 の区画: `identity` 100%・`http` 100%・`web/frame` 100%・`web/auth` 97.5%・`web/screens` 92.5%・`src/server` 直下 81.19% | Node/jsdom: R1 | build-and-test | Met |
| u1/NFR7.1 | u1:scalability | 同時の Session は 100 個まで。超えたら最も古い無操作から取り除く | 成功 | Node: R1; u1 sessionStore | build-and-test | Met |
| u1/NFR7.2 | u1:scalability | 1 つのプロセスで動かす（複数のサーバーを並べない） | `npm start` は 1 つの node プロセス、Session はメモリ（`package.json`・sessionStore）。構成の前提 | Node: u1 sessionStore。文書: `package.json` | build-and-test | Met |
| u1/NFR7.3 | u1:scalability | u1 のデータは User の 2 行だけ。増えない | 2 人にそろい、再起動でも 2 人 | Node: R1; u1 userStore・startup | build-and-test | Met |
| u1/NFR7.4 | u1:reliability | 起動して 5 秒以内に、ログイン画面の取得に成功する | 目標内（表明が成功） | Node: R2; u1 startup | build-and-test | Met |
| u1/NFR7.5 | u1:reliability | 起動の準備が失敗したら、待ち受けずに止まり、理由を標準エラーに出す（値は出さない） | 設定の誤り・データベースを開けない場合に、待ち受けず失敗 | Node: R1; u1 startup | build-and-test | Met |
| u1/NFR7.6 | u1:reliability | 再起動で、すべての Session が無効になる | 再起動後に以前の Session は無効 | Node: R1; u1 startup | build-and-test | Met |
| u1/NFR7.7 | u1:reliability | 再起動のたびに User が 2 人にそろい、パスワードは設定から作り直す | 成功 | Node: R1; u1 userStore・startup・authService | build-and-test | Met |
| u1/NFR7.8 | u1:reliability | 想定外の失敗は unexpected で返し、詳細は記録にだけ。プロセスは止めない | 500 unexpected・詳細は応答に出ない | Node: R1; u1 api・apiHardening | build-and-test | Met |
| u1/NFR7.9 | u1:reliability | バックアップの前提（アプリを止めてファイルをコピー）を README に書く | README の「バックアップ」の節にある | 文書: `README.md`（「バックアップ」） | build-and-test | Met |
| u1/NFR7.10 | u1:observability | 環境変数でログの水準を切り替えられる（既定 info。warn で info が出ない） | 成功 | Node: R1; u1 startup | build-and-test | Met |
| u1/NFR7.11 | u1:scalability | 10 分ごとに期限切れの Session を取り除く | 掃除のタイマー・件数が成功 | Node: R1; u1 sessionStore | build-and-test | Met |
| u1/NFR8.1 | u1:security | パスワードは scrypt のハッシュだけ保存（塩 16 バイト以上・N 2^15 以上・定数時間の比較） | 保存の形・塩・コスト（下げていない）が成功 | Node: R1; u1 passwordService | build-and-test | Met |
| u1/NFR8.2 | u1:security | パスワード・Session の識別子・環境変数の値を、ログ・エラー・画面に出さない（乱数のパスワードの stderr 1 回だけ除く） | stdout に出ず、stderr に 1 回だけ（別プロセスの確認） | Node: R1; u1 startup・authService | build-and-test | Met |
| u1/NFR8.3 | u1:security | ログインの失敗は、どの理由でも同じ文・同じ kind・400。存在しない利用者でもダミーの照合 | 同じ本文と 400・ダミーの scrypt 1 回 | Node: R1; u1 api・apiHardening・passwordService | build-and-test | Met |
| u1/NFR8.4 | u1:security | Session の識別子は 128 ビット以上・毎回新しく・Cookie は HttpOnly・SameSite=Strict・Path=/ | 成功 | Node: R1; u1 sessionStore・api | build-and-test | Met |
| u1/NFR8.5 | u1:security | 無操作 30 分をサーバー側で判断（`>= 30 分`）。me は期限を更新しない | 29 分 59 秒は有効、30 分ちょうどは期限切れ | Node: R1; u1 sessionStore・api | build-and-test | Met |
| u1/NFR8.6 | u1:security | 入口の確認を API のすべての操作に、サーバー側で一律に行う | login・me を除く操作は未ログインで 401。宣言のない `/api/` も既定で拒否 | Node: R1; u1 apiHardening・api | build-and-test | Met |
| u1/NFR8.7 | u1:security | 管理者だけの操作は、サーバー側で forbidden を返す | 未ログイン 401・一般 403・管理者 200 | Node: R1; u1 api・authService; u3 apiSecurity | build-and-test | Met |
| u1/NFR8.8 | u1:security | 状態を変える操作は、同じ場所（Origin）からの要求だけ受け付ける | 別の Origin の POST は 403 | Node: R1; u1 api | build-and-test | Met |
| u1/NFR8.9 | u1:security | 既定で、自分の PC のアドレスだけで待ち受ける | 既定が自分の PC のアドレス | Node: R1; u1 startup | build-and-test | Met |
| u1/NFR8.10 | u1:security | 保護された応答に、キャッシュさせない指示を付ける | no-store を付ける | Node: R1; u1 api | build-and-test | Met |
| u1/NFR8.11 | u1:security | クリックジャッキング等の対策の見出し（X-Frame-Options 相当・nosniff・CSP）を付ける | nosniff・DENY・CSP を付ける（応答の見出しの確認） | Node: R1; u1 api | build-and-test | Met |
| u1/NFR8.12 | u1:security | ログイン後の戻り先は、アプリの中の場所だけ受け付ける | 外のアドレス・`//` 始まりは捨てる | Node: R1; u1 authService; jsdom: u1 web/authFlow | build-and-test | Met |
| u1/NFR8.13 | u1:security | 入力はサーバー側で検査し、SQL はプレースホルダーだけ | 検査の失敗は欄の名前つきの 400。SQL の禁止の規則も成功 | Node: R1; u1 api; u3〜u6 lintRules | build-and-test | Met |
| u1/NFR5.1 | u1:security | 公開リポジトリに秘密の値・`.env`・データベースのファイルを入れない（`.env.example` は名前だけ） | `.gitignore` に `.env`・`local-data/`・`dist/`・`coverage/`。`*.db`・`*.sqlite`・`.env` はワークスペースにない | 検索: `test-results.md`「実データの混入の確認」。`.env.example` は名前だけ | build-and-test | Met |
| u1/NFR8.14 | u1:security | `npm audit` で、高い重大度の脆弱性がない | 0 件 | RA | build-and-test | Met |
| u1/NFR8.15 | u1:observability | ログは stdout だけに、1 行 1 件の構造化 JSON で出す。アプリはファイルに書かない | stdout と stderr を別々に取る別プロセスの確認が成功 | Node: R1; u1 startup | build-and-test | Met |
| u1/NFR8.16 | u1:observability | ログイン成功・失敗・ログアウト・期限切れ・拒否・起動・停止・想定外を記録する | 認証の記録のイベントが成功（パスワード・識別子は渡さない） | Node: R1; u1 authService・api・startup | build-and-test | Met |
| u1/NFR8.17 | u1:observability | パスワード・Session の識別子・環境変数の値・要求の本文をログに出さない（redaction） | `[REDACTED]` になる | Node: R1; u1 startup・authService | build-and-test | Met |
| u1/NFR8.18 | u1:observability | 1 つの要求に requestId を付け、unexpected の応答にも含める | requestId が文字として応答に入る | Node: R1; u1 api | build-and-test | Met |
| u1/NFR8.19 | u1:security | すべての失敗（Fastify の既定の応答を含む）を C0 の Result に揃え、HTTP の状態を C8 の対応にする | 入力の検査・存在しない場所・本文が大きすぎる・想定外が揃う | Node: R1; u1 api・apiHardening | build-and-test | Met |
| u1/NFR8.20 | u1:security | 生成した OpenAPI と C8 の操作の一覧が食い違わない | u1 の 3 操作と一致。u3〜u6 の操作も一致 | Node: R1; u1 api; u3 apiSecurity; u4 api; u5 api; u6 api | build-and-test | Met |
| u2/NFR1.3 | u2:security | 10 進だけで計算する（専用の複製の設定。有効数字 28 桁・0 から遠ざかる向き） | 成功 | Node: R1; u2 foundation・lintRules | build-and-test | Met |
| u2/NFR1.4 | u2:security | 丸めの場所と桁が旧システムと同じ（境界・負の数・−0 を含む） | 成功（手計算の期待） | Node: R1; u2 foundation・forward・backward | build-and-test | Met |
| u2/NFR1.5 | u2:security | 割り切れない割り算で、丸めの前に早めに丸めない（28 桁） | 成功 | Node: R1; u2 foundation | build-and-test | Met |
| u2/NFR1.6 | u2:security | 入力のビン・バッチの並びを入れ替えても結果が同じ（BR20.6） | 成功 | Node: R1; u2 foundation・forward（BR20.6 を名指し） | build-and-test | Met |
| u2/NFR2.1 | u2:security | 状態を持たず、呼び出しごとに独立（同じ入力で同じ結果） | 成功 | Node: R1; u2 foundation・forward | build-and-test | Met |
| u2/NFR5.2 | u2:security | u2 のテストの入力は架空の値だけ | 実在らしい名前なし。調査メモの架空の例と作った値 | Node: u2 support/builders。検索: `test-results.md` | build-and-test | Met |
| u2/NFR6.3 | u2:security | `src/calc/` の行カバレッジ 80% 以上。u2 だけを動かすコマンドがある | 97.32%。`npx vitest run tests/u2` が動き、終了コード 0（168 件成功） | Node: R1・RU2 | build-and-test | Met |
| u2/NFR8.21 | u2:security | 誤った入力は全体を失敗にして返す。10 進の書式・大きさの上限を入り口で検査 | 成功 | Node: R1; u2 foundation・validation | build-and-test | Met |
| u2/NFR8.22 | u2:security | ログを出さず、ファイル・ネットワークに触れない。失敗の文に入力の値を含めない | 禁止の規則と検査が成功 | Node: R1; u2 lintRules・validation | build-and-test | Met |
| u2/NFR8.23 | u2:security | 外部のライブラリは decimal.js だけ。動的なコードの実行を使わない。高い重大度の指摘なし | 禁止の規則が成功。`npm audit` 0 件 | Node: R1・RA; u2 lintRules | build-and-test | Met |
| u2/NFR9.1(a) | u2:security | 1 伝票（ビン 13・バッチ 50）の計算が、1000 回の平均で 20 ミリ秒以内（2026-12-10 に本人が見直した値） | CPU が静かなときの実行（D-T1〜D-T3・RU2・D-RU2）は、すべて成功。**別のプロジェクトのテストが動いていた 1 回目の組では、T2 が 24.17 ミリ秒、T3 が 20.24 ミリ秒で失敗**（T1・RU2 は成功）。成功した回を合わせて、1 回目と 2 回目の時間のテスト 6 回のうち 4 回・`tests/u2` 2 回が成功。テストは平均の値を出力しないので、成功した回の平均の数値は取れていない。参考: Loop-back 1 の実装担当の測定は 1 伝票 約 14〜20 ミリ秒。目標との余裕は小さく、PC が忙しいと割れる（「既知の限界」1） | Node: R2（T1〜T3・D-T1〜D-T3）・RU2・D-RU2; u2 timing。丸め・桁・順序・目標・テストの期待は不変（`u2` の `code-summary.md`「性能の修正（Loop-back 1）」。戻り値 12008 件で差 0） | build-and-test | Met |
| u2/NFR9.1(b) | u2:security | 36 伝票の合計の計算が 1 秒以内 | 静かなときは成功。1 回目の T3 では 1,244 ミリ秒で失敗（別のプロジェクトのテストが動いていた間。このとき u8 の取り込みも通常の 2〜3 倍遅かった） | Node: R2（T1〜T3・D-T1〜D-T3）・RU2・D-RU2; u2 timing | build-and-test | Met |
| u2/BR20-27 | u2:test（期待するカバレッジ） | BR20〜BR27 の各規則に、少なくとも 1 件のテスト | テストが BR20〜BR27 を名指し（BR20.1〜20.6・21.1〜21.7・22.1〜22.3・23.1〜23.5・24.1〜24.5・25.1〜25.3・26.1〜26.4・27.1）。BR22.4 を名指しするテストはない（BR22 の他の細目はある）。指示書が言う code-summary の対応表は、u2 にはない | Node: R1; u2 foundation・reflect・columns・forward・judge・backward・deliveryNote・validation | build-and-test | Met |
| u3/NFR1.7 | u3:reliability | 10 進の値は TEXT で保存し、number に変換しない（28 桁・`0.50`・`100.3` の往復） | 成功 | Node: R1; u3 decimalCodec・schema・stores | build-and-test | Met |
| u3/NFR1.8 | u3:reliability | 配合表単位量の一致の検査は、10 進の数値で比べる（`337` と `337.0` を同じにする） | 成功 | Node: R1; u3 mixService | build-and-test | Met |
| u3/NFR2.2 | u3:scalability | 同じ契約コード・配合番号・ビン記号の同時登録で、片方だけ成功（duplicate）。重複は保存されない | 直列の 2 回目が duplicate。制約が重複を拒否 | Node: R1; u3 api・schema | build-and-test | Met |
| u3/NFR2.3 | u3:scalability | 修正・削除の対象が消えていたら not_found で知らせ、何も変えない | 404 | Node: R1; u3 api | build-and-test | Met |
| u3/NFR3.6 | u3:performance | マスタの 4 画面が 360px 以上で横スクロールなし | 実ブラウザで未実施。jsdom では表を横スクロールの入れ物に入れていることまで | jsdom: R1; u3 web/contracts・web/mixes・web/bins・web/company。手: 利用者が 360px・1024px で 4 画面を見る | none scheduled（利用者の手の確認） | Unverified |
| u3/NFR4.3 | u3:performance | マスタの 4 画面のすべての操作をキーボードだけで行える。状態を文字・アイコンで示す | jsdom で Tab・Enter・矢印の操作と状態の表示が成功。実ブラウザは未確認 | jsdom: R1; u3 web/*。手: 実ブラウザでキーボードだけで操作する | none scheduled（利用者の手の確認） | Unverified |
| u3/NFR5.3 | u3:security | u3 のテストと例のデータは架空だけ | `C0001`・`テスト施工` など。実在らしい名前なし | Node/jsdom: u3 support/builders。検索: `test-results.md` | build-and-test | Met |
| u3/NFR6.4 | u3:security | u3 のコードが型・ESLint・Prettier を通り、行カバレッジ 80% 以上 | `src/server/master/` 99.69%・`src/web/master/` 97.89% | Node/jsdom: R1 | build-and-test | Met |
| u3/NFR7.12 | u3:scalability | 契約 1,000 件・配合 1,000 件の一覧の読み出しが 1 秒以内 | 目標内（表明が成功） | Node: R2; u3 timing | build-and-test | Met |
| u3/NFR7.13 | u3:reliability | 書き込みは全部成功か何も変えないか（配合の見出しとビン別の値は 1 つの取引） | 途中の失敗で何も残らない | Node: R1; u3 mixService | build-and-test | Met |
| u3/NFR7.14 | u3:reliability | 使用中の確認と削除・保存を、同じ取引の中で行う | 見張りが取引の中（`db.inTransaction`）で呼ばれる | Node: R1; u3 mixService・guard | build-and-test | Met |
| u3/NFR7.15 | u3:reliability | 起動のとき、保存先のテーブルを準備する（何度起動しても同じ。失敗で止まる） | 成功 | Node: R1; u3 schema | build-and-test | Met |
| u3/NFR7.16 | u3:reliability | 削除の見張りの登録が揃っていることを起動のときに確かめる | 登録を抜くと起動が止まる | Node: R1; u3 guard | build-and-test | Met |
| u3/NFR7.17 | u3:reliability | 想定外の失敗は unexpected で返し、失敗のあとも同じ操作が成功する | 成功 | Node: R1; u3 mixService・apiSecurity | build-and-test | Met |
| u3/NFR7.18 | u3:reliability | バックアップの手順を README に 1 行で書く | README にある | 文書: `README.md`（「バックアップ」） | build-and-test | Met |
| u3/NFR7.19 | u3:scalability | 1 つのプロセスで動かす | 構成の前提（`npm start` は 1 プロセス） | 文書: `package.json`、u1 sessionStore | build-and-test | Met |
| u3/NFR8.24 | u3:security | 書き込みの操作は管理者だけ（サーバー側）。一般は 403、未ログインは 401。データは変わらない | 成功 | Node: R1; u3 apiSecurity | build-and-test | Met |
| u3/NFR8.25 | u3:security | 読み出しはログインしていれば誰でも。未ログインは 401 | 成功 | Node: R1; u3 apiSecurity | build-and-test | Met |
| u3/NFR8.26 | u3:security | すべての入力をサーバー側のスキーマで検査。誤りは全欄を返す | 成功 | Node: R1; u3 apiSecurity・validation | build-and-test | Met |
| u3/NFR8.27 | u3:security | SQL はパラメーターだけ。`' OR '1'='1` を入れても他の行に影響しない | 禁止の規則と注入の値のテストが成功 | Node: R1; u3 lintRules・stores | build-and-test | Met |
| u3/NFR8.28 | u3:security | 書き込みは JSON の本文だけ受ける（フォームは 400） | 成功 | Node: R1; u3 apiSecurity | build-and-test | Met |
| u3/NFR8.29 | u3:security | 応答に内部の情報（スタック・SQL・場所）を出さない。`dangerouslySetInnerHTML` を禁止 | 成功 | Node: R1; u3 apiSecurity・lintRules | build-and-test | Met |
| u3/NFR8.30 | u3:security | 記録に入力の値を出さず、操作の名前・キー・結果・時間だけ | 成功 | Node: R1; u3 apiSecurity | build-and-test | Met |
| u3/NFR8.31 | u3:security | データベースの場所・初期のパスワードなどの秘密の値をコードに書かない | ESLint 成功。ソースの検索（`password`・`secret`・`token`・`apikey` への文字列の代入）にヒットなし | Node: R1。検索: `security-test-instructions.md` | build-and-test | Met |
| u3/NFR8.32 | u3:observability | 書き込みごとに記録を 1 行出す（操作の名前・キー・結果・時間） | 成功 | Node: R1; u3 apiSecurity | build-and-test | Met |
| u3/NFR8.33 | u3:observability | 記録に入力の値を出さず、キーだけを出す | 成功 | Node: R1; u3 apiSecurity | build-and-test | Met |
| u3/NFR8.34 | u3:observability | 起動の記録に見張りの登録の確認の結果を 1 行出す | 成功 | Node: R1; u3 guard | build-and-test | Met |
| u3/NFR9.2 | u3:performance | マスタ・設定の読み出しが、サンプルの規模で 200 回の平均 50 ミリ秒以内 | 目標内（表明が成功） | Node: R2; u3 timing | build-and-test | Met |
| u3/NFR9.3 | u3:performance | `getMixesAndContracts` の問い合わせが、配合・契約の数によらず 3 回以内 | 成功（`getMixesAndContracts` は 3 回を含む） | Node: R1; u3 settingsReference（問い合わせの回数を数える道具） | build-and-test | Met |
| u3/NFR9.4 | u3:performance | 書き込みが 100 回の平均 200 ミリ秒以内 | 目標内（表明が成功） | Node: R2; u3 timing | build-and-test | Met |
| u3/NFR9.5 | u3:performance | 配合表単位量への反映（13 ビン）が 100 回の平均 100 ミリ秒以内 | 目標内（表明が成功） | Node: R2; u3 timing | build-and-test | Met |
| u3/BR10-16 | u3:test（期待するカバレッジ） | BR10〜BR16 の各規則に、少なくとも 1 件のテスト | 対応表（`code-summary.md`）に BR10.1〜16.3 が並び、各行にテストがある | Node/jsdom: R1; u3 の各テスト | build-and-test | Met |
| u4/NFR1.9 | u4:reliability | 予定数量は TEXT（小数 2 桁）で保存。`0.00`・`0` は誤り、`0.01` は成功 | 成功 | Node: R1; u4 schema | build-and-test | Met |
| u4/NFR2.4 | u4:scalability | 同時の登録で出荷No・枝番が重ならない。同じ出荷日・契約・配合は片方だけ成功 | 直列の確認と、取引の効果の確認（`db.inTransaction`・第 2 の接続の SQLITE_BUSY）が成功 | Node: R1; u4 concurrency | build-and-test | Met |
| u4/NFR2.5 | u4:scalability | 更新・削除で対象が消えていたら not_found。削除の確認のあとに伝票が足されたら in_use | 成功 | Node: R1; u4 planService・concurrency | build-and-test | Met |
| u4/NFR2.6 | u4:scalability | 1 つのプロセスで動かす | 構成の前提 | Node: u4 concurrency。文書: `package.json` | build-and-test | Met |
| u4/NFR3.7 | u4:performance | 出荷予定の画面が 360px 以上で横スクロールなし。幅に応じてカード表示に切り替える | 実ブラウザで未実施。jsdom では、幅に応じた表とカードの切り替えまで | jsdom: R1; u4 web/plans（NFR3.7 を名指し）。手: 利用者が 360px・1024px で見る | none scheduled（利用者の手の確認） | Unverified |
| u4/NFR4.4 | u4:performance | 出荷予定の画面のすべての操作をキーボードだけで行える | jsdom で成功。実ブラウザは未確認 | jsdom: R1; u4 web/plans。手: 実ブラウザでキーボードだけで操作する | none scheduled（利用者の手の確認） | Unverified |
| u4/NFR5.4 | u4:observability | 記録に入力の値を出さない。テストの値は架空 | 成功 | Node: R1; u4 logging。検索: `test-results.md` | build-and-test | Met |
| u4/NFR6.5 | u4:reliability | `src/server/plan/**`・`src/web/plan/**` の行カバレッジ 80% 以上 | 100%・99.08% | Node/jsdom: R1 | build-and-test | Met |
| u4/NFR7.20 | u4:scalability | 予定 1 万件で、1 日の一覧・日の候補・`getPlans` が読み出しの目標に収まる。実行計画に全件の走査なし | 目標内（表明が成功） | Node: R2; u4 timing・stores | build-and-test | Met |
| u4/NFR7.21 | u4:reliability | 書き込みは全部成功か何も変えないか（削除は指示値の行と予定を 1 つの取引で） | 成功 | Node: R1; u4 planService・concurrency | build-and-test | Met |
| u4/NFR7.22 | u4:reliability | 削除の前の伝票の確認と削除を、同じ取引で行う | 成功（`db.inTransaction`） | Node: R1; u4 guard・concurrency | build-and-test | Met |
| u4/NFR7.23 | u4:reliability | 起動のとき、テーブル・索引・制約を準備する。制約がアプリ外の不正な書き込みを拒否 | 成功 | Node: R1; u4 schema | build-and-test | Met |
| u4/NFR7.24 | u4:reliability | 起動のとき、見張りの登録（u3 の口・u4 の口）が揃っていることを確かめる | 登録を抜くと起動が止まる | Node: R1; u4 guard | build-and-test | Met |
| u4/NFR7.25 | u4:reliability | 想定外の失敗は unexpected で返し、失敗のあとも同じ操作が成功 | 成功 | Node: R1; u4 planService・api | build-and-test | Met |
| u4/NFR7.26 | u4:reliability | バックアップの手順（README の 1 行）で足りる | README にある | 文書: `README.md` | build-and-test | Met |
| u4/NFR8.35 | u4:security | 予定のすべての操作はログインが必要。一般の利用者も登録・修正・削除できる | 成功 | Node: R1; u4 api | build-and-test | Met |
| u4/NFR8.36 | u4:security | すべての入力をサーバー側で検査。修正で出荷日・契約を書き換えても変わらない | 成功 | Node: R1; u4 api・validation | build-and-test | Met |
| u4/NFR8.37 | u4:security | SQL はパラメーターだけ。注入の値は他の行に影響しない | 成功 | Node: R1; u4 lintRules・stores | build-and-test | Met |
| u4/NFR8.38 | u4:security | 書き込みは JSON の本文だけ。応答に内部の情報を出さない | 成功 | Node: R1; u4 api | build-and-test | Met |
| u4/NFR8.39 | u4:security | 記録に入力の値を出さず、キーだけを出す | 成功 | Node: R1; u4 logging | build-and-test | Met |
| u4/NFR8.40 | u4:security | 口・見張りの操作を、公開の操作（OpenAPI）に載せない。見張りの前後でデータが変わらない | 成功 | Node: R1; u4 api・guard | build-and-test | Met |
| u4/NFR8.41 | u4:observability | 書き込みごとに記録を 1 行出す。結果の種類が実際と合う | 成功 | Node: R1; u4 logging | build-and-test | Met |
| u4/NFR8.42 | u4:observability | 起動の記録に見張りの登録の確認の結果を 1 行出す | 成功 | Node: R1; u4 guard | build-and-test | Met |
| u4/NFR9.6 | u4:performance | 予定 500 件の読み出しが 200 回の平均 50 ミリ秒以内 | 目標内（表明が成功） | Node: R2; u4 timing | build-and-test | Met |
| u4/NFR9.7 | u4:performance | `getPlans` と一覧の問い合わせが、予定の数によらず一定（`getPlans` 2 回以内・一覧 4 回以内） | 成功 | Node: R1; u4 stores・reference | build-and-test | Met |
| u4/NFR9.8 | u4:performance | 契約・配合の削除の見張りの数えが一定（予定 50・500・501 件で 3・3・4 回） | 成功 | Node: R1; u4 stores・guard | build-and-test | Met |
| u4/NFR9.9 | u4:performance | 書き込みが 100 回の平均 200 ミリ秒以内 | 目標内（表明が成功） | Node: R2; u4 timing | build-and-test | Met |
| u4/BR30-36 | u4:test（期待するカバレッジ） | BR30〜BR36 の各規則に、少なくとも 1 件のテスト | 対応表に BR30.1〜36.2 が並び、各行にテストがある | Node/jsdom: R1; u4 の各テスト | build-and-test | Met |
| u5/NFR1.10 | u5:reliability | 製造量は TEXT（小数 2 桁）で保存。`0`・`100`・`-1`・`1e1`・`4,0` は誤り | 成功 | Node: R1; u5 schema | build-and-test | Met |
| u5/NFR2.7 | u5:scalability | 同時の登録で伝票No・当日伝票累計台数が重ならない（確認・採番・保存は 1 つの取引） | 取引の効果（`db.inTransaction`・第 2 の接続の SQLITE_BUSY）が成功 | Node: R1; u5 concurrency（NFR2.7 を名指し） | build-and-test | Met |
| u5/NFR2.8 | u5:scalability | 主キー・一意の制約・外部キーが、取引を使わない書き込みへの最後の裏付けとして働く | 成功 | Node: R1; u5 schema・concurrency | build-and-test | Met |
| u5/NFR2.9 | u5:scalability | 修正・削除で対象が消えていたら not_found。削除の確認のあとにバッチが足されたら in_use | 成功 | Node: R1; u5 concurrency・slipService（NFR2.9 を名指し） | build-and-test | Met |
| u5/NFR2.10 | u5:scalability | 1 つのプロセスで動かす | 構成の前提 | Node: u5 concurrency。文書: `package.json` | build-and-test | Met |
| u5/NFR3.8 | u5:performance | 出荷実績の画面が 360px 以上で横スクロールなし | 実ブラウザで未実施 | jsdom: R1; u5 web/slips。手: 利用者が 360px・1024px で見る | none scheduled（利用者の手の確認） | Unverified |
| u5/NFR4.5 | u5:performance | 出荷実績の画面のすべての操作をキーボードだけで行える | jsdom で成功。実ブラウザは未確認 | jsdom: R1; u5 web/slips。手: 実ブラウザでキーボードだけで操作する | none scheduled（利用者の手の確認） | Unverified |
| u5/NFR5.5 | u5:observability | 記録に入力の値（車番・製造量・発時刻）を出さない。テストの値は架空 | 成功 | Node: R1; u5 logging。検索: `test-results.md` | build-and-test | Met |
| u5/NFR6.6 | u5:reliability | `src/server/slip/**`・`src/web/slip/**` の行カバレッジ 80% 以上 | 99.66%・97.65% | Node/jsdom: R1 | build-and-test | Met |
| u5/NFR7.27 | u5:scalability | 伝票 5 万件で、一覧・日の候補・採番が目標に収まり、実行計画に全件の走査なし | 目標内（表明が成功） | Node: R2; u5 timing・stores（NFR7.27 を名指し） | build-and-test | Met |
| u5/NFR7.28 | u5:reliability | 書き込みは全部成功か何も変えないか | 成功 | Node: R1; u5 slipService・concurrency | build-and-test | Met |
| u5/NFR7.29 | u5:reliability | 削除の前のバッチの件数の確認と削除を、同じ取引で行う。最大を消すと次の登録が同じ番号 | 成功 | Node: R1; u5 slipService・guard | build-and-test | Met |
| u5/NFR7.30 | u5:reliability | 起動のとき、テーブル・索引・制約を準備する。制約が不正な書き込みを拒否 | 成功 | Node: R1; u5 schema（NFR7.30 を名指し） | build-and-test | Met |
| u5/NFR7.31 | u5:reliability | 起動の組み立てで u5 の登録が揃っていることを確かめる。足し忘れで起動が止まる | 成功 | Node: R1; u5 guard（NFR7.31 を名指し） | build-and-test | Met |
| u5/NFR7.32 | u5:reliability | 想定外の失敗は unexpected。u5 の確認の失敗は標準エラーに理由つきで出る | 成功 | Node: R1; u5 slipService・guard | build-and-test | Met |
| u5/NFR7.33 | u5:reliability | バックアップの手順（README の 1 行）で足りる | README にある（専用のテストはない） | 文書: `README.md` | build-and-test | Met |
| u5/NFR8.43 | u5:security | 伝票のすべての操作はログインが必要。一般の利用者も書き込める | 成功 | Node: R1; u5 api（NFR8.43 を名指し） | build-and-test | Met |
| u5/NFR8.44 | u5:security | すべての入力をサーバー側で検査。修正で予定・番号を書き換えても変わらない | 成功 | Node: R1; u5 api・validation（NFR8.44 を名指し） | build-and-test | Met |
| u5/NFR8.45 | u5:security | SQL はパラメーターだけ。注入の値は他の行に影響しない | 成功 | Node: R1; u5 lintRules・stores | build-and-test | Met |
| u5/NFR8.46 | u5:security | 書き込みは JSON の本文だけ。応答に内部の情報を出さない | 成功 | Node: R1; u5 api・lintRules | build-and-test | Met |
| u5/NFR8.47 | u5:security | 記録に入力の値を出さない（`REDACT_PATHS` に 3 つの名前） | 成功 | Node: R1; u5 logging | build-and-test | Met |
| u5/NFR8.48 | u5:security | 口・見張り・C5 の操作を、公開の操作に載せない。見張りの前後でデータが変わらない | 成功 | Node: R1; u5 api・guard | build-and-test | Met |
| u5/NFR8.49 | u5:observability | 書き込みごとに記録を 1 行出す。結果の種類が実際と合う | 成功 | Node: R1; u5 logging | build-and-test | Met |
| u5/NFR8.50 | u5:observability | 起動の記録に `slip-port-check` の結果を 1 行出す | 成功 | Node: R1; u5 guard（NFR8.50 を名指し） | build-and-test | Met |
| u5/NFR9.10 | u5:performance | 伝票 5 万件で、読み出しが 200 回の平均 50 ミリ秒以内 | 目標内（表明が成功） | Node: R2; u5 timing | build-and-test | Met |
| u5/NFR9.11 | u5:performance | 一覧と C5 の読み出しの問い合わせが、伝票の数によらず一定（出荷日指定で 4 回以内） | 成功 | Node: R1; u5 reference・stores | build-and-test | Met |
| u5/NFR9.12 | u5:performance | 伝票を数える見張りが、予定ごとでなく 500 件ごとに 1 回 | 成功 | Node: R1; u5 stores・guard（NFR9.12 を名指し） | build-and-test | Met |
| u5/NFR9.13 | u5:performance | 書き込みが 100 回の平均 200 ミリ秒以内。採番の `MAX` が全件の走査にならない | 目標内（表明が成功） | Node: R2; u5 timing | build-and-test | Met |
| u5/BR40-46 | u5:test（期待するカバレッジ） | BR40〜BR46 の各規則に、少なくとも 1 件のテスト | 対応表に BR40.1〜46.1 が並び、各行にテストがある | Node/jsdom: R1; u5 の各テスト | build-and-test | Met |
| u6/NFR1.11 | u6:reliability | 練量は TEXT（小数 2 桁）で保存。設定値の `007` は `7` にそろえる。`0`・`100`・全角は誤り | 成功 | Node: R1; u6 schema・validation（NFR1.11 を名指し） | build-and-test | Met |
| u6/NFR2.11 | u6:scalability | 同時の登録・修正で、バッチ数・当日累計バッチ数が重ならない（duplicate で止まる） | 取引の効果が成功 | Node: R1; u6 concurrency | build-and-test | Met |
| u6/NFR2.12 | u6:scalability | キー・一意の制約・外部キーが、取引を使わない書き込みへの最後の裏付けとして働く | 成功 | Node: R1; u6 concurrency・stores（NFR2.12 を名指し） | build-and-test | Met |
| u6/NFR2.13 | u6:scalability | 修正・削除で対象が消えていたら not_found。修正の当日累計バッチ数が自分と同じなら重複にしない | 成功 | Node: R1; u6 batchService・concurrency | build-and-test | Met |
| u6/NFR2.14 | u6:scalability | 1 つのプロセスで動かす。取り込み（u8）は、アプリを止めて行う使い方を前提にしてよい | 構成の前提 | Node: u6 concurrency。文書: `package.json` | build-and-test | Met |
| u6/NFR3.9 | u6:performance | バッチの画面が 360px 以上で横スクロールなし | 実ブラウザで未実施 | jsdom: R1; u6 web/batches。手: 利用者が 360px・1024px で見る | none scheduled（利用者の手の確認） | Unverified |
| u6/NFR4.6 | u6:performance | バッチの画面のすべての操作をキーボードだけで行える（表面水率を飛ばす行を含む） | jsdom で成功。実ブラウザは未確認 | jsdom: R1; u6 web/batches。手: 実ブラウザでキーボードだけで操作する | none scheduled（利用者の手の確認） | Unverified |
| u6/NFR5.6 | u6:observability | 記録に入力の値（計量値・設定値・表面水率・練量・計量時刻）と明細を出さない。テストの値は架空 | 成功 | Node: R1; u6 logging・validation。検索: `test-results.md` | build-and-test | Met |
| u6/NFR6.7 | u6:reliability | `src/server/batch/**`・`src/web/batch/**` の行カバレッジ 80% 以上 | 100%・95.47% | Node/jsdom: R1 | build-and-test | Met |
| u6/NFR7.34 | u6:scalability | バッチ 20 万件・明細 200 万行まで。1 日 999 までの当日累計バッチ数 | 規模のデータで成功 | Node: R1・R2; u6 schema・timing（NFR7.34 を名指し） | build-and-test | Met |
| u6/NFR7.35 | u6:reliability | 登録は全部成功か何も変えないか（バッチも明細も残らない） | 成功 | Node: R1; u6 batchService・concurrency（NFR7.35 を名指し） | build-and-test | Met |
| u6/NFR7.36 | u6:reliability | 修正の入れ直しの途中で失敗しても、元のバッチと明細が残る | 成功 | Node: R1; u6 batchService・schema（NFR7.36 を名指し） | build-and-test | Met |
| u6/NFR7.37 | u6:reliability | 削除はバッチと明細を同じ取引で消す。最大を消すと初期値が同じ番号 | 成功 | Node: R1; u6 batchService・concurrency（NFR7.37 を名指し） | build-and-test | Met |
| u6/NFR7.38 | u6:reliability | 起動のとき、テーブル・索引・制約を準備する。制約が不正な書き込みを拒否 | 成功 | Node: R1; u6 schema（NFR7.38 を名指し） | build-and-test | Met |
| u6/NFR7.39 | u6:reliability | 起動の組み立てで u6 の登録が揃っていることを確かめる。足し忘れで起動が止まる | 成功 | Node: R1; u6 guard・startup; u7 startup（NFR7.39 を名指し） | build-and-test | Met |
| u6/NFR7.40 | u6:reliability | 想定外の失敗は unexpected。読めないキーで見張りと C6 を呼んでも例外にならない | 成功 | Node: R1; u6 batchService（NFR7.40 を名指し） | build-and-test | Met |
| u6/NFR7.41 | u6:reliability | バックアップの手順（README の 1 行）で足りる | README にある（専用のテストはない） | 文書: `README.md` | build-and-test | Met |
| u6/NFR8.51 | u6:security | バッチのすべての操作はログインが必要。一般の利用者も書き込める | 成功 | Node: R1; u6 api | build-and-test | Met |
| u6/NFR8.52 | u6:security | すべての入力をサーバー側で検査（14 行の明細は誤り）。修正で伝票・バッチ数を書き換えても変わらない | 成功 | Node: R1; u6 validation・lintRules（NFR8.52 を名指し） | build-and-test | Met |
| u6/NFR8.53 | u6:security | SQL はパラメーターだけ。注入の値は検査で誤りになるだけ | 成功 | Node: R1; u6 validation（NFR8.53 を名指し） | build-and-test | Met |
| u6/NFR8.54 | u6:security | 書き込みは JSON の本文だけ。応答に内部の情報（制約・表の名前）を出さない | 成功 | Node: R1; u6 api | build-and-test | Met |
| u6/NFR8.55 | u6:security | 記録に入力の値と明細を出さない | 成功 | Node: R1; u6 validation・logging（NFR8.55 を名指し） | build-and-test | Met |
| u6/NFR8.56 | u6:security | 見張り・C6 の操作を公開の操作に載せない。前後でデータが変わらない。読めないキーで 0 件 | 成功 | Node: R1; u6 guard・reference・logging（NFR8.56 を名指し） | build-and-test | Met |
| u6/NFR8.57 | u6:observability | 書き込みごとに記録を 1 行出す。結果の種類が実際と合う | 成功 | Node: R1; u6 logging | build-and-test | Met |
| u6/NFR8.58 | u6:observability | 起動の記録で、u6 の見張りの登録が確かめられる（`guard-check` の `Bin` に `u6`） | 成功 | Node: R1; u6 startup | build-and-test | Met |
| u6/NFR9.14 | u6:performance | 伝票 5 万・バッチ 20 万・明細 200 万行で、画面の読み出しが 200 回の平均 50 ミリ秒以内 | 目標内（表明が成功） | Node: R2; u6 timing（NFR9.14 を名指し） | build-and-test | Met |
| u6/NFR9.15 | u6:performance | `listBatchesOfSlips` が、1 日分 50・500 件 200・1000 件 400 ミリ秒以内。2 回の読みで 500 件ずつ | 目標内（表明が成功） | Node: R1・R2; u6 timing・reference・stores | build-and-test | Met |
| u6/NFR9.16 | u6:performance | 画面の読み出しの問い合わせが、バッチの件数によらず一定（7 回以内） | 成功 | Node: R1; u6 reference（NFR9.16 を名指し） | build-and-test | Met |
| u6/NFR9.17 | u6:performance | ビン・伝票の見張りが 200 回の平均 50 ミリ秒以内で、問い合わせ 1 回 | 目標内（表明が成功） | Node: R1・R2; u6 timing・guard | build-and-test | Met |
| u6/NFR9.18 | u6:performance | 登録・修正・削除が 100 回の平均 200 ミリ秒以内。重複の検査が全件の走査にならない | 目標内（表明が成功） | Node: R2; u6 timing・stores | build-and-test | Met |
| u6/NFR9.19 | u6:performance | 明細の入力表（13 行）を仮想化なしで描き、1 つの欄の入力の再計算はその行だけ。13 行をキーボードで続けて入力して遅れがない | jsdom では再計算の範囲が成功（NFR9.19 を名指し）。実ブラウザで「遅れがない」ことは未確認 | jsdom: R1; u6 web/batches。手: 利用者が実ブラウザで 13 行をキーボードで続けて入力する | none scheduled（利用者の手の確認） | Unverified |
| u6/BR50-55 | u6:test（期待するカバレッジ） | BR50〜BR55 の各規則に、少なくとも 1 件のテスト | 対応表に BR50.1〜55.1 が並び、各行にテストがある | Node/jsdom: R1; u6 の各テスト | build-and-test | Met |
| u7/NFR1.12 | u7:reliability | 小数桁 4 のビンでも帳票が失敗しない。桁 0〜4 のビンで m・〔A〕〔B〕の桁が合う | 成功 | Node: R1; u7 rounding（NFR1.12 を名指し） | build-and-test | Met |
| u7/NFR1.13 | u7:reliability | 帳票の数値はすべて表示用の文字（固定桁）で返し、number にしない | 禁止の規則と応答の型の確認が成功 | Node: R1; u7 lintRules・api | build-and-test | Met |
| u7/NFR2.15 | u7:scalability | 1 回の帳票の読み出し（11 回以内・7 回以内）は、書き込みを挟まず同じ時点のデータから作る | 成功 | Node: R1; u7 queries・unitWeighing | build-and-test | Met |
| u7/NFR2.16 | u7:scalability | 帳票は作成開始時点の写しで、あとの変更は反映されない（「プレビュー」を押し直したとき反映） | 成功（取引の中の差し込みから第 2 の接続が書いても、最初の読み出しの時点の値） | Node: R1; u7 queries・unitWeighing | build-and-test | Met |
| u7/NFR3.10 | u7:performance | 帳票の画面が 360px 以上で横スクロールなし。条件の欄は縦 1 列。紙面の枠だけ横スクロール | 実ブラウザで未実施 | jsdom: R1; u7 web/unitWeighing・web/deliveryNote。手: 利用者が `u7:test` の手順 7（360px・1024px）を行う | none scheduled（利用者の手の確認） | Unverified |
| u7/NFR3.11 | u7:performance | ブラウザの印刷の仕様: A4 縦・A5 横・余白 0・ヘッダーとフッターなし・1 ページ 1 枚・最後に空白のページなし・枠は印刷しない・紙面は等倍 | jsdom で `@page` の文字・要素の大きさ（209.5 × 296.5 mm・209.5 × 147.5 mm）・`break-after`・印刷の呼び出しが成功。実ブラウザの印刷のプレビューは未確認 | jsdom: R1; u7 web/unitWeighing・web/deliveryNote。手: 利用者が `u7:test` の手順 1〜3 を、最新の Chrome と Edge で行う（ブラウザの名前・版・結果を記録） | none scheduled（利用者の手の確認） | Unverified |
| u7/NFR3.12 | u7:performance | 帳票の中身とページ分けが旧アプリの正解データと一致（厳密）。位置は近似（はみ出し・重なり・切れがない） | ページ分けの 2 方式の一致と境界は成功。旧アプリとの一致（FR9.3）と、位置の近似（旧アプリの印刷結果との見比べ）は未実施 | Node: R1; u7 paginate; u8 reconcile/pagesRoute。手: 利用者が `u7:test` の手順 4（5 伝票ほどを旧アプリの印刷結果と見比べる）と `u8:test` の手順 3〜5 を行う | none scheduled（利用者の手の確認） | Unverified |
| u7/NFR4.7 | u7:performance | 帳票の画面のすべての操作をキーボードだけで行える（最後の欄の Enter でプレビューへ）。不合格は太字と枠でも示す | jsdom で成功。実ブラウザは未確認 | jsdom: R1; u7 web/unitWeighing・web/deliveryNote。手: `u7:test` の手順 8 | none scheduled（利用者の手の確認） | Unverified |
| u7/NFR5.7 | u7:observability | 記録に帳票の値を出さない。テストの値は架空 | 成功 | Node: R1; u7 api。検索: `test-results.md` | build-and-test | Met |
| u7/NFR6.8 | u7:reliability | `src/server/report/**`・`src/web/report/**` の行カバレッジ 80% 以上 | 96.94%・94.91% | Node/jsdom: R1 | build-and-test | Met |
| u7/NFR7.42 | u7:scalability | 1 回の帳票の上限（伝票 500・バッチ 2000・全ページ 1000）。上限ちょうどは成功、超えると invalid_input | 成功 | Node: R1・R2; u7 queries・timing | build-and-test | Met |
| u7/NFR7.43 | u7:scalability | 帳票の作成は同期で、作成中はほかの要求が待つ。待つ時間の最大はサンプルの規模で 1 秒 | 作成時間の目標（NFR9.20(a)）が成功することで間接的に担保。同時の操作の専用のテストはない（`code-summary.md` に記載） | Node: R2; u7 timing | build-and-test | Met |
| u7/NFR7.44 | u7:reliability | 帳票の作成は読むだけ。前後で全表の内容が同じ・ファイルが変わらない | 成功 | Node: R1; u7 api・queries | build-and-test | Met |
| u7/NFR7.45 | u7:reliability | 1 件でも組み立てられない伝票があれば、帳票全体を失敗にして部分的な帳票を返さない | 成功 | Node: R1; u7 unitWeighing | build-and-test | Met |
| u7/NFR7.46 | u7:reliability | 見つからない・空のものは、定められた扱い（空の文字・既定の値・警告）にし、失敗にしない | 成功 | Node: R1; u7 unitWeighing・queries | build-and-test | Met |
| u7/NFR7.47 | u7:reliability | 起動の組み立てに u7 の部品を足しても起動でき、2 つの操作が OpenAPI にある。組み込みの一覧は変わらない | 成功 | Node: R1; u7 startup（NFR7.47 の題と内容が一致） | build-and-test | Met |
| u7/NFR7.48 | u7:reliability | ページ分けは決定的で、境界で割れない（2 方式 `exact-integer`・`legacy-float32` の一致） | 行数 1〜200 と、バッチ 0〜99 の全件で一致 | Node: R1; u7 paginate（NFR7.48 を名指し） | build-and-test | Met |
| u7/NFR7.49 | u7:reliability | 想定外の失敗は unexpected。失敗のあとも同じ操作が成功。README の 1 行で足りる | 成功 | Node: R1; u7 unitWeighing・api。文書: `README.md` | build-and-test | Met |
| u7/NFR8.59 | u7:security | 帳票の 2 つの操作はログインが必要。管理者と一般で同じ中身 | 成功 | Node: R1; u7 api | build-and-test | Met |
| u7/NFR8.60 | u7:security | すべての入力をサーバー側で検査（範囲外の日付・存在しない日付・逆転・誤った出荷No など） | 成功 | Node: R1; u7 condition・api・rounding（NFR8.60 を名指し） | build-and-test | Met |
| u7/NFR8.61 | u7:security | u7 は SQL を持たず、読み出しの口だけを通す。u2・10 進の部品の読み込みの場所を限る | 禁止の規則と構造のテストが成功 | Node: R1; u7 lintRules・api | build-and-test | Met |
| u7/NFR8.62 | u7:security | 帳票の応答に `Cache-Control: no-store`。応答に内部の情報なし。ファイルが増えない | 成功 | Node: R1; u7 api（NFR8.62 を名指し） | build-and-test | Met |
| u7/NFR8.63 | u7:security | 記録に帳票の値を出さない（伏せ字の設定を含む） | 成功 | Node: R1; u7 api | build-and-test | Met |
| u7/NFR8.64 | u7:observability | 帳票の作成ごとに記録を 1 行出す（時間・件数・結果の種類。値は出さない） | 成功 | Node: R1; u7 api | build-and-test | Met |
| u7/NFR8.65 | u7:observability | 作れなかった伝票の原因をたどれる（キーと field の名前。値と message は出さない） | 成功 | Node: R1; u7 unitWeighing・api | build-and-test | Met |
| u7/NFR8.66 | u7:observability | 遅い帳票（5 秒超）を記録から見つけられる（warn。100 伝票を超える場合は info） | 成功（`code-summary.md` は専用のテストがないと書くが、`遅い帳票の記録（NFR8.66）` のテストがある） | Node: R1; u7 unitWeighing（NFR8.66 を名指し） | build-and-test | Met |
| u7/NFR9.20(a) | u7:performance | 36 伝票・66 バッチ・536 明細の帳票の作成（サーバーの中）が、20 回の平均 1 秒以内・最大 2 秒以内。全 36 伝票・全ページが返る | 目標内（表明が成功） | Node: R2; u7 timing（NFR9.20 を名指し）。実装時の実測は平均 72 ミリ秒 | build-and-test | Met |
| u7/NFR9.20(b) | u7:performance | 受信と先頭ページの描画が 2 秒以内（手の確認） | 未実施 | 手: 利用者が実ブラウザで測る（`u7:test` の手順 6）。ブラウザの名前・版・時間を記録 | none scheduled（利用者の手の確認） | Unverified |
| u7/NFR9.21 | u7:performance | 上限（伝票 500・バッチ 2000・全ページ 1000）での時間（5 回の平均 8 秒以内）と、上限超えの判定の時間（1〜2 秒以内） | 目標内（表明が成功） | Node: R2; u7 timing（NFR9.21 を名指し）。実装時の実測は 500 伝票 × 4 バッチで平均 1117 ミリ秒 | build-and-test | Met |
| u7/NFR9.22 | u7:performance | 問い合わせの回数が、伝票の数によらず一定（単位量計量 11 回以内・納入書 7 回以内。入力の誤りは 0 回） | 成功 | Node: R1; u7 queries（NFR9.22 を名指し） | build-and-test | Met |
| u7/NFR9.23 | u7:performance | 納入書の作成が 50 回の平均 100 ミリ秒以内。同じ予定の伝票 200 件で 300 ミリ秒以内。201 件は invalid_input | 目標内（表明が成功） | Node: R2; u7 timing（NFR9.23 を名指し） | build-and-test | Met |
| u7/NFR9.24 | u7:performance | 応答の大きさが、サンプルの規模で 1 MB 以内、上限いっぱいで 16 MB 以内 | 目標内（表明が成功）。実装時の実測は約 350KB・約 7.7MB | Node: R2; u7 timing（NFR9.24 を名指し） | build-and-test | Met |
| u7/NFR9.25 | u7:performance | 画面の描画は表示中の 1 ページだけ（3000 要素以内）。ページ送り・拡大率は 100 ミリ秒の目安。「印刷」から印刷の画面が開くまで 3 秒（約 60 ページ）。1000 ページは 60 秒以内で、画面が固まらない | jsdom では、描くページが 1 つだけ・拡大率で再取得しないことまで。時間（印刷の準備・メモリ）は未測定 | jsdom: R1; u7 web/unitWeighing。手: 利用者が `u7:test` の手順 5・6 を行い、100・300・1000 ページの準備の時間とメモリを記録 | none scheduled（利用者の手の確認） | Unverified |
| u7/NFR9.26 | u7:performance | S-5 を開くときの初期値の読み出しは 2 回だけ（`/api/slips/dates` と `report-criteria`） | jsdom で成功 | jsdom: R1; u7 web/unitWeighing | build-and-test | Met |
| u7/BR60-66 | u7:test（期待するカバレッジ） | BR60〜BR66 の各規則に、少なくとも 1 件のテスト | 対応表に BR60.1〜66.1 が並び、各行にテストがある | Node/jsdom: R1; u7 の各テスト | build-and-test | Met |
| u8/NFR1.14 | u8:security | 10 進の値は文字のまま扱う。数として保存された値で止まる | 成功 | Node: R1; u8 import/mapping・validate・guards/lintRules | build-and-test | Met |
| u8/NFR1.15 | u8:security | 変換の規則は 2 つだけ（比率 0 は NULL。`3.30` は `3.30` で入る） | 成功 | Node: R1; u8 import/mapping（NFR1.15 を名指し） | build-and-test | Met |
| u8/NFR1.16 | u8:security | 黙って直さない。値を失う変換をしない。補正の個数を要約に出す | 成功 | Node: R1; u8 import/mapping・validate（NFR1.16 を名指し） | build-and-test | Met |
| u8/NFR2.17 | u8:security | 取り込みの前に、参照の整合・重複・一意制約を調べる | 成功 | Node: R1; u8 import/validate・constraints | build-and-test | Met |
| u8/NFR2.18 | u8:security | 件数が合う（旧 DB の表ごとの件数と取り込み先） | 成功 | Node: R1; u8 import/counts・importFlow | build-and-test | Met |
| u8/NFR2.19 | u8:security | 取り込みは 1 つの書き込みの取引。失敗したら何も残らない | 成功 | Node: R1; u8 import/importAtomic・importFailure | build-and-test | Met |
| u8/NFR2.20 | u8:security | 再実行しても壊れない（失敗後に直して成功。成功後の 2 回目は拒否） | 成功 | Node: R1; u8 import/importRerun | build-and-test | Met |
| u8/NFR2.21 | u8:security | 書き終わったあとの検査も取引の中で行い、失敗で取り消す | 成功 | Node: R1; u8 import/importAtomic・sqliteError | build-and-test | Met |
| u8/NFR4.8 | u8:security | 使い方を `README.md` に書き、`--help` で短い使い方を出す。引数なしの実行で使い方が出る | README に節がある。引数なしの入口の確認（子プロセス）が成功。**文面は `npm run reconcile` と書くが、実際の script 名は `compare:legacy`**（文面の食い違い） | Node: R1; u8 guards/entry。文書: `README.md`（「開発用の道具」） | build-and-test | Met |
| u8/NFR6.9 | u8:security | `tools/**` の行カバレッジ 80% 以上 | 全体 97.52% の内。`tools/common` 92.57%・`import-legacy` 97.16%・`reconcile` 96.08% | Node: R1 | build-and-test | Met |
| u8/NFR6.10(a) | u8:security | u8 のテストは、取り込み・突き合わせ・守り・時間の 4 種類で、架空の見本を通しで動かす。手計算の小さい例で、取り込み → 突き合わせ → 差 0 | 4 種類がすべて成功。通しの 1 本（差 0 と、値を 1 つ変えての差の検出）も成功 | Node: R1・R2; u8 の各テスト | build-and-test | Met |
| u8/NFR6.10(b) | u8:security | 実サンプルでの突き合わせ（FR9.3）を、利用者の控えを使って手元で実行する。記録は件数だけ | 未実施 | 手: 利用者が `u8:test` の「手の確認の手順」2〜5 を行い、件数と一致・不一致の数を `code-summary.md` に記録 | none scheduled（利用者の手の確認） | Unverified |
| u8/NFR7.50 | u8:security | 終了コード 0〜5 を決める。各コードになる入力 | 成功 | Node: R1; u8 guards/entry・errors・args | build-and-test | Met |
| u8/NFR7.51 | u8:security | 全件を比べる。落ちを成功にしない。比べた値が 0 件は 1。`--allow-partial` は 5 | 成功 | Node: R1; u8 reconcile/reconcileCompleteness・partial | build-and-test | Met |
| u8/NFR7.52 | u8:security | 10 進の文字のまま、許容差 0 で比べる（`3.3` と `3.30` は差） | 成功 | Node: R1; u8 reconcile/compare・reconcileFlow | build-and-test | Met |
| u8/NFR7.53 | u8:security | 差の報告の形（伝票のキー・帳票・項目・期待・実測。200 件超は要約に総数） | 成功 | Node: R1; u8 reconcile/diffReport・reconcileFlow | build-and-test | Met |
| u8/NFR7.54 | u8:security | 突き合わせは取り込み先を変えない（ハッシュが同じ）。一時のフォルダが残らない | 成功 | Node: R1; u8 reconcile/reconcileSafety | build-and-test | Met |
| u8/NFR7.55 | u8:security | ページ分けの照合は、正解にあるときだけ。2 つの方式の合う方が要約に出る | 成功（期待は新システムの出力で固定したもので、独立な正解ではない） | Node: R1; u8 reconcile/pagesRoute | build-and-test | Met |
| u8/NFR7.56 | u8:security | 正解データは旧システムの出力だけから作る。`source` のない・`new-system` は拒否（終了コード 3） | 成功 | Node: R1; u8 reconcile/truthLoad・truthCheck・reconcileSafety | build-and-test | Met |
| u8/NFR7.57 | u8:security | 正解データの控え方を現実の量で成り立つ手順にする。旧アプリの PDF から機械的に取り出し（主）、6 伝票以上の手の見比べ（従）、件数・書式・入力の照合で誤りを見つける | **取り出し部品（分岐 B）は作っていない**。検算の部品（`truthCheck`）は成功。控える作業は未実施 | Node: R1; u8 reconcile/truthCheck・truthLoad。手: 利用者が `u8:test` の手順 3（旧アプリで全伝票を控える）を行うか、分岐 B（PDF を読む開発用の依存。別の作業）に進むかを、依頼者が決める | none scheduled（依頼者の判断と利用者の手の作業） | Unverified |
| u8/NFR7.58 | u8:security | 旧アプリの表記と新システムの固定桁の文字の対応表を持つ（表にない違いは直さず差にする） | 成功 | Node: R1; u8 reconcile/notation | build-and-test | Met |
| u8/NFR8.67 | u8:security | 場所は引数か環境変数で渡し、既定値を持たない。ドライブ文字・`shukka.db` の文字がない | 成功 | Node: R1; u8 guards/structure・args（NFR8.67 を名指し） | build-and-test | Met |
| u8/NFR8.68 | u8:security | 認証情報を持たない。パスワードが全出力に出ない | 成功 | Node: R1; u8 reconcile/reconcileCompleteness・reconcileFlow・guards/structure | build-and-test | Met |
| u8/NFR8.69 | u8:security | 旧 DB は読むだけ（ハッシュ・大きさ・変更時刻が同じ）。`-wal`・`-journal` があれば拒否 | 成功 | Node: R1; u8 import/importGuards・importRerun | build-and-test | Met |
| u8/NFR8.70 | u8:security | 既存のデータの上書きを防ぐ（取り込み済みの DB・旧 DB と同じパスは拒否） | 成功 | Node: R1; u8 import/importGuards・importRerun | build-and-test | Met |
| u8/NFR8.71 | u8:security | データを追跡される場所に置かない（禁止の場所は終了コード 2）。`local-data/` は無視される | 成功 | Node: R1; u8 guards/paths・structure | build-and-test | Met |
| u8/NFR8.72 | u8:security | 出力にデータの値を出さない（差の一覧だけ例外で、先頭に注意の行） | 成功 | Node: R1; u8 guards/output・lintRules・import/importFailure | build-and-test | Met |
| u8/NFR8.73 | u8:security | 本番のコードから u8 を読み込まない（`src/**` から `tools/**` への参照を禁止。`dist/web` に `tools/` がない） | 成功 | Node: R1; u8 guards/lintRules・structure・reconcile/reconcileCompleteness | build-and-test | Met |
| u8/NFR8.74 | u8:security | 入力を検査する（未知の引数・表や列の不足・版の違う正解データ・巨大なファイル）。`eval`・`new Function` がない | 成功 | Node: R1; u8 guards/args・structure | build-and-test | Met |
| u8/NFR8.75(a) | u8:security | 公開のテストの値は架空だけ。`*.db`・`*.sqlite` を追跡しない。`--confirmed-fictional` がなければ何も読まない | テストの値は架空（検索でヒットした会社名らしい語は、すべて `テスト…`）。`*.db`・`*.sqlite` はない。`--confirmed-fictional` なしは終了コード 2 | Node: R1; u8 import/importGuards・guards/structure。検索: `test-results.md` | build-and-test | Met |
| u8/NFR8.75(b) | u8:security | 実データの混入を、取り込みの前に、利用者がローカルで目で確かめる（AC8.1.4・C9）。コミットの前にも `git status` で確かめる（`project.md` の Mandated） | 未実施（利用者の作業。コミットは、この確認の結果を利用者が見てから） | 手: 利用者が `u8:test` の「実データの確認の手順」1〜5 と「手の確認の手順」1 を行う（値は書かない） | none scheduled（利用者の手の確認） | Unverified |
| u8/NFR8.76 | u8:security | 外へ通信しない（`http://` の相手は `127.0.0.1` だけ）。新しい依存を足さない | 成功。`package.json` の依存は、今回変更していない | Node: R1; u8 reconcile/reconcileCompleteness・guards/structure | build-and-test | Met |
| u8/NFR8.77 | u8:security | 終わりの要約は決まった項目だけで、値を含まない | 成功 | Node: R1; u8 guards/output・import/importFailure・reconcile/reconcileSafety | build-and-test | Met |
| u8/NFR9.27 | u8:security | サンプルの規模（36 伝票・536 明細）の取り込みが、20 回の最大 5 秒以内。旧 DB の読みは 18 回で一定 | 静かなとき: 最大 2,574・1,695・561 ミリ秒（D-T1〜D-T3）・842 ミリ秒（D-RU8）。いずれも目標内。1 回目の組は 1,386・1,204・1,560 ミリ秒（T1〜T3）で成功、RU8 は 8,807 ミリ秒で失敗（別のプロジェクトのテストが動いていた間）。前回は 496〜601 ミリ秒 | Node: R2・RU8・D-RU8; u8 timing | build-and-test | Met |
| u8/NFR9.28 | u8:security | （目安。要件ではない）10 万行の見本の取り込みの時間とメモリを記録する。目安を超えても失敗にしない | D-T1〜D-T3: 8,578・6,037・4,686 ミリ秒、maxRSS 205・280・281 MB（記録のみ。件数が一致して成功）。前回は 4,027〜4,711 ミリ秒 | Node: R2; u8 timing | build-and-test | Met |
| u8/NFR9.29 | u8:security | 36 伝票の突き合わせ（起動・ログイン・取得・比べを含む）が 60 秒以内。501 伝票でも範囲が分かれて全件を比べる | D-T1〜D-T3: 7,866・1,975・1,165 ミリ秒、D-RU8: 2,412 ミリ秒（いずれも 60 秒以内）。前回は 1,269〜1,325 ミリ秒 | Node: R2・D-RU8; u8 timing | build-and-test | Met |
| u8/NFR-list | u8:test（期待するカバレッジ） | NFR7.50〜7.58・NFR8.67〜8.77・NFR1.14〜1.16・NFR2.17〜2.21 の各番号に、少なくとも 1 件のテスト | 対応表（`code-summary.md`）に各番号が並び、テストがある（NFR7.57 は、検算の部品のテストだけで、取り出し部品はない） | Node: R1; u8 の各テスト | build-and-test | Met |
| u8/FR9.3 | req（FR9.3）、u8 の AC8.2.1〜8.2.3 | 旧アプリの出力（正解データ）と、新システムの帳票（納入書・単位量計量印字記録）を、全伝票・全項目で文字の完全一致で比べて、差 0 になる（「最も重要な確認」。`team.md`） | **未実施**。道具は作られ、架空の見本の小さい例では成功。実サンプルの全 36 伝票は比べていない（正解データがまだない）。終了コード 0 になるのは、全伝票・全項目に `complete: true` の控えがあるときだけ | Node: R1; u8 reconcile/reconcileFlow・reconcileCompleteness。手: 利用者が旧アプリで全伝票の納入書と単位量計量印字記録を控え（`legacy-manual`）、`npm run compare:legacy` を実行する。全件を控えるか、分岐 B に進むか、未達を了解するかを、依頼者が決める | none scheduled（利用者の手の作業と依頼者の判断） | Unverified |
| story/AC2.4.2 | story（AC2.4.2） | 管理者が会社名を変更して登録すると、納入書と単位量計量印字記録に、変更後の会社名が印字される | Loop-back 2 で足したテスト `companyName.test.ts`（11 件）が成功（CN・R1・RU7 229 件）。会社名を変更して登録すると、納入書と単位量計量印字記録の両方が変更後の値になり、変更前の値は出ない。未設定は空。`sensor-traceability` は `u7-reporting: tests/u7/server/companyName.test.ts` を built_in として出す | Node: CN・R1・RU7; u7 companyName（11 件。AC2.4.2・「会社名・工場名の印字」・複数伝票・名前の端）。実装（`deliveryNote.ts` の `joinNames`・`unitWeighing.ts`）はこの段階で変更なし | build-and-test | Met |
| story/AC2.4.4 | story（AC2.4.4） | 会社名か工場名の片方が空のとき、もう一方だけが印字される（両方空なら空欄） | 同じテスト（11 件）が、両方ある・会社名だけ・工場名だけ・両方空（空欄）・空白だけの工場名・50 文字・前後の空白・全角と記号を確かめて成功。`sensor-traceability` は built_in | Node: CN・R1・RU7; u7 companyName | build-and-test | Met |

## 件数の内訳

件数は、この表の行を数えた（検算の方法は、末尾の Review）。

| Verdict | 件数 |
|---|---|
| Met | 233 |
| Not Met | 0 |
| Unverified | 23 |
| N/A | 1 |
| 合計 | 257 |

- 前回（Loop-back 1 のあと）からの変化: `story/AC2.4.2`・`story/AC2.4.4` が Unverified から Met になった（Met 231 → 233、Unverified 25 → 23）。その前の変化: `u2/NFR9.1(a)` が Not Met から Met（230 → 231）。ほかの行の判定は変わらない。
- Not Met（0）: なし。ただし 1 回目の実行の時間のテストの失敗（`test-results.md`）は、静かなときのやり直しで解消した扱い。
- Unverified（23）の内訳（どこで何を確かめたか）:
  - **実ブラウザだけが未実施（19 件）**: `G/NFR9-e2e`、`u1/NFR3.1`・`NFR3.2`・`NFR4.1`、`u3/NFR3.6`・`NFR4.3`、`u4/NFR3.7`・`NFR4.4`、`u5/NFR3.8`・`NFR4.5`、`u6/NFR3.9`・`NFR4.6`・`NFR9.19`、`u7/NFR3.10`・`NFR3.11`・`NFR4.7`・`NFR9.20(b)`・`NFR9.25`、`u7/NFR3.12`（旧アプリの印刷との見比べを含む）。いずれも Node と jsdom（DOM エミュレータ）で確かめられる範囲までは成功しており、残りは利用者が実ブラウザ（Chrome・Edge）で行う手の確認。**ゲートで「実ブラウザでは未確認」と伝える対象**。
  - **人の作業が要る（4 件）**: `u8/NFR6.10(b)`・`NFR7.57`・`NFR8.75(b)`・`FR9.3`（旧アプリの正解データを手で控える・旧 DB の中身の目視・全件の突き合わせ。ブラウザの問題ではない）。
  - テストの不足: 0 件（前回の 2 件は、Loop-back 2 で解消）。
- 全 23 件（行の一覧）: `G/NFR9-e2e`、`u1/NFR3.1`・`NFR3.2`・`NFR4.1`、`u3/NFR3.6`・`NFR4.3`、`u4/NFR3.7`・`NFR4.4`、`u5/NFR3.8`・`NFR4.5`、`u6/NFR3.9`・`NFR4.6`・`NFR9.19`、`u7/NFR3.10`・`NFR3.11`・`NFR3.12`・`NFR4.7`・`NFR9.20(b)`・`NFR9.25`、`u8/NFR6.10(b)`・`NFR7.57`・`NFR8.75(b)`・`FR9.3`。
- N/A（1）: `G/TC-CI`（Owning Stage `ci-pipeline`）。

## 準備の評価（readiness）

| 観点 | 評価 | 理由 |
|---|---|---|
| ビルドの準備（build-ready） | 準備できている | 型・ESLint・Prettier・`vite build` が通り、`dist/web` ができる |
| テストの準備（test-ready） | 一部 | Node と jsdom のテストは通る（時間のテストも 3 回とも成功）。実ブラウザのテストの道具がない |
| 受け入れの準備 | **未達** | 旧アプリとの全件の突き合わせ（FR9.3）が未実施。これが最も重要な確認（`team.md`） |
| 動かす準備（deployment-ready。自分の PC で起動できること） | 手の確認が残る | 起動は Node のテストで確かめた（5 秒以内・設定の誤りで止まる・再起動）。実ブラウザで画面を一通り動かす確認は未実施 |

## 実ブラウザについて（Step 12 のための 1 行）

画面の確認（360px・1024px の幅、キーボード、印刷）は、jsdom（DOM エミュレータ）で動かしたもので、実ブラウザでは確かめていない。このため、画面に関わる目標は、ブラウザの目標として Unverified にした。

## 既知の限界と、残っている項目

1. **u2 の 1 伝票の時間（NFR9.1(a)）は Met になったが、余裕は小さい**: Loop-back 1（`src/calc/` の 5 ファイルの修正。丸め・桁・順序・目標・テストは不変）のあと、前回は CPU が静かなときの 4 回がすべて成功した。今回は、別のプロジェクトのテストが同じ PC で動いていた 1 回目の組で、2 回（24.17・20.24 ミリ秒）が目標を超え、静かなときにやり直した 3 回と `tests/u2` はすべて成功した。つまり、**PC が忙しいと、この目標は割れる**（目標との差は 1.0〜1.2 倍）。時間のテストは平均の値を出さないので、余裕の大きさは分からない。実装担当の測定は 14〜20 ミリ秒（目標 20）で、このパソコン（P コアと E コアの混在）は同じ処理でも 1.5〜2 倍ぶれるため、負荷が高いときや別のパソコンでは再び超える可能性がある。目標は下げていない。余裕を確かめたい場合は、平均値を出力する測り方（テストは変えず、別の測定）を検討できる。
   - 付記: 修正で、`parseDecimal`（4096 件）と `surfaceFactor`（256 件）の結果の使い回し（モジュールの変数）が入った。u2 の NFR2.1（状態を持たず、呼び出しごとに独立）は、結果が入力だけで決まる（Decimal は不変・上限で全消去）ので、テストは成功している（Met のまま）。方針の文は u2 の `security-design.md` に明記済み（`code-summary.md` の記述による。この段階では設計文書を読み直していない）。
2. **FR9.3 が未実施**: 旧アプリの正解データがない。全件を手で控える（利用者の作業。量が多い）、PDF を機械的に読む分岐 B（別の作業。開発用の依存が増える）、未達を了解する、のどれにするかは依頼者が決める。納入書だけ `complete: true` の伝票は、単位量計量印字記録を控えなくても全項目とみなす実装の解釈（u8 の Assumptions）も、依頼者の確認が要る。
3. （解決済み）AC2.4.2・AC2.4.4（会社名・工場名の印字）を確かめるテストがなかった件は、Loop-back 2 で `tests/u7/server/companyName.test.ts`（11 件）が足され、成功した。
4. **実ブラウザでの確認が全くない**（画面幅・キーボード・印刷・表示までの時間）。手順は u7・u8 の `unit-test-instructions.md` にある。
5. **指示書・設計の文書と実際の食い違い（コードの問題ではない。他ユニットの文書は直していない。この段階の文書の記述は事実に合わせた）**: (i) u2 の `unit-test-instructions.md` と `nfr-design/security-design.md` の時間の目標が 5 ミリ秒・0.2 秒のまま（`nfr-requirements` の NFR9.1 とテストは 20 ミリ秒・1 秒。2026-12-10 の本人の見直しが、一部の文書に反映されていない）。(ii) 各ユニットの指示書は、`npx vitest run tests/uN` に時間のテストが含まれないと書くが、実際は含まれる。(iii) u8 の NFR4.8 の文面（`u8-dev-tools/nfr-requirements/security-requirements.md` の 75 行目）は `npm run reconcile` と書くが、実際の script 名は `compare:legacy`（`package.json`・`README.md`）。(iv) u7 の `code-summary.md`（83 行目）は NFR8.66 の専用のテストがないと書くが、`tests/u7/server/unitWeighing.test.ts` に「遅い帳票の記録（NFR8.66）」のテストがあり、前回・今回とも成功している（Matrix は Met）。(v) u2 には、指示書が言う `code-summary.md` の BR の対応表がない（BR22.4 を名指しするテストもない）。
6. **CI の矛盾の可能性**: `team.md` は「自動の実行（CI）は使わない」と書くが、実行計画には後続の `ci-pipeline`（EXECUTE）がある。この段階では、指示どおり `ci-pipeline` の責任（N/A）とした。CI Pipeline の段階で、手元で実行する方針との整合を、依頼者が決める。
7. **カバレッジの余裕が小さい場所**: `src/server` 直下のファイル（u1 の起動・組み立て）が行 81.19%（全体の下限 80% に近い。この区画の下限は別にない）。
8. **記録（コミット）の前の実データの確認**: 今回書いた文書は確認した（`test-results.md`）。旧 DB のサンプルの目視は利用者の作業で、コミットは、その結果を利用者が見てから行う（`project.md` の Mandated）。
9. この段階では、ソース・設定・テストを変えていない（Loop-back 1 の `src/calc/` の修正は、Code Generation〔u2〕のもの）。コミットはしていない。`local-data/` は今回も残っていない。

## Sources

- `code-generation/code-generation-plan.md`（u1〜u8。`## Testing Contract`）、`code-generation/unit-test-instructions.md`（u1〜u8）、`code-generation/code-summary.md`（u1〜u8）。
- `nfr-requirements/*`・`nfr-design/*`（u1〜u8）。目標の一覧の元。
- `inception/requirements-analysis/requirements.md`（FR9.3・NFR1〜NFR9）、`inception/user-stories/stories.md`（AC）。
- `aidlc-state.md`（Test Strategy: Standard、`ci-pipeline` は EXECUTE で `[ ]`）、`team.md`・`project.md`・`org.md`・`phases/construction.md`。
- 実行の結果: `test-results.md`。追跡: `cross-unit-traceability.md`。

## Assumptions & Open Questions

- 非機能要件の細目 1 つを 1 行にした。1 つの細目が 2 つの目標を含むものは、2 行に分けた（u2 NFR9.1・u7 NFR9.20・u8 NFR6.10・NFR8.75）。[assumption]
- 実ブラウザで動かしていない画面の目標（画面幅・キーボードの操作・印刷・ブラウザでの時間）は、jsdom のテストが成功しても `Unverified` にした。状態を文字とアイコンで示すこと（`u1/NFR4.2`）は、マークアップの確認として Met にした。[assumption]
- ユニットの Code Generation で点検済みのテストを、全件読み直さず、「成功した」ことと、NFR の番号・題・NFR の「確かめ方」の欄との照合で Met とした。[assumption]
- `G/TC-volume` の「部品ごとに 5〜8 件」は、ユニットごとの件数の合計が見込み以上であることで確かめた。部品ごとの件数は数え直していない。[assumption]
- 目標のうち、弱めたもの・N/A にしたものは、CI の 1 件（指示のとおり）以外にない。[assumption]
- 残る Unverified 23 件（実ブラウザ 19・人の作業 4）をどう扱うか（ゲートで伝えて承認を求める）は、親（呼び出し側）が決める。この段階では、`aidlc engine orchestrate report` を呼んでいない。[assumption]
- 1 回目の時間のテストの失敗（u2 の 1 伝票・36 伝票の合計・u8 の取り込み）は、同じ PC で別のプロジェクトのテスト（`Tokyo.Hanbai.Api.Tests`。CPU 約 400%）が動いていたことと、同じ組の u8 の値が通常の 2〜3 倍遅かったことから、環境の負荷によるものとし、静かなときのやり直しの成功で u2 の NFR9.1(a) を Met とした。ただし、やり直しの組でも u8 の値は通常より遅い回があり（最大 7,866 ミリ秒）、PC は完全には静かでなかった。負荷の原因の証拠は、プロセスの 1 回の観測である。[assumption]
- u2 の NFR9.1(a) の平均値は出力されない。余裕の大きさは、別の測定をしない限り分からない。[assumption]

## Review

- 件数の検算: 表の行を機械的に数えた（列数 7 が全行で一致・Target ID の重複なし）。Met 233・Not Met 0・Unverified 23・N/A 1。合計 257 行。内訳は、ユニットの NFR の細目 238 行（u1 43・u2 11・u3 31・u4 27・u5 28・u6 31・u7 33・u8 34。すべて 1 行ずつ載せた）、2 行に分けた 4 件（u2 NFR9.1・u7 NFR9.20・u8 NFR6.10・NFR8.75）、ユニットの「期待するカバレッジ」の行 7（`BR` の行 6 と `NFR-list`）、プロジェクト全体の行 5、`FR9.3` 1、`story/` 2。238 + 4 + 7 + 5 + 1 + 2 = 257。
