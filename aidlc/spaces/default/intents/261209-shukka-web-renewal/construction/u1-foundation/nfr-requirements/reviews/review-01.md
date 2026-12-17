## Review

**Verdict:** NOT-READY
**Reviewer:** aidlc-architecture-reviewer-agent
**Date:** 2026-12-09
**Iteration:** 1
**Verdict Dictated:** no

**Prior findings**

| ID | Severity | Where | Status |
|---|---|---|---|
| None | None | None | None |

**New findings**

| Severity | Location | Finding | Required action |
|---|---|---|---|
| Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/tech-stack-decisions.md > T4 保存先 / T5 10 進数 / T6 入力の検査 | 10 進数の「保存」と「HTTP での受け渡し」が決まっていない。SQLite には厳密な 10 進の型がなく、better-sqlite3 で数値を REAL（2 進の浮動小数点）や JavaScript の number として読み書きすると、NFR1 に反する。u3〜u7 のデータ設計・u8 の突き合わせ（同じ入力から同じ数値）が、この決定に依存する。T5 は「計算」にしか触れておらず、`影響` の節にも書かれていない | T4・T5 に、10 進数の持ち方を決めて書く（例: SQLite には TEXT または整数のスケール値で保存する。C8 の JSON では文字列で受け渡し、number に変換しない）。NFR1 を「u1 は N/A」とする代わりに、この共通の決定が全ユニットに適用されることを `影響` に明記する。その検証方法（往復で値が変わらないテスト）も u2・u3 向けに書く |
| Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/traceability.json > NFR2 と NFR9 の coverage | NFR2 を `OK`（target は NFR2.1）としているが、NFR2.1 の本文は「u1 は番号の振り方を持たない」で、NFR1 の `N/A` と同じ扱いのはず。NFR9 も `OK` だが、NFR9 の元の要件は「36 伝票の単位量計量印字記録を 10 秒以内」で u7 の話。NFR9.1（ログイン 1 秒）・NFR9.2・NFR9.3（初期表示 2 秒・500KB）は、NFR9 から導いた「u1 の分」ではなく、新しく作った目標（しかも `[assumption]`）で、u7 の 10 秒の予算との数値の結びつきもない。NFR7 の NFR7.1〜NFR7.9 も、元の「動かし方」から外れる項目（Session 数・起動失敗・想定外の失敗など）を含み、NFR6.1（ログの水準）は NFR6（テストと品質）の項目ではない | NFR2 は `N/A`（u4〜u6 が持つ）にして理由を書く。NFR9 は `N/A（u7 が持つ）` とし、u1 の目標は、元の要件に結びつかない別の ID（例: ログインの応答は NFR9 の分ではなく、新しい品質の目標として書く）にするか、元を「新規・assumption」と明示する。NFR6.1 は NFR8.x か観測性の ID に付け替える。`OK` は、元の要件の意味を本当に覆う項目だけにする |
| Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/observability-requirements.md > NFR8.15 と security-requirements.md > NFR8.2 | BR1.2 の乱数のパスワードは「標準出力に一度だけ出し、ログの仕組みを通さない」だが、NFR8.15 は JSON ログも標準出力に出し、「必要なら起動の側でファイルに流す」としている。同じ出力先を使うと、ファイルへ流した瞬間に、パスワードがログのファイルに残る（BR1.3 の「ログのファイルに流さない」に反する）。NFR8.2 の「ログの出力にパスワードが含まれないこと」のテストも、標準出力を丸ごと取ると、この表示とぶつかり、どちらが通るべきか決まらない | 乱数のパスワードの出力先を、ログと分ける（例: 端末にだけ出す、標準エラーの別の形式にする、など）か、ログのファイル出力をアプリの責任として禁じる。テストの観点（ログの経路と、起動の画面の経路を別々に確かめる）を NFR8.2 に書く |
| Blocking | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/security-requirements.md > NFR8.3 と NFR8.6 | 次の食い違いが、そのまま持ち越されている。(1) ログインの失敗は、BR1.5 では `invalid_input`（C0 の対応では 400）だが、C8 の `/api/auth/login` は 401。NFR8.3 は「同じ種類」とだけ書き、HTTP の状態を決めていない。(2) NFR8.6 は、例外を「ログイン画面・ログイン・静的な画面のファイル」だけとして、ログアウトと me を挙げていない。BR1.10 はログアウトを例外に含め、C8 は me を例外に含める。NFR8.6 のテスト（「例外以外のすべてが未ログインで 401」を C8 から作る）を書くと、ログアウトの期待値が BR1.10 と食い違う。(3) 「すべての画面」をサーバー側で一律に確かめるとあるが、画面は静的なファイルとして配る（T3）ので、画面の場所の保護は、実際は API の応答と画面側の移動で行う | ログインの失敗の HTTP の状態と kind を 1 つに決めて書く（C8 の 401 と BR1.5 の `invalid_input` のどちらかに揃え、上流の食い違いは別途記録する）。NFR8.6 の例外に、ログアウト・me の扱いを明記し、me は「未ログインでも 401 を返し、データに触れない」と書く。「画面」の保護は、静的なファイルは誰でも取得でき、保護は API の応答（401）と画面側の移動で行う、と書き直す |
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/security-requirements.md > NFR8.5 | BR1.8 の細部が要件に落ちていない。(a) me は lastActivityAt を更新しない、(b) 期限切れのとき errors の details に reason = expired を入れる、(c) 期限切れの Session は無効にする。NFR9.2 も「時刻の更新」を一律に書いており、me の例外と合わない | NFR8.5 に、me が時刻を更新しないこと、reason = expired を返すこと、期限切れの Session を片付けることを加え、テストの観点にも入れる |
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/security-requirements.md > NFR8.8 | Origin の確認で、Origin の見出しがない要求（非ブラウザの呼び出し、Fastify の inject、u8 の突き合わせの呼び出し）をどう扱うか、また、Vite の開発サーバーを通す場合の Origin をどう扱うかが書かれていない。u8 が C8 の操作を呼ぶ前提（`影響` の節）と、ログイン後の Cookie の扱いにも関わる | 見出しがない場合の扱い（許す・拒否する）と、許可する Origin の決め方（設定）を書き、u8 が操作を呼ぶ方法（inject か HTTP か）も書く |
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/security-requirements.md > NFR8.1・NFR8.3 と tech-stack-decisions.md > T7 | NFR8.1 は「パラメータは tech-stack の決定に従う」とするが、T7 には、コスト・塩の長さ・比較の方法が書かれていない（security の Assumptions は、コード生成で決めるとしている）。参照が循環し、テストの基準にならない。NFR8.3 の「同じ桁の時間」は、判定の基準がなく、揺らぎやすいテストになる。存在しない利用者でも、ダミーのハッシュで照合を行う必要があることも書かれていない | T7 に、最低限の値（例: 塩 16 バイト以上、定数時間の比較 timingSafeEqual、コストの下限）を書く。NFR8.3 は、「存在しない利用者でも、同じ回数の scrypt を実行する」ことを要件にし、時間の比較は、手順の同一性のテストに替える |
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/scalability-requirements.md > NFR7.1 と NFR7.4 / reliability-requirements.md > NFR7.4・NFR7.9 | 合否の基準がない項目がある。NFR7.1 は「超えても動くが目標なし」、NFR7.4 と NFR7.9 は確かめ方が「—」。NFR3.2「目に見える遅れなし」、NFR9.1 の「1 秒以内」と「しきい値は 2 秒」の二重の基準、NFR9.2 の 5 ミリ秒（揺らぎやすい）、NFR3.1・NFR4.1 の画面幅・フォーカスの見え方（Vitest と Testing Library では確かめられず、手で確かめるとだけ書かれている）も同様。また、BR1.6 と BR1.7 により Session の数に上限がなく、期限切れの Session をいつ掃除するかの要件がなく、メモリに残り続ける | 基準のない項目は、「要件ではなく前提」と書くか、合否の基準を付ける。手で確かめる項目は、確認の手順（幅・キー・見え方の一覧）を書く。しきい値は 1 つにする。期限切れの Session を片付ける仕組みと、その上限（例: 一定の時間ごとに掃除する）を 1 つ要件にする |
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/tech-stack-decisions.md > T6 と reliability-requirements.md > NFR7.8 | Fastify の既定のエラー応答（入力の検査の失敗・存在しない場所・本文が大きすぎる・想定外の失敗）は、C0 の `Result` と C8 の HTTP の状態の対応とは別の形になる。T6 は「OpenAPI の元と実装が食い違わない」としているが、C8 は上流で決まった取り決めであり、生成した OpenAPI と、C8 の突き合わせをどう確かめるかが書かれていない。NFR7.8 は、unexpected しか扱っていない | すべての失敗（400・401・403・404・409・500）を C0 の `Result` に揃える共通のエラー処理を、要件にする。生成した OpenAPI と、contract-summary の C8 を突き合わせるテストを、要件に加える |
| Minor (non-blocking) | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u1-foundation/nfr-requirements/tech-stack-decisions.md > T4・T8・T13 と security-requirements.md > NFR5.1 | (a) T4 は「取引の中で番号を振れば重複しない」とするが、書き込みの開始（BEGIN IMMEDIATE）と、一意の制約を後ろ盾にすることが書かれていない（contract-summary の未決の項目）。(b) `node:sqlite` を使わない理由「安定性が確かめきれない」は、根拠が示されていない。(c) T8 は「入れ替えられる窓口の後ろに置く（Q3: A）」と決めたように書くが、Q3 の A にはその記述がなく、scalability-requirements は NFR 設計で決める（YAGNI の可能性）としていて、決定が食い違う。(d) NFR5.1 の `.gitignore` に、データベースのファイル（SQLite のファイル。サンプルの取り込み後は実データになりうる）が挙げられていない（project.md の Mandated「記録の前に実データを確認」と関わる） | (a) 番号の振り方は BEGIN IMMEDIATE と一意の制約を併用する、と書く。(b) 根拠（実験的な状態、確認した版）を書く。(c) T8 と scalability-requirements のどちらか一方に揃える。(d) NFR5.1 の `.gitignore` に、データベースのファイルと、ログの出力先を加える |

### Summary

要件の構成と、test-after・80%・CI なし・Prettier/ESLint・公開リポジトリの扱いとの整合は、おおむね取れています。ただし、(1) 10 進数の保存と受け渡しが決まっておらず NFR1 を後続のユニットで守れなくなる恐れ、(2) traceability.json の NFR2・NFR9 の `OK` が、本文の中身と合わない、(3) 乱数のパスワードの標準出力が、ログと同じ出力先で BR1.3 に反しうる、(4) ログインの失敗の HTTP の状態とログアウト・me の例外の扱いが、BR1.x と C8 の間で食い違ったまま、の 4 点が、NFR Design とコード生成を誤らせるため、NOT-READY とします。そのほかは非ブロッキングの指摘です。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
