## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings
なし

### New findings

確かめたこと（問題なし）: NFR ID は u1・u3 の既存 ID（NFR1.1〜1.2・1.7〜1.8、NFR2.1〜2.3、NFR3.1〜3.6、NFR4.1〜4.3、NFR5.1・5.3、NFR6.2・6.4、NFR7.1〜7.19、NFR8.1〜8.34、NFR9.2〜9.5）と重ならず、u3 の続き番号になっている（u2 の欠番は兄弟ユニットの内容なので読んでいない）。traceability.json の target（NFR1.9、NFR2.4〜2.6、NFR3.7、NFR4.4、NFR5.4、NFR6.5、NFR7.20〜7.26、NFR8.35〜8.42、NFR9.6〜9.9）は、すべて各 requirements.md に実在する。`auth: 'required'` は routeDef.ts に実在し、`foreign_keys = ON` は database.ts・schema.ts にある。`BEGIN IMMEDIATE` は `runWriteTransaction` に実在する。`BUILT_IN_UNITS`（現在は空）・`EXPECTED_REGISTRANTS`（Contract/Mix は u4、Bin は u4 と u6）は guardCheck.ts と記述が合っている。u3 の `getMixesAndContracts` の 3 回は NFR9.3 と一致する。実データ・legacy-shukka/new-shukka への参照は見つからなかった。Blocking はない。

