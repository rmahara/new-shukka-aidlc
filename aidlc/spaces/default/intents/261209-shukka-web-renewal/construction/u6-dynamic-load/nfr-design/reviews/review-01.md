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
| N1 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-design/logical-components.md > §3 組み立ての変更（既存のファイルへの変更点）、および reliability-design.md > §4 起動のテスト（最後の項目「u3・u4・u5 の既存のテストが通ること」） | 既存のファイルへの変更点の表に、既存テストの書き換えが入っていない。u6 を組み込むと、次の 3 つの既存テストが落ちる。(a) `tests/u1/server/database.test.ts` は `sqlite_master` の表の一覧を 10 表の完全一致で見ている（`batches`・`batch_lines` が増えると不一致）。(b) `tests/u4/server/guard.test.ts` の既定の起動のテストは `guard-check` の `kinds` を `{ Contract: ['u4'], Mix: ['u4'], Bin: ['u4'] }` と配列の完全一致で見ている（u6 が `Bin` に登録すると `['u4','u6']` になる）。(c) `tests/u5/server/guard.test.ts` の既定の起動のテストは `slip-port-check` の `registrants: []` を見ている（u6 が登録すると `['u6']`）。設計は「u3・u4・u5 は変えない」「既存のテストが通ること」と書いており、実態と食い違う。u5 のとき `slips` を足して u1 のテストのコメントを更新した前例があるのに、同じ手当てが書かれていない。 | §3 の表に、これら 3 テストの更新（10 表→12 表、`Bin` の登録者に `u6` を足す、`registrants` に `u6` を足す）を行として足す。「既存のテストが通ること」の項は、「更新した 3 つのテストを含めて通ること」に直す。u3 の `guard.test.ts`（`builtInUnits` を明示する形）は影響しないことも 1 行で確かめて書く。 |
| N2 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-design/performance-design.md > §3 C6 の読み方 手順 1、および logical-components.md > §2 主な関数 `listBatchesOfSlips(slipKeys: readonly SlipKey[])` | 手順 1 は、入力のキーを「`parseSlipKey` が返す形に読み替える。読めないキーは捨てる」と書くが、実装の `parseSlipKey(text: string)`（`src/server/slip/slipKey.ts`）は文字列（`2026-12-01/1/1/2`）を受けて `SlipKey \| null` を返す関数である。一方、同じ文書の関数の形は入力を `SlipKey[]`（数値の入った型）としている。入力が `SlipKey` の型のままなら `parseSlipKey` は使えず、入力が文字列なら関数の形が違う。どちらでも実装者が推測することになり、境界のテスト（「形が正しくないキーだけ → 問い合わせ 0 回」）の入力の作り方も決まらない。C6 の契約（`contract-summary.md`）は `slipKeys[]` としか書いていない。 | 入力の型を 1 つに決める。`SlipKey[]` なら、検査は `formatSlipKey` で文字にして `parseSlipKey` に通し直す（往復で一致しなければ捨てる）か、`isValidShipDate`・`digitsToInt` の範囲の検査を直接書く、と手順を書く。文字列なら、関数の形・u7 から渡す形を直す。どちらの形でも、重複の除き方と並べ替えに使うキーの形を同じ文書で示す。 |
| N3 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-design/scalability-design.md > §2 同時の登録（テストの 3 段の①）、および reliability-design.md > §1 | scalability §2 は、同じバッチ数・同じ当日累計バッチ数を 2 回登録したとき「field つきの duplicate（`batchNo`・`dailyBatchCount`）で止まる」と、2 つの field が同時に返るように読める文を書く。reliability §1 は「先に当たった 1 つだけ（バッチ数が先）」と決めている。2 つのタブで同じ初期値から登録する典型の衝突では両方が重なるため、利用者はバッチ数を直した次の送信で、さらに当日累計バッチ数の誤りを受ける（往復が 2 回になる）。機能設計（functional-spec の手順）は「field つきの duplicate で終わる」とだけあり矛盾はないが、文書内の書き方が揃っていない。 | scalability §2 の文を「バッチ数が先に当たり、`batchNo` の duplicate だけを返す」に揃える。2 回の往復を避けたいなら、両方を `errors` に集めて 1 回で返す形を、コード生成の前に依頼者へ確認する（検査は 2 回の索引の引き当てで、費用は小さい）。 |
| N4 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-design/performance-design.md > §6 キーボード（NFR4.6） | Enter の移動は u1 の `onEnterMoveKeyDown` に任せる設計で、実装は `disabled` か `readOnly` の欄だけを飛ばす（`isMovable`）。修正で読み取り専用にする「伝票」の欄が `<select>` の場合、`readOnly` は `<select>` に効かないため、フォーカスが止まる。設計は「読み取り専用（または `readOnly` の欄）」とだけ書いており、select の場合の指定がない。表面水率の欄を「文字だけの表示」にする案は、`FIELD_SELECTOR` に当たらないので飛ばされ、問題ない。 | 修正中の伝票・バッチ数の欄は、`<select>` なら `disabled`、`<input>` なら `readOnly` にする、と 1 行足す。部品のテストに、修正中の欄を Enter が飛ばすことを 1 件足す。 |
| N5 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u6-dynamic-load/nfr-design/performance-design.md > §5 重複で失敗するときの「次の番号」 | 重複の文の「次の番号」を「最大 + 1」で作ると、最大が 99（バッチ数）や 999（当日累計バッチ数）のとき 100・1000 になり、範囲外の番号を案内してしまう。初期値は 99・999 を超えれば空にする規則（BR51.1・BR51.2）なのに、文の側にはその扱いが書かれていない。 | 最大 + 1 が上限を超えるときは、「次の番号」の部分を出さない（または文を変える）と書く。境界のテスト（バッチ数 99 の伝票での重複）を 1 件足す。 |

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| 手作業の突き合わせ: `src/server/main.ts` の組み立て・一覧・確認の順 | 一致 | `registerBatchGuards` を `options.builtInUnits === undefined` のときだけ、u5 の登録のあと・確認の前に置く設計は、実装の u4・u5 と同じ形。`reasonOf` を変えない点も正しい（新しい例外クラスがない）。 |
| 手作業の突き合わせ: u3・u4・u5 の入口の名前 | 一致 | 設計が使う名前（`writeTransaction`・`mapStoreError`・`StoreError`・`IN_CHUNK_SIZE`・`checkDecimal` 等・`digitsToInt`・`isValidShipDate`・`formatNumbers`・`localToday`・`mergeCounts`・`SlipModule`・`SlipUsagePort`・`SlipUsageGuard`・`parseSlipKey`・`formatSlipKey`・`decimalEquals`・`toFixedDecimalText`・`isPositiveDecimal`）はすべて存在。`slip.port`・`createSlipUsagePort` の形も合う。u5 の `KeyTupleQuery` と `slipKeyText` が入口にないという記述も実装どおり。 |
| 手作業の突き合わせ: 起動のテスト（u6 未登録でも u5 の確認に届く手順） | 成立 | `builtInUnits: ['u6']` のとき、u3 の確認が先に `u6:Bin` で止まる。`registerGuards` で `u6` の `Bin` を先に登録すれば u3 を通り、u4 の確認は一覧に `u4` がないので通り、u5 の確認が `u6` 不足で止まる。u5 の既存テストと同じ手順で、実装と矛盾しない。 |
| 手作業の突き合わせ: REDACT_PATHS・eslint・vitest・tsconfig | 一致 | `flatMap((name) => [name, '*.' + name])` の形に 6 名を足す設計は実装と合う。eslint の 4 区画・vitest の下限と `TIMING_SENSITIVE`・tsconfig の include の足し方も u5 の形と同じ。`menuItems.ts` はすでに `/batches` を指している。 |
| 読む回数・C6 の回数 | 妥当 | 一覧 7 回（`listSlipDates` 1 + バッチ 1 + `listSlipsByDate` 1 + `getMixesAndContracts` 3 + `listBins(true)` 1）は、実装の `SlipReference`・`MasterReference` の実際の回数と一致する。C6 は 0・2・2・4・2・0 回の境界が 500 件ずつの設計と合う。 |
| traceability.json（58 行・OK 31・N/A 27） | 妥当 | 58 行は `upstream_ids` と同じ順で一致。OK 31 は u6 の新しい NFR（1.11・2.11〜2.14・3.9・4.6・5.6・6.7・7.34〜7.41・8.51〜8.58・9.14〜9.19）と過不足なく対応し、target の節（§1〜§6）は実在。N/A 27 は u1〜u5 の要件だけで、書式も u5 と同じ。他ユニットの BR 番号の混入はなく、BR は BR50〜BR55 だけ。実在の取引先名・単価の混入も見当たらない。 |
| 検査の順序・取引・制約 | 矛盾なし | 検査の誤りが先、重複はバッチ数が先（T42 と一致。機能設計の「field つきの duplicate で終わる」とも矛盾しない）。修正は `UPDATE` で行を置き換えないので `CASCADE` が働かず、途中失敗は取引ごと取り消される。外部キーは `foreign_keys = ON`（`openDatabase`・`ensureSchema`）で有効。 |
| 論理部品の依存・ファイル分割 | 問題なし | 循環なし。u3・u4・u5 から u6 への依存はなく、u6 は上流の入口だけを使う。ファイルの分け方は 800 行・50 行の方針に沿い、行数の調整はコード生成に残してある。 |

### Summary

実装との突き合わせはほぼ一致しており、取引・制約・読む回数・起動の確認の設計は成り立つ。直すべきは Major の 2 点で、(1) 既存の u1・u4・u5 のテスト 3 件が u6 の組み込みで落ちるのに変更点の表に入っていないこと、(2) C6 の入力キーを `parseSlipKey`（文字列を受ける関数）で読み替えると書いてあるが、入力の型が `SlipKey[]` で、どちらかが食い違うこと。Major は 2 件で、Blocking はないため READY とする。


### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
