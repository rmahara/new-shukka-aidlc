## Review

**Verdict:** NOT-READY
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
| Blocking | inception/contract-design/contract-summary.md > C0 と C2（Result の持ち主と使う側） | C2（u2 の計算）はすべて `Result<...>` を返すが、`Result` の持ち主は u1（C0）で、C0 の使う側は「u3〜u7」とあり u2 も u8 も入っていない。unit-of-work-dependency.md の yaml では u2 は `depends_on: []`、u1 と u2 だけが並行して作れるとされている。このままだと u2 → u1 の依存が隠れて生まれ、「並行して作れる」という前提も崩れる。u8 も C2・C3 の結果を読むのに u1 を必要としない書き方になっている。 | `Result` を u1 ではなく、どのユニットにも依存しない場所（共通の型）に置くか、u2 に純粋な計算用の失敗の形を持たせて u1 の `Result` へ写す。どちらにしても、C0 の持ち主・使う側（u2・u8 を含む）と依存の yaml を一致させる。 |
| Blocking | inception/contract-design/contract-summary.md > C7 ports_and_registrations | (a) u5 が u3 の口（Contract・Mix）に見張りを登録する形だが、u5 の `depends_on` は u1 と u4 だけで、u5 → u3 の矢印が無い。登録する側が口の持ち主の型を知る必要があるため、宣言されていない依存が増える。u4 が u3 に登録しているので、u5 の分は u4 経由で数えられるかもしれない。しかし AC2.1.4・2.2.6 は「実績を先に判定する」「件数付き」と書いており、複数の見張りの合算と順序の規則が C7 に無い（`check` の `details` は 1 つの `{count, usedBy}` だけ）。(b) AC2.2.6 の後半（使用中の配合の配合表単位量を空欄で登録するとエラー）と AC2.3.5（使用中のビンの小数桁を減らすときの警告）は、削除ではなく「変更の前に使用中かを知る」問い合わせが要る。C7 は削除の確認だけを扱い、`countUsages` を変更時に使う旨も、C3 にそのための操作も無い。 | (a) u5 の登録を u4 の口経由にするか、u5 → u3 の矢印を依存の資料に足すかを決める。複数の見張りの合算（件数の足し方、`usedBy` の並び、実績を先に出す順序）を `check` の規則に書く。(b) 変更時の使用中の問い合わせ（読み取りの `countUsages` を呼ぶ口）を C7 か C3 に足し、AC2.2.6 後半・AC2.3.5 の担当ユニットを書く。 |
| Blocking | inception/contract-design/contract-summary.md > C8 `/api/reports/unit-weighing` と C5 `findSlips` | C8 は出荷No を `shipNoFrom` と `shipNoTo` の範囲で受け取るが、C5 の `findSlips` は `shipNoFilter?` の単一の入力で、AC6.1.1 は「出荷No（001・001-01・001-01-02 の形、空欄可）」と単一の指定に読める（US6.1 の説明文だけが「範囲」）。どれが正しいか分からず、u7 の Functional Design とテストの入力が食い違う。 | AC6.1.1 と調査メモに照らして、出荷No の条件が単一の前方一致か範囲かを決め、C8 と C5 の入力をそろえる。 |
| Minor (non-blocking) | inception/contract-design/contract-summary.md > 取り決めの一覧（u1 の共通の枠） | `unit-of-work-dependency.md` の u4・u5・u6・u7 → u1 の矢印（理由は「共通の枠」）と、u3 → u1 の「共通の枠・画面の部品」には、契約が無い。C0 は結果の形だけで、C1 は u3 の権限判定だけ。共通の枠（Enter の動き、メッセージ欄、確認、3 つの状態、二重押しの防止、入口のログイン確認）は、画面の部品の取り決めとして、持ち主・使う側・使い方が書かれていない。 | 「共通の枠（u1 → u3〜u7）」を C10 などとして足すか、画面の部品は Functional Design で定めるものとして、取り決めの一覧に明記する。 |
| Minor (non-blocking) | inception/contract-design/contract-summary.md > C8 OpenAPI | 多くの操作が、200 と一部の 409 だけを書いている。400（入力の誤り）・401・403・404 が各パスに無く、`Result` を使う本文の参照（`$ref`）もほとんど無いため、本文の説明は散文。PUT の `not_found`（ほかで削除された）、`GET /api/batches/...` の 404、`reflect` の `conflict` なども無い。突き合わせのテストと画面の両方から呼ぶという目的に対して、そのまま機械が読める取り決めにはなっていない。 | 共通の応答（400・401・403・404・500）を `components.responses` にまとめて各パスから参照し、200 の本文は `Result` への `$ref` にする。項目の型は Functional Design で確定する旨は残す。 |
| Minor (non-blocking) | inception/contract-design/contract-summary.md > C9 | 一覧の key に、当日伝票累計台数・当日累計バッチ数・累計台数など、採番で振られる値（ADR-004）が入っていないが、取り込みでは元の値をそのまま保つ必要がある。User（初期の利用者）も表に無い（環境変数で決める前提なら、その旨が要る）。 | 採番される項目も、取り込みで元の値を保つ対象として書く。利用者の初期データの扱いを書く。 |
| Minor (non-blocking) | inception/contract-design/contract-summary.md > C2 | `computeDeliveryNoteItems` の出力 `mixTable: [...]` が空。AC3.1.6 の指示値の取り決め（出荷指示配合値の行があればそれ、なければ配合計画値）を、どのユニットが `computeForward` に渡す形に直すかが書かれていない（u7 と思われる）。`computeForward` などに `failures` が無い。 | `mixTable` の形を書き、指示値の決定の担当を書く。失敗の種類を各操作に足す。 |
| Minor (non-blocking) | inception/contract-design/contract-summary.md > C7 の rules、取り決めの持ち主の決まり、C8 ログイン | 技術の選択に近い言い方がある。「同じ取引（トランザクション）」「データベースの一意の制約」「セッションを開始する」「起動のときに登録」など。Open questions にも「認証の仕方（セッションか、ほかか）」があるので、言語は固定されていないが、ログインの 200 の説明の「セッション」は、仕組みを決めたように読める。 | 「セッション」は「ログイン状態を始める」のように言い換える。取引・一意の制約は、「同時に登録しても番号が重ならないこと」という要求として書く。 |
| Minor (non-blocking) | inception/contract-design/contract-summary.md > C8 `/api/reports/unit-weighing` の 200 | 0 件のとき「ok、件数 0」と書くが、AC6.1.1 は「条件に合う出荷実績がありません。」と知らせて開かないと言う。誰が（API か画面か）その知らせを作るかが決まっていない。同じ画面で、計算が 1 伝票でも失敗したときの返し方（requirements R-08）も未定。 | 0 件の扱い（空の一覧を返し、画面が文を作る、など）と、1 伝票の計算失敗時の Result の形を書く。 |
| Minor (non-blocking) | inception/contract-design/contract-summary.md > Open questions | 上の 2 つ目の問題（変更時の使用中の問い合わせ、見張りの合算）、C0 の使う側、共通の枠の契約が、Open questions に載っていない。「起動時の確認の方法」だけが C7 に載っている。 | 上の指摘を解決するか、Open questions に載せて、阻む対象のユニットを書く。 |

### Summary

1 つのアプリ・版を付けない・共通の Result という方針（Q1〜Q4）は、各表と整合しており、一覧にあるユニット間の矢印（u1→u3、u2→u3/u7、u3→u4/u6/u7、u4→u5/u7、u5→u6/u7、u6→u7、u8→各ユニット）には契約がある。ただし、Result の持ち主が u2 の独立性を壊すこと、C7 に隠れた依存（u5→u3）と変更時の使用中の問い合わせの欠落があること、出荷No の条件が C5 と C8 で食い違うことは、Functional Design を誤らせるため、直してから進める必要がある。残りは、OpenAPI の応答の整理や共通の枠の契約など、非ブロックの改善。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
