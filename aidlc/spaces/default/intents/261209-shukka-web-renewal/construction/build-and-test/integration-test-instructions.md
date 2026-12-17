# 統合テストの手順 — ユニットをまたぐ境界（テスト方針: Standard）

方針は Standard（主な境界の統合のテスト）。新しいテストは書かず、既存のテストのうち、ユニットをまたぐ境界を担うものを探して、実行し、記録した。実行は `npm run check`（R1）と、各ユニットの `npx vitest run tests/uN`（RU1〜RU8）。結果は `test-results.md`。

## テストの道具と設定

- Vitest。サーバー側は Node の環境で、**本物の SQLite（メモリ上。同時登録と読み取りの確認だけ一時のファイル）**と、本物の u1〜u7 の部品を、`tests/uN/support/harness.ts` で組み立てる（u7 の `harness.ts` は u6 の `setupBatch` を通して、u3・u4・u5・u6 の本物の部品を組み、`buildApp` で HTTP の入口を作って `inject` で呼ぶ）。
- 画面のテストは **jsdom（DOM エミュレータ）**。API の呼び出し層（`src/web/*/api.ts`）だけを差し替える。**実ブラウザでの統合の確認はない。**
- 取り込み・突き合わせ（u8）は、本物の `startServer`（`127.0.0.1`・乱数のパスワード・空きポート）と本物の SQLite を使い、HTTP で帳票を取る。
- テストの値は、架空のものだけ（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` と手で決めた数）。

## 実行するコマンド

```
npm run check                      # R1。全体（カバレッジつき）。境界のテストを全部含む
npx vitest run tests/u3            # 境界ごとに絞るとき（u4〜u8 も同じ形）
npx vitest run tests/u7/server tests/u6/server/guard.test.ts   # 例: 帳票と動荷重の境界だけ
```

- 時間のテストは、`npx vitest run --project timing`（`performance-test-instructions.md`）。
- カバレッジの下限は、全体の行 80%（`vitest.config.ts`）。統合のテストの専用の下限はない。

## 境界と、担うテスト

結果の欄は、R1（`npm run check`・exit 0）と、該当する RU の実行がすべて成功したことを指す。「場所」は、Node、jsdom（DOM エミュレータ）、実ブラウザのどれで動かしたか。

| # | 境界 | 担う既存のテスト | 場所 | 結果 |
|---|---|---|---|---|
| B1 | u1 の認証 → 各ユニットの API（未ログインは 401、管理者だけの書き込みは 403） | `tests/u1/server/apiHardening.test.ts`（宣言のない `/api/` も 401）、`api.test.ts`（OpenAPI が C8 と食い違わない・管理者だけの操作 401/403/200）、`tests/u3/server/apiSecurity.test.ts`、`tests/u4/server/api.test.ts`、`tests/u5/server/api.test.ts`、`tests/u6/server/api.test.ts`、`tests/u7/server/api.test.ts` | Node | 成功 |
| B2 | u3 のマスタ → u4 の予定（契約・配合・ビンの参照と、削除の見張り） | `tests/u4/server/guard.test.ts`（u3 の口に u4 が登録・使用中の契約と配合は削除不可・見張りは取引の中・件数 1 回）、`tests/u4/server/reference.test.ts`（u3 の `getMixesAndContracts` を使う読み出し）、`tests/u3/server/guard.test.ts` | Node | 成功 |
| B3 | u4 の予定 → u5 の実績（予定の存在確認・採番・予定の削除の見張り） | `tests/u5/server/guard.test.ts`（`plan-port-check`・伝票がある予定は削除不可・`SLIP_UNIT` の足し忘れの検出）、`reference.test.ts`、`concurrency.test.ts`（外部キー・取引） | Node | 成功 |
| B4 | u5 の実績 → u6 の動荷重（伝票の存在確認・バッチ数・伝票の削除の見張り） | `tests/u6/server/guard.test.ts`（u5 の口に u6 が登録・バッチがある伝票は削除不可）、`reference.test.ts`、`startup.test.ts`（既定の起動で、両方の見張りが本物の口に登録される） | Node | 成功 |
| B5 | u3 のビン → u6 の明細（ビンの削除の見張り） | `tests/u6/server/guard.test.ts`（明細があるビンの削除は in_use）、`tests/u6/server/startup.test.ts`（`guard-check` の `Bin` に `u4`・`u6`） | Node | 成功 |
| B6 | u6 の動荷重 → u7 の帳票（`listBatchesOfSlips` の読み・問い合わせの回数） | `tests/u7/server/queries.test.ts`（11 回以内・7 回以内・上限の境界）、`unitWeighing.test.ts`・`api.test.ts`（u3〜u6 の本物の部品を通した帳票） | Node | 成功 |
| B7 | u2 の計算 ↔ u3 の反映・u7 の帳票（同じ計算を通る） | `tests/u2/reflect.test.ts`・`tests/u3/server/mixService.test.ts`（反映 BR13.1）、`tests/u2/forward.test.ts`・`backward.test.ts`・`judge.test.ts`・`columns.test.ts`・`deliveryNote.test.ts` と `tests/u7/server/unitWeighing.test.ts`・`api.test.ts`（u7 は u2 の本物を通し、手計算の期待を置く） | Node | 成功 |
| B8 | 起動の組み立て（u1 の `main.ts`・`app.ts` と、u3〜u7 の部品・見張りの登録の確認） | `tests/u1/server/startup.test.ts`（別プロセス）、`tests/u3/server/guard.test.ts`・`tests/u4/server/guard.test.ts`・`tests/u5/server/guard.test.ts`・`tests/u6/server/startup.test.ts`・`tests/u7/server/startup.test.ts`（既定の起動と、足りない登録で止まること） | Node | 成功 |
| B9 | u8 の取り込み → 新システムの起動 → u7 の帳票（HTTP）→ 突き合わせ | `tests/u8/import/importFlow.test.ts`（架空の旧 DB から取り込む）、`tests/u8/reconcile/reconcileFlow.test.ts`（実サーバーを一時のコピーで起動して HTTP で取る）、`reconcileCompleteness.test.ts`・`reconcileSafety.test.ts`・`pagesRoute.test.ts`（`layout.fit` の 2 方式の一致） | Node（子プロセスなし。`startServer` を同じプロセスで） | 成功 |
| B10 | 画面 ↔ API の約束（共通の型と OpenAPI） | `tests/u1/server/api.test.ts`（OpenAPI と C8 の 3 操作）、`tests/u3〜u6/server/api*.test.ts`（NFR8.20 の突き合わせ）。画面側は、`src/shared/*.ts` の型を共有し、API の呼び出し層を差し替えて動かす（`tests/u*/web/**`） | Node と jsdom | 成功（画面と実サーバーを実際に結ぶテストはない。「足りない境界」） |

## 足りない境界（報告。新しいテストは書いていない）

1. **G1: 組み立てたアプリを、HTTP で通しで動かす 1 本の流れがない。** 契約・配合の登録（u3）→ 予定（u4）→ 伝票（u5）→ バッチ（u6）→ 帳票（u7）を、1 つのアプリに対して、すべて HTTP の POST・GET で続けて行うテストは見つからなかった。u7 のテストは、u6 の `setupBatch`（サービス呼び出し）でデータを作ってから、HTTP の GET を呼ぶ。u5・u6 の `startup.test.ts` は、削除が in_use になることを HTTP で確かめる。境界ごとのテストの合計は成り立つが、1 本の流れとしては確かめていない。
2. **G2: 実ブラウザでの確認がない。** 画面から実サーバーを呼ぶ経路（`fetch` の呼び出しを含む）、画面幅、キーボード、印刷は、jsdom と手の確認の対象で、実ブラウザでは動かしていない（`build-and-test-summary.md` の Unverified）。
3. **G3: 同じ入力を、u2・u3 の反映・u7 の帳票に通して、数値が一致することを 1 つのテストで確かめていない。** それぞれが手計算の期待と合うことは確かめている（B7）が、旧アプリとの数値の一致は FR9.3（u8 の手の突き合わせ。未実施）で確かめる。
4. **G4: 会社名・工場名が帳票に印字されること（AC2.4.2・AC2.4.4）を確かめるテストがない**（`cross-unit-traceability.md` の所見 1）。u3 → u7 の境界の漏れ。

## テストのデータの管理

- 各テストが、自分のデータベースを用意し、終わりに片付ける（共有の状態・実行順への依存なし）。時間のテストは、アプリを通さず準備した文で規模のデータを入れる（架空の値）。
- u8 のテストは、一時のフォルダ（`local-data/` の下）を作り、終わりに必ず `stop()` と後始末をする。今回の実行のあと、空の `local-data/` が 1 つ残っていたので、空であることを確かめて削除した。

## Sources

- `code-generation/unit-test-instructions.md`・`code-generation-plan.md`・`code-summary.md`（u1〜u8）。
- `inception/contract-design/contract-summary.md`（境界の契約 C0〜C9）。
- テストのファイル（`tests/u1`〜`tests/u8`）の題と、`support/harness.ts` の読み込み。

## Assumptions & Open Questions

- G1（通しの 1 本の流れ）を足すかは、依頼者が決める。足すなら、HTTP の通しは Node（`inject`）で書けるが、実ブラウザでの通しには、プロジェクトに新しい道具（Playwright など）が要る。[assumption]
- B10 の「画面と実サーバーを結ぶ」確認は、手の確認（利用者が実ブラウザで画面を一通り動かす）で担う前提にした。[assumption]

## Review

- 表の境界ごとに、テストのファイル名を、実際のファイルの題と読み込みで確かめた。結果の「成功」は、R1 と RU1〜RU8 の出力による（RU2 は時間のテスト 1 件の失敗。境界のテストは成功）。
