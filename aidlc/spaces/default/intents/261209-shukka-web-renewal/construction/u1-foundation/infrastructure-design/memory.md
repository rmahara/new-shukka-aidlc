<!-- INVARIANT: examples are single-line HTML comments so a fresh template parses to total=0 (MEMORY_EMPTY). Do NOT un-comment or split across lines. t100 guards this. -->
> This file is kept up to date automatically while the stage runs.

## Interpretations
<!-- example: 2026-05-29T10:14:32Z — chose REST over GraphQL; the consuming team only needs CRUD, revisit if subscriptions land -->

- 2026-12-10T01:05:00Z — Infrastructure Design は、u1 では行わない。クラウドの資源・環境（ステージング・本番）・CI/CD・監視の仕組みを持たない（team.md の Deployment、NFR7）ため、設計する対象がない。自分の PC で動かすために必要な事項（起動の手順、設定の環境変数、データの置き場、.gitignore、ポート）は、NFR Design（security-design §6・reliability-design §1・logical-components §3）に書いてあり、Code Generation の計画に持ち込む。

## Deviations
<!-- example: 2026-05-29T10:14:32Z — skipped the optional caching layer the stage prose suggested; the dataset is small enough that it adds risk -->

## Tradeoffs
<!-- example: 2026-05-29T10:14:32Z — picked TDD over BDD this run; the team is unit-first and the domain is well-understood -->

## Open questions
<!-- example: 2026-05-29T10:14:32Z — confirm the retention window with compliance before the next stage hardens the schema -->
