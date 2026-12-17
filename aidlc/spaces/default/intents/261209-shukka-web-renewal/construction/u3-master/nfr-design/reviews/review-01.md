## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings

| ID | Now | Severity | Note |
| --- | --- | --- | --- |
| なし | - | - | 初回のレビューのため、前回の指摘はない |

### New findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/security-design.md > §2 入力の検査（Zod の issues を field つきの errors に直す） | 設計は「Zod の issues を u1 の共通のエラー処理で field つきの errors にする」としているが、実装の `src/server/http/errors.ts` の `validationErrors` は `instancePath` だけを使い、message を `〈field〉 の入力が正しくありません` の固定の文にしている。Zod の custom message は捨てられる。rules.md の BR10.3・BR13.2 は、旧システムの文（例:「〈材料名〉の比率は 0 より大きく 100 以下の…」）を欄ごとに返すことを求めている。配列の行の field も `lines.0.ratio` の形になり、「ビン番号つき」の field（BR13.2）にならない。このままでは、本文の形の検査で出る誤りの文が、規則と合わない。 | u3 の本文スキーマの誤りで、Zod の message と、ビン番号つきの field を保つ方法を決めて書く。例: u1 の `validationErrors` が issue の message を使うように拡張する（u1 の変更として明記）、または u3 のスキーマの検査をサービスの中に移す。どちらかを、設計に 1 つ選んで書く。 |
| Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/observability-design.md > §1 想定外の失敗（`safeError`） | NFR8.30 は、想定外の失敗のスタックにも入力の値を含めないことを求める。しかし、(1) `safeError` は `message` を外す一方で `stack` を出すが、`Error.stack` の 1 行目に message が入るので、message を外した意味がなくなる。(2) 例外は `withOperationLog` で記録されても、そのまま投げ直されて u1 の ErrorMapper（`errors.ts`）に届き、ErrorMapper は `request.log.error({ err: error })` で、message とスタックをそのまま記録する。`safeError` はこの経路を通らない。したがって「値が記録に出ない」というテスト（NFR8.33）の設計が、実装に対して成り立たない。 | `safeError` の出力から `stack` の 1 行目（message）を除く方法を決める。あわせて、u3 の書き込みの失敗が ErrorMapper に届くときも、`err` の `message` を出さないようにする（例: `withOperationLog` で、例外を message のない固定の文の Error に包んで投げ直す、または u1 の ErrorMapper の記録を `safeError` 経由に変える）。どちらかを設計に書く。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/security-design.md > §2（number に変換しない。T14。ESLint の禁止規則）、reliability-design.md > §2 | `eslint.config.js` の number 変換の禁止（`Number`・`parseFloat`・単項 `+`・`toNumber`）は `src/calc/**` にだけ掛かっており、`src/server/**` には掛かっていない。設計は T14 の規則が u3 にも効くかのように書いているが、DecimalCodec と `src/server/master/` には規則がなく、traceability.json でも NFR1.3 は N/A のまま。 | ESLint の number 変換の禁止を `src/server/master/**` と `src/server/db/decimalCodec.ts` に広げることを、設計の作業として書く。NFR1.3 の対応を N/A から、その設計に直す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/performance-design.md > §2 の最後の項目、reliability-design.md > §2、logical-components.md > §1 | 登録（BR12.4）の反映のやり直しを、performance-design は「保存の取引の前に行い、取引の中でビンを読み直す」とし、reliability-design は「取引の中で `reflectInput.ts` が読み、u2 を呼ぶ」としている。`reflectInput.ts` は logical-components の部品の一覧にもない。実装者が、どちらにするか迷う。 | 取引の中で 1 回だけ行う（reliability-design の形）に、performance-design を合わせる。`reflectInput.ts` を部品の一覧に足す（または reflectService に含めると書く）。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/security-design.md > §3 本文の大きさ | 操作ごとの `bodyLimit`（64KB）を設けるとしているが、u1 の `RouteDef`（`routeDef.ts`）と `registerRoute` に `bodyLimit` の項目がなく、操作の定義からは指定できない。u1 の `BODY_LIMIT_BYTES` は 1MB（`app.ts`）。 | `RouteDef` に任意の `bodyLimit` を足し、`registerRoute` が Fastify の route に渡すことを、u1 の拡張として設計に書く。または、64KB をやめて u1 の 1MB のままにすると決める。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/performance-design.md > §1（準備した文を起動のとき 1 回だけ作る・`db.prepare` を包んで数えるテスト） | 起動のときに文を準備すると、テストが `db.prepare` の呼び出しを包んでも、すでに準備された文の実行は数えられない。また、`IN (?, …)` の個数が可変の文は、起動のとき 1 回だけの準備にできない（個数ごとの文の使い回しの方針がない）。 | 回数の数え方を「文の `run`・`all`・`get` の実行」にそろえる（準備した文を包む）と決める。可変個数の `IN` の文は、個数ごとに準備して使い回す（500 件ずつの分割で個数の種類が限られる）と書く。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/reliability-design.md > §4 見張りの確認（`builtInUnits`） | 起動の確認は、「期待する登録者」の表と「組み込みのユニットの一覧」（コードの定数）を比べるだけで、u4・u6 が、自分をその定数に足し忘れると、何も検出されずに起動する。その間、使用中の契約・配合・ビンを削除できてしまう（C7 の起動時の確認の目的）。設計は、この足し忘れを防ぐ手立てを持たない。 | u4・u6 の作成時に、定数へ足すことを、それぞれのユニットの受け入れの条件（または契約テスト）として、`contract-summary.md` の C7 か、この設計の影響の欄に書く。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/reliability-design.md > §4 表の一覧 | 表の定義に、外部キー（`mix_bin_lines.mix_number` → `mixes`、`bin_number` → `bins`）と、配合の削除でビン別の値を一緒に消す方法（`ON DELETE CASCADE` か、明示の削除）が書かれていない。u1 は `foreign_keys = ON` で開くので、書き方によって、ビンの削除や配合の削除の動きが変わる。取り込み（C9）は、親を先に入れる順番を前提にしている。 | 外部キーの有無と、配合の削除の方法（明示の削除を 1 つの取引の中で行うなど）を、表の一覧に 1 行で書く。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/traceability.json > coverage（NFR8.8・NFR8.19・NFR7.8 ほか 17 件の N/A） | N/A の理由の文が、17 件すべて同じ定型文で、「参照を参照」と自分を指している。NFR8.19（ErrorMapper）・NFR1.3（number の禁止）・NFR7.8（想定外の失敗）は、u3 の設計が実際に頼っているため、どの設計のどの節が使っているかが追えない。 | N/A の理由を、要件ごとに、u1 または u2 のどの設計を使うか（と、u3 の設計のどの節が頼るか）に直す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/nfr-design/security-design.md > §1 の表（GET 一覧・1 件・使用状況・設定） | 契約・配合・ビンに、C8 の「1 件」を読む操作はなく、契約の使用状況の操作もない（C8 の u3 の操作は 19 で、そのうち読み出しは 7）。「1 件」の操作が要るかのように読める。 | 表の「1 件」を削るか、C8 の操作の一覧にあるものだけに合わせる。 |

### Validation tool results

| Tool | Result | Interpretation |
| --- | --- | --- |
| traceability.json の突き合わせ（要件の NFR ID と upstream_ids・coverage） | 要件の ID の抜けなし、coverage の抜けなし、要件にない ID なし。OK 29 件・N/A 17 件 | 構造は正しい。N/A の理由の文だけ、上の Minor のとおり |
| 操作の数え（C8 の u3 の操作） | 19 操作・書き込み 12 操作。設計の記録の操作名 12 個と一致 | 一致 |

### Summary

構造と対応は整っており、Critical はない。Major は 2 件（u1 のエラー処理が Zod の message を捨てる点、想定外の失敗の記録が `stack` と u1 の ErrorMapper を通して値を漏らしうる点）で、ともに設計の修正で済む。Major が 2 件以下なので、規則により READY とする。2 件の Major は、コード生成の前に設計へ反映することを勧める。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
