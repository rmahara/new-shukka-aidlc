## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-09
**Iteration:** 1
**Verdict Dictated:** no

**Prior findings**

| ID | Severity | Where | Status |
|---|---|---|---|

**New findings**

| Severity | Location | Finding | Required action |
|---|---|---|---|
| Minor (non-blocking) | contract-summary.md > C7 update_checks (AC2.3.5) と C8 `PUT /api/bins/{binNumber}` | 小数桁を減らす警告の出し方が 2 通りに読める。C7 は「保存して成功にし、warnings に警告を入れる」と書く。しかし AC2.3.5 の警告は確認ダイアログの頭に出るもので、ダイアログは保存の前に出る。C8 の PUT は「警告は画面で確認」と書き、usage の GET を使う流れを示す。保存後に返る warnings では、ダイアログに間に合わない。Open questions にも「warnings をどう出すか」が残っている。 | 保存の前に usage の GET で警告を出す流れに一本化するか、warnings を保存後の通知に限ると明記する。Functional Design で決めるなら、Open questions に「どちらの流れか」を明記する。 |
| Minor (non-blocking) | contract-summary.md > C7 update_checks (AC2.2.6 後半) / priority_order | AC2.2.6 後半は「出荷実績で使われている配合」だけを対象にする。契約の文は「使用中の配合」と広く、出荷予定だけで使われている配合や配合表での使用も含む。Bin も同様で、AC2.3.4 と AC2.3.5 は「配合表単位量・動荷重」で使われているビンを言う。契約は u4 に「出荷予定」（指示値）の件数も数えさせるので、予定でしか使われていないビンも削除できなくなる。また、予定 → 伝票の件数を「出荷実績」として足すと、ビンの伝票件数が誤解を招く。 | 使用中として数える種類を、対象ごと（Contract・Mix・Bin）に表で示す。ストーリーより広い扱いにするなら、その理由と承認を残し、ストーリーの文を直す。 |
| Minor (non-blocking) | contract-summary.md > C8 OpenAPI paths | `{contractCode}`・`{mixNumber}`・`{binNumber}` などのパスの変数に `parameters`（`in: path`, `required: true`）がない。OAS 3.0 では宣言が必須で、検証ツールが失敗する。`$ref` で使われているのは 1 か所（unit-weighing の 400）だけ。ほかの 409 などは、各操作に文だけを書いている。`shipNoFrom`・`shipNoTo` には形（`001`、`001-01`、`001-01-02`）と範囲の意味の説明がない。`shipDateFrom` が `shipDateTo` より後のときの扱いも書かれていない。ただし、C5 findSlips と名前・意味は一致している。 | パスの変数を宣言する。可能な範囲で、共通の失敗は `$ref` にする。範囲指定の形と、日付の逆転は `invalid_input` になることを 1 行足す。 |
| Minor (non-blocking) | contract-summary.md > 取り決めの持ち主の決まり（時間切れ・やり直し） | 時間切れとやり直しを設けない理由に「Q7 の決定」とある。`requirements.md` の Q7 は別の件（正解データ）で、この段階の質問の Q1〜Q4 にも該当がない。FR8.2 は「同じ登録を二度送っても重複して作らない」を求める。契約はボタンを処理中だけ押せなくするだけで、サーバー側で重複した登録を防ぐ取り決めはない（一意の制約は採番のため）。 | 根拠の参照を正しい出典に直す。FR8.2 をサーバー側でどう満たすか（重複の判定）を、契約か Open questions に 1 行足す。 |
| Minor (non-blocking) | contract-summary.md > C8（読み出し操作） | C3・C4・C5 の `getContract`・`getMix` に当たる単票の取得（`GET /api/contracts/{code}`、`GET /api/mixes/{mixNumber}`）が C8 にない。一覧に含まれるので、修正の画面は作れる。ただし、`PUT` で使う対象を取るための前提が書かれていない。 | 一覧で足りるなら、その旨を注記する。単票が要るなら足す。 |

**確認した結果（前回の指摘の解消）**

1. C2 と u1・他ユニットの依存: C2 は `CalculationOutcome` を自分で持ち、C0 の `Result` に依存しない。入出力はすべて契約内の形で、u1〜u8 のどれかの型を使う箇所はない。C0 の表も u2 を「使わない」と明記している。u2 の `depends_on: []` と矛盾しない。解消。
2. C7 の登録の向き: u4→u3、u6→u3、u5→u4、u6→u5 は、yaml の依存の矢印にすべて存在する。u5→u3 の登録は作っていない。u4 の見張りは、予定を使う契約・配合・ビンを数え、自分の ShippingPlanEntry の口（u5 が登録済み）を呼んで伝票の件数を足す。呼び出しは u4 の中だけで、u4→u5 の矢印は要らない。起動時の登録の確認も書かれている。循環はない。AC2.1.4・AC2.2.6（後半を含む）・AC2.3.4・AC2.3.5・AC3.2.3・AC4.2.3 は、すべて表せる。解消。ただし、上の Minor 2 つ（警告の流れ、使用中の対象の範囲）が残る。
3. 出荷No の範囲: C5 `findSlips` の `shipNoFrom?`・`shipNoTo?`（両端を含む）と C8 のクエリは同名・同じ意味で、AC6.1.1 の「出荷No の範囲、空欄可」・S-5 の「～」と整合する。解消。

**確認した結果（そのほか）**

- 結びつきの点は、すべて契約になっている（C1〜C7、C10）。C10 は u1→u3〜u7 の画面に当たる。持ち主は提供するユニットで、C8 は共通を u1 が持つ。
- C9 は ADR-006（u8 は外の道具）と整合する。表の持ち主が形を持ち、取り込みはアプリを止めて行う。
- 技術の指定の漏れはない（言語・DB の製品名なし）。誤りは Open questions に残してある。取り決めの版（Q3: A）、エラー（Q4: A）、時間切れ・やり直しは明記されている。
- Open questions は、実際に決まっていないことを書いており、誠実。assumption の印も付いている。

### Summary

前回の 3 つのブロッキング（C2 の独立、C7 の登録の向きと AC の表現、出荷No の範囲の一貫性）は、言い換えではなく実際に解消している。残る 5 点は、後続の段階で誤解を生みにくい Minor で、承認を妨げない。ただし、AC2.3.5 の警告の流れと、使用中として数える範囲は、Functional Design の開始前に決めておくとよい。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
