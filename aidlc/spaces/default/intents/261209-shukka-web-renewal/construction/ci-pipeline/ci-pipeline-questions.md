# CI Pipeline の質問と回答 — 出荷処理の Web システム

この段階では、チームの決まり（`team.md`）が「テストは手元で実行する。自動の実行（CI）は使わない」なので、自動実行の設定ファイルは作らない。質問は、段階の手順（Step 2）の 4 項目に答える形で記録する。回答は、依頼者の決定（メッセージ 91dc01c5）に沿って書いた。

## Q1. 使う CI の道具は何か（CodePipeline・CodeBuild・GitHub Actions・Jenkins など）

[Answer]: 使わない。自動実行の道具はなく、手元（自分の PC）で `npm run check` を実行する。

- 由来: [Q1]。`team.md` の `## Testing Posture`（「テストは手元で実行する。自動の実行（CI）は使わない」）と、依頼者の決定 91dc01c5。
- 結果: GitHub Actions・buildspec などの設定ファイルは作らない（`ci-config.md`）。

## Q2. ブランチ戦略は何か

[Answer]: `develop` を標準の作業ブランチとする。`main` は使わず、そのままにしておく。

- 由来: [Q2]。`team.md` の `## Way of Working`（Integration branch: develop）。
- 現在のリポジトリには `develop` があり、作業は `develop` 上で行っている（`main` は初回のセットアップのコミットのまま）。

## Q3. マージ前に必要な品質の関門は何か

[Answer]: 次の 2 つを手元で通す。時間のテストは別に実行する。

1. `npm run check`: 型（`tsc` 2 本）・ESLint・Prettier・`vite build`・Vitest とカバレッジ（行 80% 以上）。
2. `npm audit`（指摘 0 件）。
3. 時間のテスト: `npx vitest run --project timing`（`npm run check` のカバレッジ中は飛ばされるため、別に実行する。パソコンが静かなときに行う）。

- 由来: [Q3]。`build-and-test/build-instructions.md`、`team.md` の `## Testing Posture`（行カバレッジ 80%）、依頼者の決定 91dc01c5。
- 一覧と基準は `quality-gates.md`。

## Q4. 成果物の置き場（ECR・CodeArtifact・S3 など）は何か

[Answer]: なし。配布をしない。「動かす（デプロイする）」は、自分の PC で起動できることを指す。

- 由来: [Q4]。`team.md` の `## Deployment`（「動かすとは、自分の PC で起動できることを指す。ステージングと本番の区別はなく、承認の手順もない」）と、依頼者の決定 91dc01c5。
- 起動の確認は、`build-instructions.md` の「起動の確認」（`npm run build` と `npm start`）。

## Sources

- [Q1] [Q2] [Q3] [Q4]: 上の各質問の回答。依頼者の決定（メッセージ 91dc01c5）。
- [memory:M1] `team.md`（`## Way of Working`・`## Testing Posture`・`## Deployment`・`## Code Style`）。
- [desc] 段階の手順 `construction/ci-pipeline.md`（Step 2 の 4 つの質問）。
- `construction/build-and-test/build-instructions.md`、`construction/build-and-test/build-and-test-summary.md`（コマンドと結果の元）。

## Assumptions & Open Questions

- 将来、自動実行（CI）を使うことにした場合は、この段階をやり直し、設定ファイルを作る。そのときのコマンドの一覧は `ci-config.md` に置いた。[assumption]
- `npm audit` を `npm run check` に含めるかは決めていない。ネットワークが要るため、別に 1 回実行する扱いにした（`build-instructions.md` と同じ）。[assumption]
