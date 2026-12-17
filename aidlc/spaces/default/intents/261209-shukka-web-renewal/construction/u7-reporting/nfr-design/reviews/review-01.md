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
| N1 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-design/reliability-design.md > §4 10 進の部品（sumDecimals・roundFixed）と §2 段階つきの包み | u7 自身の `sumDecimals`・`roundFixed`（`decimal.ts`）は、u2 に渡す前（ビンごとの合計・m・骨材の計の丸め）に、保存された 10 進の文字を `new D(...)` に通す。§2 の包みは u2 の 6 つの呼び出し（columns・forward・judge・backward・format・deliveryNote）だけで、この 2 つの関数は段階の外にある。壊れた文字が来ると decimal.js の `DecimalError`（文に値が入る）が、そのまま投げられる。結果は、BR60.4 の invalid_input ではなく unexpected（500）になる。さらに u1 の共通のエラー処理（`src/server/http/errors.ts` の `request.log.error({ err: error })`）は pino の標準の書き出しで message・stack・cause を記録するため、値が記録に出る（`safeError` を通るのは `withReportLog` の行だけ）。security-design §4 の「例外に値を持たせない」の約束が、u7 自身の 10 進の部品では守られない。 | `sumDecimals`・`roundFixed` の例外を、段階名（例 `sum`・`round`）つきの `ReportStageError`（固定の文・cause なし）に包む。あるいは、足す前に文字の形を検査し、壊れた値は `ReportCalcProblem` にして BR60.4（invalid_input）に落とす。どちらにするかを reliability-design §2 に書き、observability-design §2 の `stage` の一覧と合わせる。テストに、壊れた 10 進の文字（例 `abc`）を保存先に直接入れた伝票で、応答に値が出ず、記録（`err` を含む全行）にも値が出ないことを足す。 |
| N2 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-design/reliability-design.md > §5 比べ方の決定・Assumptions の 1 つ目 | 「整数で比べ、ちょうど入るを入る側に倒す」の決定は、旧システムがどう比べているか（型・`<=` か `<`・許容の有無）を確かめないまま置かれている。この判断の影響は小さくない。行数 72〜89 では、旧が素朴な倍精度の浮動小数点（累計 `cum += 13.5*s` や `n*h <= 963`）なら溢れる n が多い。試算では 72〜89 の 18 通りのうち 14 通り（73〜77・80〜83・85〜89 のどれかの比べ方）で溢れる。バッチ 5 つ（n = 83・84）は現実的な伝票で、最後のブロックが次ページに移る（見える差）。設計は「割れたら u8 で依頼者に相談」としか書かず、u7 の側に、割れたときに切り替える手段も、割れる n を事前に示す手段もない。 | コード生成の前に、旧システムの該当箇所（legacy-investigation.md の `:283-320` が指す行の比べ方・数値の型）を読み、結論を reliability-design §5 に書く。旧が浮動小数点で溢れる動きなら、それを再現する比べ方（または許容つきの比べ方）を `layout` の引数で切り替えられる形にする。確かめられないなら、n = 72〜89 の各行数について「整数」「倍精度」の結果を並べた表を、`paginate.test.ts` と u8 への引き継ぎ（突き合わせの注意点）に残す。 |
| N3 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-design/performance-design.md > §6 キーボード（NFR4.7）と Assumptions、traceability.json の NFR4.7 | NFR4.7 の確定版は「最後の入力欄では「プレビュー」を押したことにする」。設計は u1 の `onEnterMoveKeyDown` の実際の動き（`src/web/frame/enterMove.ts`。`SUBMIT_MARK` のボタンへフォーカスを移すだけ）に合わせ、「ボタンへ移る」と読んで、traceability では NFR4.7 を OK にしている。実装の実態は設計のとおり（確認済み）だが、確定した要件の文面と設計の動きが食い違ったまま OK になっている。BR66.1 も同じ括弧つきの言い方で、読み方が 2 つある。 | 作者の推奨どおり NFR4.7（と BR66.1）の文面を「最後の入力欄では、フォーカスが「プレビュー」のボタンへ移る（押下はボタン上の Enter）」に直す。直すまでは traceability の target に、この読み替えを明記する。 |
| N4 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-design/reliability-design.md > §3 (9)、performance-design.md > §2 | 0 件の帳票の `companyName`（空）・`differenceDigits`（0）は、問い合わせを 1 回にするための決めで、機能設計（BR61.2・entities.md の `UnitWeighingReport`）に書かれていない。entities は `companyName` を「未設定なら空」とだけ書き、0 件のとき未設定でなくても空になることが読めない。u8 や画面の作り手が、会社名が入ると誤読しうる。なお、読み出しを 3 回（bins を除いても company・criteria の 2 回）足す費用は小さく、1 回に絞る理由は NFR9.22 に明記がない（0 件=1 回は設計のテスト項目）。 | 作者の推奨どおり、BR61.2 と entities.md に「0 件のとき companyName は空・differenceDigits は 0」を追記する。あるいは、0 件でも company・criteria を読む（問い合わせ 3 回）に改め、追記を不要にする。どちらかに決めて、問い合わせ回数の表とテストを合わせる。 |
| N5 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-design/reliability-design.md > §5 `paginateSlip` の戻り（`rowScale: number`）、logical-components.md > §1 `src/shared/report.ts` | `rowScale` を JS の number（`9630 ÷ (n × 135)` の割り算の結果）で返すが、entities.md は `type: decimal`（0.8〜1）、NFR1.13 は「帳票の数値は文字で返す」としている。number を返すことが NFR1.13 の例外であること（レイアウト値のため）が、どこにも書かれていない。ESLint の数値変換の禁止の区画（`src/server/report/**`）が、割り算そのものを禁じないことは確認した。 | `src/shared/report.ts` の `rowScale` の型・説明に、「ページ分けの比べには使わない表示用の近似値。number。NFR1.13 の対象外」と書く。entities.md の `type` の書き方との差も記す。u8 が許容つきで比べる桁（Assumptions の 2 つ目）を、u8 の設計への申し送りにする。 |
| N6 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-design/logical-components.md > §3 既存ファイルの変更の表・既存テストの更新 | 既存テストへの影響は、確かめたかぎり表のとおり。`tests/` 全体で `reports/`・`not-found-body`・`deliveryNote` を検索し、`/reports/delivery-note` を未定義経路として使うのは `tests/u5/web/slips.test.tsx` の 1 件だけだった（`authFlow.test.tsx` は `/unknown-screen`、メニューのテストはラベルの検査だけ、OpenAPI のテストは `/api/plans`・`/api/slips`・`/api/batches` の前置きで絞る、`bundleSize.test.ts` は遅延読み込みの検査）。ただし、表に載っていない 2 点がある。(1) `src/web/slip/deliveryNote.ts` の `openDeliveryNote` の説明コメント（「できるまでは、u1 の未定義経路の画面になる」）が u7 で古くなる。(2) 同じテストの題名にも「未定義の経路の画面になる」とあり、期待を直すときに題名も直す必要がある。 | 変更の表に、`deliveryNote.ts` のコメントの更新（u5 のファイルへの文言だけの変更）と、テストの題名の更新を足す。コード生成の計画で依頼者に示す u5 への変更として、この 2 点も一緒に挙げる。 |
| N7 | Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u7-reporting/nfr-design/security-design.md > §4 応答のスキーマ（`z.unknown()`）、§2 query の検査 | 応答の `value` を `z.unknown()` にすると、本番では帳票の形の崩れ（7 つの型からの外れ）を実行時に検出できない。検査は tests の `schemaShape` だけになる。500 伝票で 13 MB ほどの写し直しを避ける理由は妥当で、`ok`・`errors`・`warnings` の枠は引き続きスキーマで検査される（`resultOf` の構造を確認済み）ため、弱くなるのは `value` の中身だけ。また query は OpenAPI に出ない（C8 の契約の `contract-summary.md` には出ている）。どちらも設計は認識して Assumptions に書いている。 | 容認してよい。ただし、`schemaShape` のテストを、サンプル規模と上限規模の両方の実際の応答に当てると明記する。OpenAPI の `summary` に、条件の項目名・`printCriteria` の省略時の値・形は `src/shared/report.ts` を見ることを書く（書く予定は設計にある）。 |

