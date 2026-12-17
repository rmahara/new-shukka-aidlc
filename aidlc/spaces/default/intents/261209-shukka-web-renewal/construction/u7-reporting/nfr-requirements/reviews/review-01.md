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
| N1 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-requirements/scalability-requirements.md > NFR7.42、performance-requirements.md > NFR9.21・NFR9.24 | 作る量の上限が「伝票 500 件」だけで、バッチ数・明細行数・応答の大きさに上限がない。時間（8 秒）と大きさ（16 MB）の目標は「1 伝票 4 バッチ・1 バッチ 10 行」の形だけを前提にしている。ところが NFR7.42 自身が、1 伝票は最大 99 バッチ・1 バッチ最大 13 行まであり得ると書いている。500 伝票がその上限に近いと、バッチは 5 万件ほど、帳票の行は 100 万行規模になる。作成は同期処理でほかの要求を止め（NFR7.43）、応答は圧縮なしの JSON を一度に作る。この場合の時間・メモリ・応答の大きさに歯止めがない。500 件という上限が「作る量の上限」として働くのは、バッチ数が平均 2〜4 のときだけ。 | 次のどちらかを決めて書く。(a) 条件に合うバッチの総数（`listBatchesOfSlips` の結果の件数）に上限を置き、超えたら invalid_input にする（機能設計 BR61.1 にも同じ上限と文を足す）。(b) 上限を置かず、最悪の場合の時間・大きさを見込んで、依頼者が許すことを assumption に記録する。確かめ方には、バッチ・行が多い伝票の組み合わせを 1 つ足す。 |
| N2 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-requirements/performance-requirements.md > NFR9.20 と NFR9.21 の内訳 | 目標の数字どうしが合わない。NFR9.20 は 36 伝票の組み立てに 900 ミリ秒（1 伝票あたり 25 ミリ秒）を許すが、NFR9.21 は 1 伝票 15 ミリ秒・500 伝票 8 秒としている。15 ミリ秒 × 500 ＝ 7.5 秒で、読み出し・ページ分け・JSON の作成を足すと 8 秒の余裕がほとんどない。25 ミリ秒のままなら 500 伝票は 12.5 秒になり、8 秒を超える。u2 は 1 伝票（ビン 13・バッチ 50）の目標を、実測のあとに 5 ミリ秒から 20 ミリ秒へ緩めており（`tests/u2/timing/performance.test.ts`）、u7 は 1 伝票で u2 を 4 回呼ぶ（`assignColumns`・`computeForward`・`judge`・`computeBackward`）。u2 の実測の根拠がなく、15 ミリ秒は仮の値にとどまる。 | 組み立ての時間の内訳を 1 つの値にそろえる（36 伝票で 15 ミリ秒 × 36 ＝ 約 0.55 秒に直すか、1 伝票の目標を 25 ミリ秒にして 500 伝票の目標を 13 秒ほどに直す）。500 伝票の 8 秒には、読み出し・JSON の作成の分の余裕を見込む。u2 の timing テストの実測値を引いて、15 ミリ秒の根拠にする。 |
| N3 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-requirements/performance-requirements.md > NFR9.25（印刷の準備）、NFR9.24 | 500 伝票は 16 MB の応答になり、全ページの描画（1 ページ最大 3000 要素）をすると数百ページ・数十万以上の要素になる。「500 伝票の印刷は固まらずに開く」だけで、目標も上限もなく、手の確認に任せている。ブラウザ側の受信・解析・描画の時間は、NFR9.21 の「サーバーの中の時間」に含まれない。 | 印刷の対象のページ数に上限（または警告）を置くか、「500 伝票の印刷は、ブラウザが重くなりうる。許す」と assumption に明記する。手の確認では、実際に固まる件数を記録する。 |
| N4 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-requirements/tech-stack-decisions.md > T49 | u7 が `decimal.js` を直接使うときの設定を、「u2 と同じ精度・0 から遠ざかる向きの丸め」とだけ書いている。u2 の実装は `Decimal.clone({ precision: 28, rounding: ROUND_HALF_UP })` の複製で、`toFixed(places, ROUND_HALF_UP)` を使い（`src/calc/decimalContext.ts`・`formatDecimal.ts`）、全体の設定は読み書きしない。u7 の複製が全体の設定に触れたり、丸めの種類を取り違えたりすると、NFR1.12 の「桁 0〜4 では `formatDecimal` と同じ結果」が崩れる。ESLint の禁止（`Number`・`parseFloat`・単項 `+`・`toNumber`）は `src/server/report/**` に掛かるので、`decimal.js` の直接の読み込みとは矛盾しない。 | T49 に「`Decimal.clone`（精度 28・ROUND_HALF_UP。全体の `Decimal.set` は使わない）」と書き、NFR1.12 の確かめ方に、u7 の丸めと `formatDecimal` が桁 0〜4 で一致することのテストを残す（すでに書いてある）。 |
| N5 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-requirements/reliability-requirements.md > NFR7.48 と performance-requirements.md > NFR3.11 | 紙面の寸法（827 × 1169 ＝ 8.27 × 11.69 インチ）は、A4 の 210 × 297 mm とほぼ同じだが、幅は 0.06 mm 超える（8.27 インチ ＝ 210.06 mm）。ブラウザによっては、高さがちょうど用紙になる紙面で、最後に空白のページができることがある。要件は、`pageCount` と印刷のページ数が一致することを手の確認で見る形になっていて、これで拾える。 | 手の確認で、Chrome と Edge の両方で空白のページが出ないことを確かめる（すでに書いてある）。出た場合は、紙面の高さを 1〜2 ポイント下げる、または改ページの付け方を直す、と決めておく。 |

