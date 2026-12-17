# 拡張性の設計 — u1-foundation

元になった資料: `nfr-requirements/scalability-requirements.md`（NFR7.1〜NFR7.3・NFR7.11・NFR2.1）、`tech-stack-decisions.md`（T4・T8）。

自分の PC で、利用者 2 人。拡大（複数のサーバー・数万の Session）は範囲に入らない（NFR7）。設計は、「1 つのプロセスで、確実に動き、メモリが増え続けない」ことに絞る。

## 1. 規模の前提と上限

| 項目 | 設計 | 要件 |
|---|---|---|
| 構成 | 1 つのプロセス。複数に分けない（Session がメモリのため） | NFR7.2 |
| 同時の Session | 上限 100。超えたら、最も古い無操作のものから取り除く | NFR7.1 |
| 期限切れの片付け | 10 分ごとの掃除（タイマー）と、操作のときに当たった分の取り除き | NFR7.11 |
| User のデータ | 2 行。増えない | NFR7.3 |
| 番号の振り方 | u1 は持たない（u4〜u6）。共通の決定は、`BEGIN IMMEDIATE` と UNIQUE（`tech-stack-decisions.md` T4） | NFR2.1 |

## 2. SessionStore の設計

- 窓口（作る・取る・更新する・取り除く・掃除する）の後ろに、`Map<sessionId, Session>` を置く。Map は、挿入の順（古い順）を保つので、上限を超えたとき、先頭から取り除ける。操作のたびに lastActivityAt を更新する際は、いったん取り除いて入れ直し、順を「最後に使った順」にする。
- 時計（`now()`）は、窓口の構成で差し替えられる。テストは、時刻を進めて、期限・掃除・上限を確かめる。
- Session の操作（作る・更新する・取り除く）は、1 つのプロセスの中で同期的に行うため、競合しない（NFR2.1 の理由）。
- 掃除のタイマーは、`unref()` して、プロセスの終了を妨げない。停止のとき、タイマーを止める。

## 3. 将来の拡大への備え（今は作らない）

- データベース版の SessionStore・複数プロセスは作らない。窓口があるので、必要になったとき、実装を差し替えられる。

## Sources

- `scalability-requirements.md` の NFR7.1〜NFR7.3・NFR7.11・NFR2.1。`tech-stack-decisions.md` の T4・T8。

## Assumptions & Open Questions

- 上限 100 は、2 利用者が複数のブラウザで使う場合の十分な余裕として置いた目安。[assumption]
