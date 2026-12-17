# 拡張性の要件 — u1-foundation

元になった資料: `requirements.md`（NFR2・NFR7）、`nfr-requirements-questions.md`（Q2・Q3）、`functional-design/entities.md`。

| ID | 要件 | 目標 | 元 |
|---|---|---|---|
| NFR7.1 | 利用者と同時の Session の数 | 利用者は 2 人。同時の Session は、100 個までを上限とし、超えたら、最も古い無操作の Session から取り除く（メモリが増え続けない）。確かめ方: 101 個目を作ると、最も古い無操作の Session が無効になることをテストで確かめる | NFR7、Q3 |
| NFR7.11 | 期限切れの Session の片付け | 10 分ごとに、期限切れの Session を取り除く（`security-requirements.md` NFR8.5）。確かめ方: 時刻を進めて掃除を呼び、件数が減ることをテストで確かめる | NFR7、BR1.8 |
| NFR7.2 | 1 つのアプリで動かす（複数のサーバーを並べない） | Session をメモリに持つため、1 つのプロセスで動かす。複数のプロセスに分ける構成は、対象外 | NFR7、Q3 |
| NFR7.3 | データの増え方 | u1 が持つデータは、User の 2 行だけ。増えない | NFR7、BR1.1 |
| NFR2.1 | 同時の操作 | u1 は、番号の振り方（NFR2）を持たない。Session の操作（作る・更新する・無効にする）は、1 つのプロセスの中で、順番に処理するので、競合しない | NFR2 |

## 前提

- 規模の拡大（利用者の増加・複数のサーバー）は、このプロジェクトの範囲に入らない（NFR7: 自分の PC で足りる）。
- Session の保存は、小さな窓口（作る・取る・更新する・取り除く・掃除する）の後ろに置く。時刻を差し替えるテスト（期限・掃除）に、この窓口が要るため。実装は、メモリのものだけを作り、データベース版は作らない（`tech-stack-decisions.md` T8 と同じ決定）。

## Sources

- `requirements.md` の NFR2・NFR7。[Q2] SQLite。[Q3] Session はサーバーのメモリ。

## Assumptions & Open Questions

- 同時 Session 100 個は、2 利用者が、複数のブラウザで使う場合の目安。[assumption]
