## Review

**Verdict:** READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-10
**Iteration:** 2
**Verdict Dictated:** no

**Prior findings**

| ID | Severity | Where | Status |
|---|---|---|---|
| 1回目 Blocking-1: ログインの空・不明な入力の矛盾 | Blocking | security-design.md §1（login の入力）・§2（照合） | 解消。login は形の検査で「文字列であること」だけを見て、空・空白・存在しない利用者・誤パスワードを AuthService の 1 つの関数でダミーの scrypt 1 回と同じ 400（invalid_input、同じ文）にまとめる、と書かれた。NFR8.3 の「空は検査の段階で同じ応答」とも整合する。残り（本文が壊れている場合）は下の Minor |
| 1回目 Blocking-2: auth 宣言の対応表 | Blocking | security-design.md §1 | 解消。none / peek / required / required-admin の 4 値と、login・me・logout・u3 以降の対応、更新の有無、未ログイン時の応答が表になった。me は peek で更新しない（NFR8.5・BR1.8 と整合）。role は Session が持ち、me と requireAdmin はデータベースを引かない、と決まった。ただし traceability.json の NFR8.6 が古い（下の Minor） |
| 1回目 Blocking-3: 画面の深いアドレスの配信 | Blocking | security-design.md §1（画面の直接のアドレス）、performance-design.md §2 | 解消。/api/ 以外の GET で見つからない場所は index.html を 200 で返し、/api/ 以下は JSON の 404、index.html は no-cache、ハッシュ付きの資産は長い期限、index.html にも §3 の見出しを付ける、と決まった。C8 の経路が /api/ で始まることも contract-summary.md で確認した。BR1.10 の戻り先と再読み込みが成り立つ。§5 の文言が §1 と食い違う点は下の Minor |
| 1回目 Blocking-4: NFR3.5 の大きさのテストとビルド | Blocking | performance-design.md §2・§4、tech-stack-decisions.md T12 | 解消。npm run check にビルドの段が入り、T12 も同じ内容になった。大きさのテストは、マニフェストの入口から静的 import の先を数え、React.lazy の先は含めない、と取り出し方が書かれた。ビルド時間が check に足されることの記録は無いが、止まる理由にはならない |
| 1回目 Minor: NFR7.8 と未処理の例外 | Minor | reliability-design.md §3 | 一部解消。「要求の単位で止める、操作の外に漏れた例外だけがプロセスを止める」という読み方は書かれた。止める前にログを書き終える手順は、まだ足されていない（Minor のまま） |
| 1回目 Minor: DecimalCodec の持ち主と ESLint の範囲 | Minor | reliability-design.md §4、logical-components.md | 解消。u3 が作り、u1 は決まりの置き場だけを持つ、ESLint は u2・u3 以降のディレクトリの Number・parseFloat・単項 + に限る、と決まった。traceability.json の NFR1.1 の target は、u1 内で確かめる範囲に直っていない（Minor のまま） |
| 1回目 Minor: CSP の style-src と Vite の前提 | Minor | security-design.md §3・Assumptions | 解消。style-src 'self' 'unsafe-inline' を許す形に変わり、開発時は Vite が画面を配るので Fastify の見出しは効かない、という前提に書き直された |
| 1回目 Minor: 413 の対応 | Minor | security-design.md §4 | 解消。invalid_input（400）に揃える、と書かれた |
| 1回目 Minor: role の出どころ | Minor | security-design.md §1、scalability-design.md | 解消。Session が role を持ち、ログイン時に写す。ただし entities.md の Session に role の属性が無い（下の Minor） |
| 1回目 Minor: 乱数パスワードの表示の時点 | Minor | reliability-design.md §1 手順 3・5 | 解消。待ち受けの成功のあとに stderr へ出す、と決まった。security-design.md §2 の「起動時に」は曖昧なままだが、reliability-design.md が正 |
| 1回目 Minor: 既定の Origin | Minor | security-design.md Assumptions | 解消。localhost と 127.0.0.1 の両方と Vite のアドレスを許す、と書かれた |
| 1回目 Minor: ダミーのハッシュのパラメータ | Minor | security-design.md §2 | 解消。本物と同じパラメータで起動時に 1 回作って使い回す、と書かれた |

**New findings**

| Severity | Location | Finding | Required action |
|---|---|---|---|
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-design/traceability.json > NFR8.6・NFR6.2・NFR1.1 の target | 編集のあとで、対応表が古いまま残っている。NFR8.6 は「none / optional / required」と書くが、設計は none / peek / required / required-admin に変わった。NFR6.2 は「型・ESLint・Prettier・Vitest 80%」と書き、ビルドの段が抜けている。NFR1.1 は「OK」だが、u1 は 10 進数を持たず、u3 以降のテストで確かめる | NFR8.6 の target を 4 つの値に直し、NFR6.2 にビルドの段を足し、NFR1.1 は「u3 が DecimalCodec を作り、そこで往復を確かめる」と書き直す |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-design/security-design.md > §5 の 1 つ目の項目 | 「setNotFoundHandler で、存在しない場所をすべて Result の 404 に揃える」と書くが、§1 では /api/ 以外の GET は index.html を返す。§5 だけを読んだ実装者は、画面の深いアドレスを JSON の 404 にしてしまう | §5 を「/api/ 以下の存在しない場所と、/api/ 以外の GET 以外のメソッド（POST など）の存在しない場所だけを Result の 404 にする。/api/ 以外の GET は §1 の index.html の扱い」と直す。/assets/ の古いハッシュのファイルが見つからないときに index.html（200）を返すかどうかも、1 行で決める |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-design/security-design.md > §1（login の入力）と functional-design/entities.md > Session | Session に role を持たせる設計だが、entities.md の Session は role を持たない。コード生成が、どちらに合わせるか迷う | NFR 設計の決定として「Session は userName に加えて role を持つ（User からの写し）」と明記し、functional-design の entities.md への反映は、コード生成の入力として扱う、と書く |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-design/security-design.md > §1（login の入力）、reliability-design.md §3 | 1 回目に求めた 2 点が残る。①ログインの本文が壊れている（JSON でない・欄がない）ときの応答を、同じ 400・同じ文にするか決まっていない。②プロセスを止める前にログを書き終える手順が無い | ①を「欄がない・形が違うときも同じ 400・同じ文」と決める。②に、ログの書き出しを待ってから終了する、と 1 行足す |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| 検証ツール | 指示されていないため実行していない | traceability.json の 43 件すべてに target があること、参照先の節が存在すること、C8 の経路が /api/ で始まること、NFR8.3・NFR8.5・NFR8.6 の本文と設計が整合することを、手で突き合わせた |

### Summary

1 回目の Blocking 4 件（ログインの空の入力、auth 宣言の対応表、画面の深いアドレスの配信、NFR3.5 のビルドと取り出し方）は、書き換えだけでなく、設計として解消された。編集で入った新しい食い違いは、traceability.json の古い target、§5 と §1 の 404 の文言、Session の role の 3 点で、いずれも後の段階を誤らせるほどではなく、Minor にとどまる。Blocking が 0 件なので READY とする。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
