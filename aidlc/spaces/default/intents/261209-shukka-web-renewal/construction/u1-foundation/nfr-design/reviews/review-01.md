## Review

**Verdict:** NOT-READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-10
**Iteration:** 1
**Verdict Dictated:** no

**Prior findings**

| ID | Severity | Where | Status |
|---|---|---|---|
| None | - | - | - |

**New findings**

| Severity | Location | Finding | Required action |
|---|---|---|---|
| Blocking | security-design.md §1（流れの表の 4・失敗の応答 §5）と §2（照合）、nfr-requirements/security-requirements.md NFR8.3 | ログインの「空・空白だけ」の入力の扱いが食い違う。流れの 4 は、検査の失敗を「400 invalid_input（欄の名前つき）」で返すと書くため、login に同じ検査を当てると、空の利用者名は欄名つきの別の応答になる。NFR8.3 は、空でも「同じ文・同じ kind・同じ状態」で返し、§2 は空でもダミーの scrypt を 1 回行うと書く。どちらで作るかが決まらず、NFR8.3 のテスト（3 通りの応答が同じ）が通らない作りにもなりうる | login だけは、入力の検査で「空」を弾かず（文字列であることだけ検査）、AuthService の 1 つの関数で、存在しない・空・空白・誤りを同じ応答（同じ文・欄名なし・400）にまとめる、と明記する。形が壊れた本文（JSON でない・欄がない）の応答も、同じ文にするか別にするかを決めて書く |
| Blocking | security-design.md §1（操作の宣言 `auth: 'none' \| 'optional' \| 'required'`）、NFR8.5・NFR8.6 | 宣言の 3 つの値と、login・me・logout・u3 以降の操作との対応が書かれていない。`optional` の意味も不明。me は「Session を確かめるが lastActivityAt を更新しない（期限切れなら reason = expired）」という、3 つの値では表せない動きで、`required` に当てると BR1.8 の「me は数え直さない」が破れ、画面の定期的な me で自動ログアウトが遅れる。NFR8.6 の「操作ごとの宣言を 1 か所に持つ」の中身が実現されていない | 操作ごとの宣言の値を決め、対応表（login = 認証なし、me = 必要・更新なし、logout = 必要・POST、その他 = 必要・更新あり）を書く。「更新するか」を宣言の別の項目にするか、値を足す。`optional` を使わないなら削る。C8 全体の文（login と me 以外は未ログインで 401）との突き合わせを、NFR8.20 のテストの範囲に入れる |
| Blocking | security-design.md §1（画面のファイルは 1〜6 の外）と §5（`setNotFoundHandler` を 1 組だけ）、performance-design.md §2 | 画面（React、ルートごとの分割）の深い場所（例: `/menu` を開き直す、未ログインで `/plans` を開く）を、サーバーがどう返すかの設計がない。§5 は、存在しない場所をすべて Result の 404 にする 1 組だけの処理を置くため、画面の場所への GET も JSON の 404 になりうる。BR1.10 の「開こうとした場所を戻り先に覚えてログイン画面へ」と、F5 での再読み込みが成り立たない。また、API 外の未知の場所と、API の未知の場所の区別、index.html のキャッシュ（ハッシュのない index.html に「長い期限」を付けると古い画面が残る）も決まっていない | 静的な配信の設計を足す: `/api` 以外の GET は、ファイルがなければ index.html を返す（画面側が場所を判断する）。`/api` 配下の未知の場所だけを Result の 404 にする。index.html は no-cache、ハッシュつきの資産だけを長い期限にする。API 以外の経路の応答の見出し（§3 の 2〜4）を、index.html にも付けると明記する |
| Blocking | performance-design.md §2 と §4、tech-stack-decisions.md T12、traceability.json の NFR3.5 | NFR3.5 の大きさのテストは `dist/`（ビルドの結果）を見るが、`npm run check` は「型 → ESLint → Prettier → Vitest」で、ビルドを含まない。ビルドなしだと、テストが失敗するか、前回の古い `dist/` を見て通ってしまう。また、「ログイン画面とメニューに必要な塊」を、ビルドの結果からどう取り出すか（Vite の manifest の使い方など）が書かれていない | check の中でビルドを動かす順番（またはテストの中でビルドを呼ぶ）を決めて書く。初期の塊の取り出し方（manifest の入口からの依存の合計など）を書く。ビルドの時間が check に足されることを、記録する |
| Minor (non-blocking) | reliability-design.md §3 と nfr-requirements/reliability-requirements.md NFR7.8 | プロセス全体の未処理の例外・拒否で、プロセスを止める方針は、NFR7.8 の「プロセス全体を止めない」を、「1 つの操作の中の例外」に限った読み方で守っている（操作の例外は 500 に収まる）。ただし、これは要件より狭い読み方で、止まると Session が全部消える（メモリのため）。設計の中でその差が説明されていない | 「要求の中の例外は 500 で止まらない。要求の外の未処理の例外だけ、ログを出して止める。これは NFR7.8 の「1 つの操作の失敗」の範囲の読み方」と明記する。止める前に、ログを書き終える（flush）手順も 1 行足す |
| Minor (non-blocking) | reliability-design.md §4、logical-components.md の DecimalCodec と §4、traceability.json の NFR1.1・NFR1.2 | DecimalCodec を u1 が作るのか、u2・u3 が作るのかが不明。論理部品の一覧と §4 は、u3 以降が「使う」と書くので、u1 が作るように読めるが、u1 は 10 進数を持たず、decimal.js（T5）は u2 の決定。NFR1.1 は u3 以降のテストで確かめるため、traceability の「OK」は、u1 では何も確かめていない。ESLint の規則も、「10 進数への使用」を種類で見分けられず、`Math.*` 全面禁止は広すぎる。コード生成が、不要な部品を作るか、必要な部品を作らない恐れがある | DecimalCodec の持ち主のユニットを書く（u1 は規則だけ置き、部品は u3 など）。ESLint の規則は、ディレクトリ単位の `Number`・`parseFloat` 等の禁止に限るなど、実現できる形に書き直し、残りはレビューの項目と明記する。traceability の status を、u1 内で確かめられる範囲に直す |
| Minor (non-blocking) | security-design.md §3 の CSP と Assumptions | `default-src 'self'` は、`<style>` の差し込みを止める。Radix UI の一部（モーダルのダイアログ・スクロールの固定に使う react-remove-scroll など）は、`<style>` を差し込む。止められると、スクロールの固定などが効かなくなる恐れがある（[Q1] B との相性）。また、開発時は、画面は Vite のサーバーから配られ、Fastify の CSP は掛からないので、「Vite で CSP を緩める」前提は的外れ | 採用する部品の実機で、CSP の違反が出ないことをコード生成で確かめる、と書く。出る場合の扱い（`style-src` に nonce など）を決めておく。開発時の CSP の前提の書き直し |
| Minor (non-blocking) | security-design.md §5 と NFR8.19 | 本文が大きすぎるときの Fastify の既定は 413 だが、C8 の対応（400・401・403・404・409・500）に 413 はない。どの kind・状態で返すかが決まっていない | 大きすぎる本文は invalid_input（400）にする、など 1 つに決めて書く |
| Minor (non-blocking) | security-design.md §1・§2、scalability-design.md §2、entities.md の Session | Session は userName しか持たず、requireAdmin と me は role を要する。role を Session に持つか、User を引くか不明。「入口の確認は DB に触れない」（performance §1）との関係も不明 | Session の作成時に role を写す（User は変わらないため）か、毎回 UserStore を引くか、決めて書く |
| Minor (non-blocking) | reliability-design.md §1 の手順 3・5、security-design.md §7、§1 の Origin | 起動の手順 3 で乱数のパスワードを stderr に出した後、5 の待ち受けに失敗すると、使えないパスワードだけが残る。許可する Origin の既定は、localhost と 127.0.0.1 が別の Origin になるため、片方だけだとブラウザの操作が 403 になる | 乱数のパスワードの表示を、待ち受けの成功のあとにする（または失敗時に無効と書く）。Origin の既定に、両方のアドレスと、使うポートを、コード生成で揃えると明記する |
| Minor (non-blocking) | security-design.md §2（ダミーのハッシュ） | ダミーのハッシュの作り方が書かれていない。本物と違うパラメータ・長さだと、時間が揃わない | ダミーは、本物と同じパラメータで、起動時に 1 回作った値（または同じ形の固定の文字列）にする、と書く |

### Validation Tool Results

| Tool | Result | Interpretation |
|---|---|---|
| 検証ツール | 指示されていないため実行していない | 構造の確認は、traceability.json の target と、各設計ファイルの本文を手で突き合わせた。NFR の 43 件すべてに target があり、参照先の節は存在する。ただし上の指摘のとおり、NFR8.3・NFR8.6・NFR3.5 は、target の中身が要件の求める動きに届いていない |

### Summary

多くの NFR は、具体的な設計の要素（節・部品）に結びついている。ただし、ログインの空の入力と入口の検査の食い違い（NFR8.3）、操作ごとの認証の宣言の中身（NFR8.5・8.6）、画面の深い場所の配信と 404 の処理の食い違い、500KB のテストと check の順番の欠落の 4 点は、コード生成を誤らせるため、直す必要がある。残りは、blast radius・Session の LRU・タイマー・stdout と stderr の分離など、設計として成り立っている。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
