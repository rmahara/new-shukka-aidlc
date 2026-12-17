## Review

**Verdict:** NOT-READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings

| ID | Now | Severity | Note |
| --- | --- | --- | --- |
| なし | なし | なし | 初回のレビューのため、前回の指摘はない |

### New findings

| Severity | Location | Finding | Required action |
| --- | --- | --- | --- |
| Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR13.1、BR12.4、BR13.2 | 反映の入力が、画面から送られた「小数桁・区分」と「使用中のビンの一覧」をそのまま使う作りになっている（BR13.1 の「送られた…小数桁・区分から」）。小数桁と区分はビンのマスタ（Bin）が持つ値で、u2 の丸め（BR21.6）と区分ごとの合計の元になる。画面を通さない呼び出しで小数桁・区分を変えて送ると、BR12.4 の検査（サーバーが反映をやり直して比べる）が、改ざんした値に対して一致してしまう。また、MixBinLine の binNumber がビンのマスタに存在するか、使用中か、同じビン番号が重複していないかを確かめる規則がどこにもない（存在しないビン番号の行や、使用を外したビンの行を保存できる）。 | 反映と BR12.4 の検査で、各ビンの区分・小数桁・使用中かどうかは、サーバーがビンのマスタから読む（画面が送るのは binNumber・ratio・unitQuantity だけにする）と書く。送られたビン番号が、マスタにあり、使用中で、重複がないことを、入力の検査（BR13.2）に足し、誤りは invalid_input にする。 |
| Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR12.4（ただし書き）と entities.md > MixBinLine constraints（4 つめ） | BR12.4 は、修正で比率・単位量が保存済みと同じなら反映の一致の検査をしない、と定めている。このとき、送られた配合表単位量は、検査されないまま保存される。一方、entities.md の MixBinLine は「保存する配合表単位量は、反映の結果と一致していること」を制約にしており、2 つが矛盾する。さらに、画面を通さない呼び出しも守る（functional-spec W4-4）という目的が、このただし書きで外れる（比率・単位量を同じにして、配合表単位量だけ任意の値で送れば通る）。 | ただし書きの場合は、送られた配合表単位量を使わず、保存済みの配合表単位量をそのまま残す、と決める（旧システムの「前の版から移した配合をそのまま修正できる」も満たせる）。entities.md の制約には、この例外を書く。または、例外を外して常に検査する案と比べて、どちらにするかを記録する。 |
| Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR12.4、BR13.1、BR13.2 と entities.md > 「桁」の書き方、MixBinLine.tableUnitQuantity | 「送られた配合表単位量と、反映の結果が一致する」の比べ方が決まっていない。(1) 最後の比率ビンの値は、ビンの小数桁より小数が多くなる（BR21.6）。画面が表示用に丸めた値を送ると、毎回 conflict になる。送る値は丸めない全桁の文字か、など、受け渡しの精度が決まっていない。(2) 比べるのは、文字か 10 進の数値か（`337` と `337.0`、空欄と null）が決まっていない。(3) u3 の数値の検査（`^[0-9]{1,N}(\.[0-9]{1,M})?$`）は先頭の 0（`007`、`050`）を通すが、u2 の C2 は先頭の不要な 0 を失敗にする。u3 が入力を整える手順がなく、反映が理由の分かりにくい invalid_input になり、BR12.4 では conflict と invalid_input のどちらになるかも決まっていない（BR13.1 は problems を invalid_input に直すが、BR12.4 は不一致だけを conflict にする）。 | (a) 配合表単位量は、丸めない全桁の 10 進の文字で送り、保存する、と決める。(b) 比べ方は 10 進の数値の一致（後ろの 0 は無視、空欄どうしは一致）と書く。(c) u2 に渡す前に、u3 が先頭の 0 を直す（または検査で先頭の 0 を拒否する）と決める。(d) BR12.4 の中で u2 が problems を返したときは invalid_input にする（conflict にしない）と書く。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/functional-spec.md > 操作の表（POST /api/mixes/reflect）と rules.md > BR10.1、BR13.1 | 操作の表は反映を「管理者だけ：はい」としているが、BR10.1 は、管理者だけにするのを「書き込みの操作」とし、読み出しは誰でもできるとしている。BR13.1 は何も保存せず、管理者の確認を書いていない。C8 の contract-summary も、反映に「管理者」と書いていない。一般の利用者が反映を呼べるかが、規則では決まらない。 | 反映を管理者だけにするなら、BR10.1 または BR13.1 にそう書き、理由を添える。一般の利用者も使えるなら、操作の表を直す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR10.4 | 修正で、識別子が宛先と本文で食い違ったときの扱いが「無視する（または不一致なら invalid_input）」と 2 案のままで、実装できない。functional-spec の Assumptions は「無視する」と決めている。 | 1 案に決める（Assumptions に合わせて「本文の値は無視する」）。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR14.5、BR14.4 | BR14.5 は「配合表単位量または動荷重で使われている」ときだけ警告を付ける。しかし C7 の usage は、ビンについて u4 が出荷予定（指示値）も足して返す。usage の byUsedBy のうち、どの種類を警告の対象にするかが書かれていない（total だと、出荷予定だけで警告が付く）。BR14.4 は、出荷予定・出荷実績でも削除を拒否する形に広げている（AC2.3.4 と旧システムは配合表・動荷重だけ）。仮定には書いてあるが、警告との範囲が食い違う。 | 警告の対象は byUsedBy の「配合表」と「動荷重」だけ、と書く。削除の拒否を広げる件は、warning との差を含めて、人に確認する点として残す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR14.4、BR14.6、BR14.3（メッセージ） | 使用を外したビンの行は、そのビンを保存した時点では配合に残る（BR14.6）。この行は「配合表」の使用に数えられるため、使用を外しただけでは、ビンを削除できない。BR14.4 と BR14.3 のメッセージは「使用するを外して登録してください」「使わなくなったビンを削除するか」と案内するが、実際には、すべての配合を開いて保存し直さないと、削除できない。旧システムの動きかもしれないが、規則にその手順がない。 | 使用を外したビンの行を、「配合表」の件数に数えるか数えないか、を決めて書く。数える場合は、メッセージに「配合を保存し直してください」を足す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR12.5 | 「配合表単位量を空欄にして保存」の判定が、使用を外したビン（保存で行が消える）に当たるかが書かれていない。行が消えれば、登録済みの配合表単位量が削除されるので、旧システムのメッセージ（「その単位量は削除されます」）と同じ結果になる。 | 使用を外したビンの行が消える場合も、BR12.5 の対象にするかどうかを、書く。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR10.2、BR10.5 | 重複の確認は、保存と同じ取引の中で行う、とあるが、同時に同じコードを登録された場合に、確認だけでは防げない。大文字小文字を同一視する一意の制約を、保存先で持つか、が書かれていない。C8 の未決事項（番号の重複を防ぐ一意の制約）は u4〜u6 だけが挙げている。 | 契約コード・配合番号・ビン記号・ビン番号の一意（大文字小文字を同一視）は、保存先の制約でも守る、と書く。制約に当たったときも duplicate にする。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR10.2、BR11.1、BR16.1 | 旧システムは、重複のときに「契約コード X はすでに登録されています。その契約を直すときは、一覧から選んでください。」という文を出す（調査メモ §1.2）。BR10.2 は details に既存の値を持つだけで、文を定めていない（冒頭の「メッセージは旧システムの文に合わせる」と合わない）。また、契約コード・配合番号が大文字小文字を同一視して重複判定される以上、getContract・getMix（C3）や PUT の宛先の照合が大文字小文字を区別するかが決まっていない（別の綴りで呼ぶと not_found）。確認のメッセージも、旧システムは「追加／更新」だが、BR11.1 は追加だけ。 | 重複の文を旧システムの文に合わせる。C3 と宛先の照合は、保存済みの綴りと完全一致（または同一視）のどちらか、を決める。確認の文に「更新」を足す。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/rules.md > BR16.3、BR16.1（getMix） | (1) BR16.3 は、起動時に u4・u6 の見張りが揃っていないと起動を失敗にする、とあるが、u4・u6 がまだない間は、アプリの起動が必ず失敗する。単体のテストで確かめる、とあるだけで、起動の確認を切る方法がない。(2) Contract・Mix に u6 は登録しないので、揃っているかの基準を種類ごとに書く必要がある（C7 の registered_by のとおり、Bin だけ u6）。(3) getMix が、使用を外したビンの行を返すか（BR14.6 のとおり、行は残る）が決まっていない。(4) 見張りが、u3 の取引（BR10.5）の中で数える方法（取引を見張りに渡す）が C7 の形（countUsages(key)）に無い。 | 起動の確認は、登録済みの口の一覧から、種類ごとに期待する登録者を持つ形にし、u4・u6 が揃うまで確認の対象にしない切り替え方を書く。getMix は使用中のビンの行だけを返すか全部を返すかを決める。見張りが同じ取引の中で数える手段（共有の接続など）を、1 行で決める。 |
| Minor | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/functional-design/traceability.json > coverage（AC2.3.1） | AC2.3.1 の対応先に BR14.6 が入っているが、AC2.3.1 は入力と保存だけで、使用を外したビンの扱いは書いていない。BR14.6 は AC に結びつかない規則で、reverse に入れる方が正しい。BR14.5 の warnings の kind・field も、C0 の warnings の形（kind・field・message・details）に対して決めていない。 | BR14.6 を AC2.3.1 から外し、reverse に「旧システムの動き（調査メモ §1.3）」として載せる。BR14.5 の warnings の kind と message、details の形を書く。 |

