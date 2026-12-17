## Review

**Verdict:** NOT-READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings

| ID | Now | Severity | Note |
| --- | --- | --- | --- |
| なし | - | - | 初回のレビュー |

### New findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Blocking | construction/u3-master/nfr-requirements/security-requirements.md > NFR8.24（と src/server/http/routeDef.ts） | NFR8.24 は「管理者の確認を、入力の検査より先に行う」と定めている。しかし u1 の実装では、管理者の確認（`required-admin`）は `routeDef.ts` の `preHandler` にあり、Fastify の Zod による本文の検査（validation）より後に走る。このため、一般の利用者が誤った本文を送ると 403 ではなく 400（invalid_input、欄ごとの誤り）が返る。確かめ方の「一般の利用者で、すべての書き込みを呼び 403」は、正しい本文でしか通らず、要件の「検査より先」を確かめていない。 | 次のどちらかを決めて書く。(a) u1 の `routeDef.ts` を直して、`required-admin` の確認を検査より前（`onRequest` か `preValidation`）に移す。これは u1 の変更なので、その旨と u1 のテストへの影響を NFR に書く。(b) 要件を「検査のあとに確認」に改める（誤った本文では 400 になることを認める）。確かめ方に、誤った本文を一般の利用者が送ったときの応答（403 を期待するか 400 を期待するか）を入れる。 |
| Blocking | construction/u3-master/nfr-requirements/security-requirements.md > NFR8.28 | 「JSON 以外の本文は 415 で返す」と書いているが、u1 の `src/server/http/errors.ts` のエラー処理は、4xx のクライアントの失敗（413・415・壊れた本文を含む）を、C8 に対応がないため、すべて invalid_input（400）に揃えている。NFR8.26 の「大きすぎる本文は 400」はこの動きと合うが、NFR8.28 の 415 は合わず、u1 のままでは実装できない。C8（contract-summary）に 415 の応答もない。また、本文のない DELETE が「JSON 以外」として拒否されるのかも書かれていない。 | 415 をやめて、u1 と同じ 400（invalid_input）にそろえる。または 415 を C8 と u1 のエラー処理に足す。どちらにするか決めて NFR8.28 と NFR8.26 を同じ書き方にする。DELETE（本文なし）は対象外と明記する。確かめ方の「415 になる」も合わせて直す。 |
| Non-blocking | construction/u3-master/nfr-requirements/scalability-requirements.md > NFR7.2 | NFR7.2 は u1 の `scalability-requirements.md` にすでにある ID。u3 でも同じ ID の行を置いているため、ID が 2 つのユニットで重複し、`traceability.json` の NFR7 の対応先（NFR7.2）も、どちらを指すか曖昧になる（u2 の NFR2.1 も u1 と重複しており、前例はあるが、ここで増やす必要はない）。 | u3 では新しい ID（NFR7.19 など）にするか、行をなくして「u1 NFR7.2 と同じ」とだけ書く。`traceability.json` の対応先も合わせて直す。 |
| Non-blocking | construction/u3-master/nfr-requirements/observability-requirements.md > NFR8.32 と security-requirements.md > NFR8.30・NFR8.33 | NFR8.32 は、想定外の失敗を error で、スタックを含めて記録すると定めている。NFR8.30・NFR8.33 は、入力の値を記録に出さないと定めている。保存先やスキーマの例外のメッセージに入力の値が入りうる場合の扱いが書かれておらず、NFR8.30 の確かめ方も、成功の呼び出しの記録だけを見ている。また、u1 の redaction（`src/server/logger.ts` の `REDACT_PATHS`）は、パスの完全一致だけで効くため、「u3 の項目の名前を足す」だけでは、エラーの中の値や、入れ子の位置の違う項目は伏せられない。 | 想定外の失敗を起こしたときの記録にも、入力した名前・電話・備考の値が含まれないことを、確かめ方に足す。値を出さない根拠は、redaction の追加ではなく「記録するものを、操作名・キー・結果・時間に限る」ことだと書き、redaction の追加は補助だと位置づける。 |
| Non-blocking | construction/u3-master/nfr-requirements/security-requirements.md > NFR8.27 | 「コードの種類の値（契約コード・配合番号・ビン記号）は、半角英数字とハイフンを検査する」と書いているが、`entities.md` では、ビン記号は「半角英数字」（ハイフンなし、最大 5 文字）。要件の文字の種類が、設計とずれている。 | ビン記号は半角英数字だけ、と分けて書く（entities.md に合わせる）。 |
| Non-blocking | construction/u3-master/nfr-requirements/reliability-requirements.md > NFR7.14 | 確かめ方「見張りの確認を呼んだあとに、使用状況を変える操作を差し込めないこと」は、better-sqlite3 の同期の単一接続では、テストの中で割り込みを作る方法がなく、どう確かめるのかが曖昧（見張りが取引の中で呼ばれることだけを見るのか）。 | 確かめ方を、「見張りの呼び出しが `runWriteTransaction` の中で行われること（テスト用の見張りの中で、取引が開いていることを確かめる）」に具体化する。 |
| Non-blocking | construction/u3-master/nfr-requirements/scalability-requirements.md > NFR2.2 | 要件は「2 つのタブから同時に」と書くが、確かめ方は直列の 2 回の呼び出しと、制約への直接の挿入だけ。これで足りる理由（同期の単一プロセス）は NFR7.2 にあるが、NFR2.2 の中には書かれていない。また `COLLATE NOCASE` の制約が、前後の空白を除く前の値を拒否しない点（入力を除いてから保存する前提）も書かれていない。 | NFR2.2 に、「同期の単一接続なので、直列の確認で足りる」と「保存する前に空白を除く（BR10.3）ので、制約は除いたあとの値に掛かる」ことを 1 行ずつ足す。 |

### 確認した点（問題なし）

- NFR ID: u3 の NFR8.24〜8.34、NFR9.2〜9.5、NFR1.7・1.8、NFR2.2・2.3、NFR3.6、NFR4.3、NFR5.3、NFR6.4、NFR7.12〜7.18 は、u1・u2 の使用済みの ID（NFR8.1〜8.23、NFR9.1、NFR1.1〜1.6、NFR7.1〜7.11 など）と重ならない。重複は NFR7.2 のみ（上の表）。T21〜T26 は T1〜T20 と続いていて重複がない。
- `traceability.json` は NFR1〜NFR9 をすべて覆い、各 ID が本文に存在する。
- 取引（`runWriteTransaction` の `BEGIN IMMEDIATE`）、`ensureSchema`、`REDACT_PATHS` は u1 の実装に存在し、NFR7.13・NFR7.14・NFR7.15 と T21・T23 の前提と合う。
- 実在の取引先名・単価は、レビューした文書に見当たらない。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
