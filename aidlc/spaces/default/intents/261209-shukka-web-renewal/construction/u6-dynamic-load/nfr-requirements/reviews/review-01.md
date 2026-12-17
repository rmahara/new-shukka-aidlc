## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings
なし

### New findings

| ID | Severity | Location | Finding | Required action |
| --- | --- | --- | --- | --- |
| N1 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-requirements/observability-requirements.md > NFR8.57 と security-requirements.md > NFR8.55・observability-requirements.md > NFR5.6 | NFR8.57 は、書き込みの記録に「対象のキー（出荷日・出荷No・枝番・伝票No・バッチ数）」を出すとしている。一方 NFR8.55 と NFR5.6 は、重複・検査の誤りの記録には「入力した番号の値は出さず、結果の種類だけにする」としている。登録ではバッチ数が利用者の入力なので、重複・検査の誤りの記録でキーにバッチ数を入れるかどうかが 2 つの要件で食い違う。実装者はどちらかを推測するしかなく、確かめ方の「登録の記録のキーが、保存されたバッチのキーと一致する」も失敗時の扱いが決まらない。 | 失敗（invalid_input・duplicate・conflict）の記録でキーを出すかどうかを 1 つに決めて書く。例: 成功時だけバッチ数まで含めたキーを出し、失敗時は結果の種類と、利用者が入力していない宛先（出荷日・出荷No・枝番・伝票No）だけを出す、またはキーを出さない。NFR8.55・NFR5.6・NFR8.57 の 3 箇所の文を同じにし、失敗時の記録に番号の値が出ないテストを足す。 |
| N2 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-requirements/scalability-requirements.md > NFR2.12 (a) | 取引の外（または取引の中の割り込み）で一意・主キーの制約に当たったときの duplicate は field なしとしている。機能設計の BR51.4 は取引の外の duplicate に field を求めておらず矛盾はしないが、functional-spec.md の「重複は duplicate（field つき）で返す。画面が欄に誤りを出せるため」の一般論とは例外の関係になる。画面側が field なしの duplicate をどう出すか（欄ではなく画面全体のメッセージか）はどこにも書かれていない。通常の経路は取引内の検査が先に働き field つきで返るので、影響は小さい。 | NFR2.12 に「field なしの duplicate は画面で全体のエラーとして出す」ことを 1 行足し、画面の部品のテストで確かめる項目に入れる。 |
| N3 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-requirements/reliability-requirements.md > NFR1.11 | ビンの小数桁を超える保存済みの値を修正で送り直す場合の、保存される文字が曖昧。「保存した文字のまま返す」「`273.10` を送っても同じ値として成功」とあるが、`273.10` を送ったとき、保存される文字は `273.10` か既存の `273.1` かが決まっていない。BR52.3 は「同じ値は、その値の実際の小数桁まで許す」としか書かない。また、数値の欄の 32 文字の上限と、整数部「1〜5 桁」が先頭の 0 を数えるか（`0000007`）も書かれていない。 | 「同じ値と判断した場合は既存の文字を保持する」または「送った文字を正規化して保存する」のどちらかを決めて書き、テストに加える。整数部の桁数の数え方（先頭の 0 を含むか）も 1 行で決める。 |
| N4 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-requirements/observability-requirements.md > NFR8.57 | 結果の種類を「成功・invalid_input・…」としているが、u5 の実装（`src/server/slip/operationLog.ts`）の記録の `result` は成功のとき `ok`。u6 が同じ作りの部品を置く前提なので、語が食い違う。 | 「成功（`ok`）」と値を明記し、u5 と同じ値を使う。 |

### 確認できた点（指摘なし）

- 機能設計との整合: duplicate の field（`batchNo`・`dailyBatchCount`）は取引内で付き、取引の外だけ field なしとする NFR2.12 は BR51.4・BR50.3 と矛盾しない（N2 は文面の補足のみ）。
- 索引: 追加の索引が `idx_batch_lines_bin_number` だけで足りる。バッチの日の絞り込みと伝票ごとの引き当ては主キーの先頭列、明細は先頭 5 列、当日累計バッチ数は UNIQUE の索引、ビンの見張りとビン削除時の子の確認は追加の索引で引ける（`mix_bin_lines`・`instruction_values` の前例と同じ）。実行計画のテストの条件も妥当。
- 取引: `BEGIN IMMEDIATE`（`runWriteTransaction`）と、`:memory:` を使わず待ち時間 0 の第 2 の接続で `SQLITE_BUSY` を確かめる方法は、u5 の `tests/u5/server/concurrency.test.ts` の作りと一致し、better-sqlite3 が同期で単一の接続という実態に合う。修正を `UPDATE`＋明細の入れ替えにする判断は、CASCADE が親の削除でだけ働くことと整合し、`INSERT OR REPLACE` の禁止も妥当。
- 組み立て: `BUILT_IN_UNITS` は空のまま、`main.ts` の一覧に `DYNAMIC_LOAD_UNIT` を足す形は u4・u5 の前例どおり（`main.ts` の `[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT]`）。`EXPECTED_REGISTRANTS.Bin` に `u6` があり、`SLIP_PORT_EXPECTED` が `['u6']`、event は `guard-check`・`slip-port-check` で、実装と一致。`reasonOf` に新しい例外を足さない点も実態に合う。
- セキュリティ: プレースホルダーのみ・`Number` 禁止・`lines` ごとの伏せ・入力の上限（13 行・32 文字・64KB）は機能設計の検査（BR52.1〜52.5）と矛盾しない。`REDACT_PATHS` は直下と `*.` つきの形で、`lines` は配列ごと伏せられる。
- traceability.json: `NFR1`〜`NFR9` の 9 件が、u5 と同じ「NFR 番号の列挙」の形で、全 ID が本文に存在する。他ユニットの BR 番号を target に入れておらず、実データの混入も見当たらない。
- ID: NFR1.11・NFR2.11〜2.14・NFR3.9・NFR4.6・NFR5.6・NFR6.7・NFR7.34〜7.41・NFR8.51〜8.58・NFR9.14〜9.19 は、u5 の末尾（NFR1.10・NFR2.10・NFR3.8・NFR4.5・NFR5.5・NFR6.6・NFR7.33・NFR8.50・NFR9.13）から欠番・重複なく続く。T41〜T46 も u5 の T40 に続く。
- 測定可能性: 時間・問い合わせ回数（C6 は 0・2・2・4・2・0 回の境界）・件数（伝票 5 万・バッチ 20 万・明細 200 万）が数値で書かれ、確かめ方も対応している。

### Summary

機能設計・実装との整合は取れており、索引・取引・組み立ての判断は妥当。Blocking はなく、Major は 1 件（記録に出すキーの扱いの要件間の食い違い、N1）で、READY とする。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
