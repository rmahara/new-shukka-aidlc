<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
- 2026-12-09T05:00:00Z — Q1 の自由記述を「統合ブランチ = develop」と解釈した。`main` は使わない。
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
- 2026-12-09T05:00:00Z — CI を使わない（Q4）代わりに、80% 下限・テスト・ESLint の実行を本人の手元運用に任せる。一人検証のため許容。
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->

## Open questions
- 2026-12-09T05:00:00Z — `develop` ブランチが未作成。作業開始前に作る必要がある（evidence.md に未了として記録）。
- 2026-12-09T05:00:00Z — Walking Skeleton「しない」は mvp の `skeleton: on` 既定と食い違う。practices を優先する扱いで記録した。
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