### Validation notes（実装との照合の結果。指摘ではない）

- u2 の公開関数（`assignColumns`・`computeForward`・`judge`・`computeBackward`・`computeDeliveryNoteItems`・`formatDecimal`）の名前・戻り型（`CalculationOutcome<T>`）・`formatDecimal(value: string | null, digits)` は設計と一致。
- 4 つの口は同じ `Db` を使い、`src/server/{master,plan,slip,batch}` に取引を開く所がない。`db.transaction(work)()` の遅延の取引（WAL。最初の SELECT の時点の写し）は better-sqlite3 で成り立つ。`master.reference`・`plan.reference`・`slip.reference`・`batch.reference` は各モジュールに実在する。
- 問い合わせ回数: `findSlips` 1、`listBatchesOfSlips` 2、`getPlans` 2、`getMixesAndContracts` 3、`listBins` 1、`getCompanySetting` 1、`getReportCriteria` 1 で計 11。納入書は `getSlip` 1、`listSlipsOfPlan` 1、配合・契約 3、ビン 1、会社 1 で計 7。0 件が 1、(a) が 1、(b) が 3、伝票なしが 1 も、実装と合う。
- 整数のページ分け: n ≤ 71 で行の高さ 135、72〜89 で 9630/n、90 以上で 108。`C`・`Cf` の式は BR64.1（963・13.5・0.8・135・8）と矛盾しない。バッチ 3 つ（n = 53・54）で 1 ページ、4 つ（n = 69・70）で計算式が次のページになる検算も合う。
- 依存の向きに循環はない。`u2Gateway.ts`・`decimal.ts`・`readTransaction.ts` の 3 つの入口の設計は一貫している。`safeError`・`slipKeyText`・`parseSlipKey`・`digitsToInt`・`isValidShipDate` は各 index から実際に出ている。
- traceability.json: 56 行（OK 33・N/A 23）。OK の 33 は nfr-requirements の 33 個の NFR 番号（NFR1.12 から NFR9.26 まで）と過不足なく一致。N/A の 23 は、いずれも u1〜u6 の要件で、理由は一律の文だが妥当。形（stage・unit・upstream_ids・coverage の配列。id・status・target）は u6 と同じ。他ユニットの BR 番号・実データの混入は見つからなかった。

### Summary

Blocking はなし。設計は実装の実態（口の取引・問い合わせ回数・u2 の関数・既存テスト）と整合し、依存に循環もない。直すべき主な点は 2 つで、u7 自身の 10 進の部品の例外が BR60.4 の取り扱いとログの値の秘匿から漏れる点（N1）と、ページ分けの「ちょうど入る」の判断が旧システムの比べ方の確認なしに置かれ、浮動小数点の旧実装なら 72〜89 行で多く割れる点（N2）。Major は 2 件（上限の 2 件以内）なので READY とするが、N1・N2 はコード生成の前に直すのが望ましい。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