### 確認した点（指摘なし）

- AC1.2.1〜1.2.3・AC2.1.1〜2.4.4 は、規則またはワークフローで満たされている。traceability.json の対応先は、上の AC2.3.1 の件を除き、正しい。AC1.2.4 は u1 の担当で N/A、で正しい。reverse の 3 件（BR10.6・BR16.1・BR16.3）も、ほかの規則は、すべていずれかの AC に対応している。
- u2 の BR21.1〜21.7 の反映の規則（空欄・比率なしビン・最後の比率ビンの丸めない値・合計 100 の厳密比較）と、BR13.1 の説明（例 843 → 337・295・211）は一致している。
- C0 のエラー種別と HTTP の状態（400・401・403・404・409）、C1 の requireAdmin の順序（入力の検査より先）、C3 の 7 つの参照、C7 の口（register・usage・checkDelete）と優先度の順は、矛盾していない。
- 実在の取引先名・単価の混入は、見つからなかった（例の値は、調査メモの架空のもの）。

### Validation tool results

- 検証用のツールは、この段階の定義にないため、実行していない。traceability.json は目視で、AC25 件・規則との対応を確かめた。

### Summary

NOT-READY（Major が 3 件）。反映の検査（BR12.4）の土台が、画面から送られる小数桁・区分に頼っていること、ただし書きが保存の制約と矛盾して検査を外すこと、比べ方（精度・10 進の一致・u2 の数値の形）が決まっていないこと、の 3 点を直せば、ほかは Minor で、実装に進める。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
