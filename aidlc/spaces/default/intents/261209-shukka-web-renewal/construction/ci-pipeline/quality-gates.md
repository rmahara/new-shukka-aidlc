# 品質の関門 — 出荷処理の Web システム

マージ前に、手元で通す関門。自動実行の仕組みはない（`ci-config.md`）。コマンドは、Build and Test の `build-instructions.md` と一致させた。

## 関門の表

| 関門 | コマンド | 合格の基準 | 根拠ドキュメント |
|---|---|---|---|
| G1 型の検査 | `npm run typecheck`（`tsc -p tsconfig.server.json && tsc -p tsconfig.web.json`。`npm run check` の 1 番目） | 2 本とも誤りなし | `build-instructions.md` |
| G2 書き方の検査 | `npm run lint`（`eslint .`。`npm run check` の 2 番目） | 失敗 0。禁止の規則（10 進を `Number` に変える・動的な実行・`src/**` から `tools/**` の読み込み など）に当たらない | `build-instructions.md`、`team.md`（ESLint の失敗はマージの前に直す） |
| G3 書式の検査 | `npm run format:check`（`prettier --check .`。3 番目） | 差分 0 | `build-instructions.md`、`team.md` |
| G4 ビルド | `npm run build`（`vite build`。4 番目） | `✓ built in …` で終わり、`dist/web/index.html` ができる。最初に読む塊が 500KB 以内（NFR3.5） | `build-instructions.md` |
| G5 テストとカバレッジ | `npm run test:coverage`（`vitest run --coverage`。5 番目） | 失敗 0。行カバレッジ全体 80% 以上と、区画ごとの下限（`vitest.config.ts`）。下限は下げない | `build-instructions.md`、`team.md`（行 80%） |
| G6 依存の安全 | `npm audit` | 指摘 0 件 | `build-instructions.md`、`security-test-instructions.md` |
| G7 時間のテスト | `npx vitest run --project timing` | 失敗 0（目標: 例えば u2 の 1 伝票 20 ミリ秒）。パソコンが静かなときに実行する | `performance-test-instructions.md` |

- G1〜G5 は、まとめて `npm run check` で実行する（終了コード 0 が合格）。最後の実測: 1888 件成功・行カバレッジ 97.53%（`build-and-test-summary.md`）。
- G6 と G7 は `npm run check` に含まれないため、別に実行する。

## この関門が保証しないこと（正直な記録）

| 項目 | 内容 | 扱い |
|---|---|---|
| 実ブラウザでの確認 | 未確認 19 件。Node と jsdom では通るが、実ブラウザの表示・印刷（画面幅・キーボード操作・印刷の用紙とページ数・ブラウザでの時間など）は一度も確かめていない。実ブラウザの道具がプロジェクトにない | Unverified のまま。依頼者が Build and Test で受け入れた（Accept failure。メッセージ fe2c3fb2・96859987） |
| 人の作業 4 件 | 旧アプリとの全件の突き合わせ（FR9.3）、実データが混ざっていないことの目視（NFR8.75(b)）、NFR6.10(b)、NFR7.57。旧アプリを動かして数値を写す利用者の作業が要る | Unverified のまま。同上 |
| 時間のテストの不安定さ | u2 の 1 伝票（20 ミリ秒）は余裕が小さく、パソコンが忙しいと割れる（今回、別プロジェクトのテストで CPU が埋まっていたときに実際に割れた）。静かなときは通る | 目標は下げない。割れたら、静かなときにやり直す |
| 手順の強制 | この関門は人が守る約束で、マージを機械的に止めない | 依頼者の決定（自動実行を使わない） |

## Sources

- `construction/build-and-test/build-instructions.md`（コマンドの元）、`construction/build-and-test/build-and-test-summary.md`（結果・未確認 23 件・既知の限界）、`construction/build-and-test/performance-test-instructions.md`、`construction/build-and-test/security-test-instructions.md`。
- [memory:M1] `team.md`（`## Testing Posture`: 行カバレッジ 80%・手元で実行。`## Code Style`: ESLint の失敗はマージの前に直す）。
- [Q3]: `ci-pipeline-questions.md`。依頼者の決定（メッセージ 91dc01c5）。Accept failure は、メッセージ fe2c3fb2・96859987（Build and Test での依頼者の選択）。
- `code-summary`（u1〜u8 の `code-generation/code-summary.md`。作ったものとテストの数の元）。
- `vitest.config.ts`（カバレッジの下限）、`package.json`（scripts）。

## Assumptions & Open Questions

- G1〜G5 を 1 つずつ列にしたのは、失敗したときの見分けのため。実行は `npm run check` 1 回でよい。[assumption]
- Unverified 23 件を、将来の実ブラウザの確認と旧アプリとの突き合わせで、どう解消するかは、まだ決まっていない（Operation 以降、または依頼者の手の作業）。
