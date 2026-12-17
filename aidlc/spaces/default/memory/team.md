# Team-Level Rules

> This team's affirmed practices and corrections. Loaded after `org.md` as
> strict-additive guidance.
> Populated by the practices-discovery affirmation gate. Edit at the gate,
> not directly.

## Way of Working

- **Integration branch**: develop
- 作業は `develop` ブランチを標準の作業ブランチとして進める。`main` は使わず、そのままにしておく。
- `develop` ブランチはまだリポジトリにない（現在は `main` のみ）。作業を始める前に作成する。

## Walking Skeleton

- 薄い一続き（端から端まで通して動く最小の版）を先に作ることはしない。機能ごとに作り込んでいく。
- スコープの既定（`mvp` は `skeleton: on`）とは異なるが、このプロジェクトでは本人の進め方を優先する。

## Testing Posture

- **Methodology**: test-after
- **Ordering**: 各テスト対象の層を先に実装し、そのあとで、その層のテストを書いて実行する。
- **Methodology evidence**: 本人がインタビューで「先に実装し、あとからテストを書く」を選んだ（Q3）。
- 旧アプリのサンプルとの突き合わせ（同じ入力から同じ数値が出ること）が最も重要な確認である。これは方法論を変えるものではなく、test-after のままとする。
- 行カバレッジの下限は 80% を守る。
- テストは手元で実行する。自動の実行（CI）は使わない。

## Guard Policy

<!-- Affirmed by the team. Mode: strict, relaxed, or off. Strict here holds for every intent, whatever one person asks in chat; relaxed or off here applies to every intent whose policy came from its scope, unless project.md or the person sets another; changing this line changes it. A section under the retired Change Control heading, written by an earlier release, is still read. -->

## Deployment

- 動かす（デプロイする）とは、自分の PC で起動できることを指す。
- ステージングと本番の区別はなく、承認の手順もない。

## Code Style

- TypeScript / JavaScript を使う場合、書式は Prettier、書き方のチェックは ESLint を使う。使う言語は次の段階で決める。
- ESLint の失敗は、マージの前に直す。
## Forbidden

<!-- Team-specific forbidden patterns -->

## Mandated

<!-- Team-specific mandates -->

## Corrections

<!-- Self-learning loop appends here. -->