### 確認できた点（指摘ではない）

- 問い合わせの回数は、実装と合う。単位量計量印字記録は、伝票 1（`findSlips`）、バッチ・明細 2（`listBatchesOfSlips`）、予定・指示値 2（`getPlans`）、配合 2 ＋ 契約 1（`getMixesAndContracts`）、ビン 1、会社名 1、基準 1 で 11 回。納入書は、伝票 1、同じ予定の伝票 1、配合・契約 3、ビン 1、会社名 1 で 7 回。500 件ずつの区切り（`IN_CHUNK_SIZE = 500`）は、500 伝票以下では 1 つのまとまりで読むので、回数は増えない。
- 500 件の判定を「全部読んでから」にする点は、`SlipReference.findSlips` が範囲の伝票をすべて返す実装なので成り立つ。
- 読み取りの取引は成り立つ。各口の保存先は、`main.ts` の同じ接続（`db`）を共有する。u7 が `Db` を受け取り、`db.transaction(work)()`（BEGIN のまま）で包めば、各口を取引の外から使う必要はない。ファイルのデータベースは WAL（`database.ts`）で、読む取引は書き込みを妨げない。T48 の assumption の「口が取引の中で動かない場合」は起きない。
- `REDACT_PATHS` の足し方は、`logger.ts` の既存の形（名前を並べて `flatMap` で直下と `*.` つきにする）と合う。足す 13 個（7 ＋ 6）は、既存の名前と重ならず、他ユニットの記録に同名の項目（`rows`・`header` など）はない。u5・u6 のテストと同じ形の確認（`toContain`）で足りる。
- 組み立ての方針は実態と合う。`BUILT_IN_UNITS` は空（`guardCheck.ts`）で、u7 は見張りも自分の口も持たない。`schema.ts` を変えず、既存テストの期待値は書き換えない。`/api/slips/dates` と `/api/settings/report-criteria` は実在し、`DELIVERY_NOTE_PATH` は `src/web/slip/deliveryNote.ts` にあり、メニューの項目 `/reports/unit-weighing` も `menuItems.ts` にすでにある。`createReportModule` などの仮名は、仮と明記されている。
- `traceability.json` は u6 と同じ形（stage・unit・upstream_ids・coverage）で、NFR1〜NFR9 を覆う。番号は u6 の続きで、重複・欠番はない（NFR1.12〜13・2.15〜16・3.10〜12・4.7・5.7・6.8・7.42〜49・8.59〜66・9.20〜26・T47〜T54）。他ユニットの BR 番号の混入はなく、BR60〜BR66 だけを使い、実データも見つからない。

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| 目視の突き合わせ（`src/server/slip/reference.ts`・`batch/reference.ts`・`master/reference.ts`・`plan/reference.ts`・`src/server/main.ts`・`logger.ts`・`eslint.config.js`・`src/calc/*`） | 問い合わせ 11 / 7 回、取引、REDACT の形、ESLint との整合は成り立つ | 重大な食い違いなし |
| 実測（時間・カバレッジ） | 未実施 | NFR のレビューで、実装がまだない。時間の目標は assumption のままで、N2 のとおり内訳の整合を取る必要がある |

### Summary

機能設計・実装の読み出し口・ログ・組み立てとの整合は取れており、Blocking はない。直すべきは、500 伝票の上限が「バッチ数・行数・応答の大きさ」を縛っていないこと（N1）と、時間の内訳の数字の不整合（N2）。Major は 1 件（READY の条件の 2 件以内）。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