| ID | 重大度 | 場所 | 内容 | 直し方 |
|---|---|---|---|---|
| N-1 | Major | scalability-requirements.md NFR7.20、performance-requirements.md NFR9.8、tech-stack-decisions.md T27 | NFR7.20 は「主キー・一意の索引で引ける」「実行計画に全件の走査がない」を求めている。しかし削除の見張り（BR34.2）は、予定を契約コード単独・配合番号単独で数え、指示値の表をビン番号単独で数える。予定の主キー（出荷日, 出荷No, 枝番）と一意（出荷日, 契約, 配合）では、契約だけ・配合だけの検索を索引で引けない。指示値の主キーでも、ビン番号だけの検索は引けない。外部キーの RESTRICT も、子の表に索引がないと、親の削除のたびに全件を走査する。この確かめ（索引の確認のテスト）は、そのままでは通らない。u3 は `mix_bin_lines` に `bin_number` の索引を足しており、同じ扱いが必要になる。 | T27 または NFR7.20 に、予定の表の契約コード・配合番号と、指示値の表のビン番号の索引を、それぞれ足すと明記する。索引の確認のテストに、見張りの 3 つの数え方（契約・配合・ビン）を対象として含める。 |
| N-2 | Major | performance-requirements.md NFR9.8、NFR9.7 | NFR9.8 は「予定の数によらず問い合わせは一定の回数」と書く。一方で `countMany` は 500 件ずつに分ける仕様（BR34.3）なので、1 つの契約に 501 件以上の予定があると回数が増える。NFR9.7 はこの繰り返しを書いているが、NFR9.8 は書いていない。確かめ方は 50 件だけで、分割の境界（500・501 件）を試さない。10 年で 10 万件の想定なので、1 つの契約が 500 件を超える状況は起こりうる。 | NFR9.8 を「500 件ごとに 1 回追加」と書き直して NFR9.7 とそろえる。確かめ方に、分割の境界（500 件・501 件）で、回数が期待どおり（1 回追加）で、件数の合計が正しいことを足す。ビンの見張り（指示値の件数を 1 回で数える）も、対象に書く。 |
| N-3 | Minor | security-requirements.md NFR8.37・NFR8.38、eslint.config.js（u3 の `src/server/master/**`・`src/web/master/**` の区画） | ESLint の禁止規則は、フォルダごとの区画で掛けている。区画ごとに `no-restricted-syntax` を丸ごと書き直す作りで、後の区画が前の区画の規則を置き換える。u4 の要件は「u3 と同じ」とだけ書いており、`src/server/plan/**` と `src/web/plan/**` の区画を足すことと、SQL のテンプレート禁止・数値変換の禁止・`dangerouslySetInnerHTML` の禁止を、新しい区画にもすべて書くことを述べていない。書き漏らすと、規則が黙って外れる。 | NFR8.37・NFR8.38 に、「u4 のフォルダの区画を足し、既存の禁止規則を全部含める」と書く。確かめ方の「禁止の規則のテスト」に、u4 のフォルダ内で違反を書くと ESLint が落ちること（サーバー側 3 種・画面側 1 種）を含める。 |
| N-4 | Minor | security-requirements.md NFR8.36 | 本文 64KB の上限は、u3 では `MASTER_BODY_LIMIT_BYTES`（master/routeSupport.ts）として、マスタのフォルダ内に置かれている。u4 が同じ値を使うなら、u3 の内部の定数を読むことになり、u4 から u3 の内部への依存ができる。また、上限を超えたときの応答（400 invalid_input。errors.ts の 413 の読み替えと u3 NFR8.26）を、u4 の要件が書いていない。 | u4 専用の定数（64KB）を u4 に持つか、共通の置き場所に出すと決めて書く。上限を超える本文は 400 invalid_input になることを、確かめ方に明記する。 |
| N-5 | Minor | security-requirements.md NFR8.39、observability-requirements.md NFR5.4 | 記録の伏せる設定（`REDACT_PATHS`）に「u4 の項目の名前を足す」とあるが、足す名前が列挙されていない（`remarks` は u3 で登録済み。`plannedQuantity`・`startTime`・`contractCode`・`mixNumber`・`instructionValue` などは未登録）。また、確かめ方は備考の値だけを調べ、予定数量・契約コード・配合番号・指示値が漏れないことは試さない。 | 足す名前を、データの形（entities.md）の項目名で列挙する。確かめ方に、備考以外の値（数量・契約コード・配合番号）が、記録に出ないことを足す。 |
| N-6 | Minor | tech-stack-decisions.md T27、reliability-requirements.md NFR7.23 | 契約コード・配合番号は、u3 の表では大文字小文字を同一視（`COLLATE NOCASE`）の主キー。予定の表の (出荷日, 契約コード, 配合番号) の一意の制約が、同じ照合になるかを書いていない。照合を指定しないと、取引の外（u8 の取り込みなど）から `abc` と `ABC` の 2 件が入りうる。BR30.3 は「保存済みの綴りにそろえる」ことで、アプリ経由の場合を守るが、保存先の裏付け（NFR7.23 の制約の確かめ）は弱い。 | 予定の表の契約コード・配合番号の列に `COLLATE NOCASE` を付けると書く。確かめ方に、大文字小文字だけが違う重複を直接書いて、拒否されることを足す。 |
| N-7 | Minor | scalability-requirements.md NFR2.4 | 同時の登録の確かめ方は、Fastify の `inject` を並列に呼ぶ形。better-sqlite3 は同期で、1 プロセスなので、実際には 1 件ずつ処理される。このテストは、取引（`BEGIN IMMEDIATE`）がなくても通るため、BR31.3 の確認になりにくい。 | 取引の中の確認が効いているかを確かめるテストを足す。例: 重複の確認と保存の間に別の接続から同じ予定を挿入させる（差し替えた保存先で）、または、取引なしの実装を使うと失敗する形にする。 |
| N-8 | Minor | reliability-requirements.md NFR6.5、tech-stack-decisions.md T33 | `vitest.config.ts` の `server`・`web`・`timing` の各 project の `include` は、ユニットごとのフォルダ（`tests/u3/**` など）を列挙している。要件は「u4 の下限を足す」とだけ書き、`tests/u4/**` を include と `TIMING_SENSITIVE` に足すことを述べていない。足さないと、u4 のテストは実行されず、`npx vitest run --project timing tests/u4/timing` も何も走らせない。 | 要件に、`tests/u4/**` を 3 つの project に加え、時間のテストを `TIMING_SENSITIVE` に入れることを書く。u4 の下限は `src/server/plan/**` と `src/web/plan/**` の 2 つで足す。 |

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
