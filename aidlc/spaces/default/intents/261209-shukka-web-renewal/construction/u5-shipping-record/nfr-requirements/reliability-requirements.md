# 信頼性の要件 — u5-shipping-record

元になった資料: `requirements.md`（NFR1・NFR2・NFR5・NFR6・NFR7）、`functional-design/rules.md`（BR40.3・BR41.1〜BR41.4・BR42.1・BR43.1〜BR43.3）、`entities.md`（保存先の決まり）、`contract-summary.md`（C5・C7・C9）、u1・u3・u4 の `reliability-requirements.md`。

自分の PC で、必要なときに起動して使う（NFR7）。稼働率の数値は設けない。u5 は、番号（伝票No・当日伝票累計台数）の一意と、削除の見張りの正しさ、起動の組み立ての確かさを求める。

| ID | 要件 | 確かめ方 | 元 |
|---|---|---|---|
| NFR7.28 | 書き込みは、全部が成功するか、何も変わらないかのどちらかにする。登録は、予定の確認・伝票No の採番・当日伝票累計台数の採番・保存を、1 つの取引で行う（番号だけ消費されて伝票が残らない、ということがない。番号の表を持たないので、失敗しても番号は動かない）。修正は、伝票の確認と更新を同じ取引で行う | 登録の保存で失敗を起こさせ（保存先の失敗を差し替える）、伝票が残らず、次の登録が同じ番号になること。修正の途中で失敗させ、元の値が残ること | NFR7、BR41.4、BR42.1 |
| NFR7.29 | 削除の前の「バッチの件数の確認」と、削除は、同じ取引の中で行う（確認のあとに、ほかの操作が割り込めない。`BEGIN IMMEDIATE`）。使用状況の数え（u6 が登録する見張り）も、同じ取引の中で、同期して行う。1 件でもあれば in_use で、何も変わらない。削除しても残りの番号は振り直さない（BR41.3） | テスト用の見張りの中で、データベースが取引の中にあること（`db.inTransaction` が真）を確かめる。伝票 No 2 を消して 3 が残り、次の登録が 4 になること。最大を消すと、次の登録が同じ番号になること | NFR7、BR41.3、BR43.1、u4 の NFR7.22 |
| NFR1.10 | 製造量は、保存先に TEXT（10 進の文字。小数 2 桁にそろえる。例 `4.00`）で入れ、REAL・INTEGER への変換を使わない。保存して読み直しても、桁・末尾の 0 が変わらない。「0 より大きい」の判定と上限（99.99）の判定は、10 進の文字を使い（u3 の `DecimalCodec`・`checkDecimal`）、`0`・`0.00` を同じに扱い、どちらも誤りにする。100 以上（整数 3 桁）は桁の誤り（AC4.1.3）。保存先の CHECK も、文字のまま比べる形で書く | `4` → `4.00`、`99.99`（成功）、`0`・`0.00`・`100`・`-1`・`1e1`・`4,0`（誤り）で、保存と読み直しが一致すること。保存先に直接 `0.00` を入れようとして CHECK が拒否すること | NFR1、BR40.2、AC4.1.3、entities.md |
| NFR7.30 | アプリの起動のとき、保存先のテーブル・索引・制約（主キー・一意の制約・予定への外部キー・CHECK）を準備する（なければ作る。あっても壊さない）。何度起動しても同じ。予定の表（u4）のあとに作る（外部キーの参照先のため）。準備が失敗したら起動を止め、理由を標準エラーに出す（u1 NFR7.5） | 空のデータベースと、すでにテーブルがあるデータベースで起動し、どちらも成功すること。制約が、アプリを通さない書き込み（重複・範囲外・存在しない予定）を拒否すること。伝票がある予定を直接消そうとして外部キーが拒否すること | NFR7、NFR2、u4 の NFR7.23 |
| NFR7.31 | 起動の組み立て（`main.ts`）で、u5 の部品（`createSlipModule` 相当）を作り、u4 の予定の使用状況の口に、伝票を数える見張りを登録し（`registerSlipGuards` 相当）、u5 自身の口（`SlipUsagePort`）を用意し、起動の確認（`verifySlipPortRegistrations` 相当。期待する登録者は `u6`）を、待ち受ける前に行う。順序は、見張りの登録 → u4 の確認（`verifyPlanPortRegistrations`）→ u5 の確認。u5 が組み込まれたことを示す名前（`SLIP_UNIT`＝`u5`）を、組み込みの一覧に入れる。u4 の確認は、組み込みの一覧に `u5` があるとき、`u5` の登録がなければ起動を止め、足りない登録の名前を記録に出す。u5 の確認は、組み込みの一覧に `u6` があるのに登録がなければ起動を止める（`u6` を作るまでは、一覧に `u6` がなく、登録者がなくてよい）。`BUILT_IN_UNITS`（`src/server/master/guardCheck.ts`）が空であることを前提にした u3・u4 のテストがあるので、u4 の前例と同じく、`BUILT_IN_UNITS` には足さず、`main.ts` の一覧（`[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT]`）に足す。u5 は u3 の見張りの期待する登録者に入っていないので、`BUILT_IN_UNITS` に足しても u3 の確認は変わらないが、前例のとおり同じ扱いにする。テストが一覧を決めたとき（`builtInUnits` を渡したとき）は、見張りの登録もそのテストが決める（u4 と同じ） | 起動のテストで、組み込みの一覧に `u5` を入れて登録を抜くと、起動が止まること（足りない名前が記録に出ること）。一覧を渡さない起動（既定）で、伝票を持つ予定の削除が in_use（409）になること（`SLIP_UNIT` の足し忘れの検出）。一覧に `u6` を入れて登録がないと、起動が止まること。`u6` がないとき起動が成功すること | NFR7、BR43.2、BR43.3、u4 の NFR7.24 |
| NFR7.32 | 想定外の失敗は、unexpected として返し、詳細はサーバーの記録にだけ残す（u1 NFR7.8）。失敗したあと、同じ操作をやり直せる（保存が中途半端に残らない）。見張りが、キーを読めないときは 0 件にし、例外にしない（NFR8.48）。起動の確認の例外（`PlanPortCheckError` と u5 の対応する例外）は、起動の失敗の理由に出す文の対象にする（`main.ts` の `reasonOf`） | 想定外の失敗を起こしたあとに、同じ操作を呼んで成功すること。u5 の確認の失敗が、標準エラーに理由つきで出ること | NFR7、u1 NFR7.8 |
| NFR7.33 | 保存データの保護: データベースのファイルは、アプリを止めてからファイルごとコピーすることで、バックアップできる。自動のバックアップ・復旧の仕組みは持たない（前提）。u3・u4 の README の手順と同じ | README の 1 行（u3 で書いたもの）で足りること | NFR7、u1 NFR7.9 |
| NFR6.6 | u5 のコード（`src/server/slip/**`・`src/web/slip/**`）の行カバレッジは 80% 以上。実装のあとにテストを書く（test-after）。時間の目標のテストは、カバレッジの計測中は飛ばし、直列の `timing` の実行で測る | `npm run check` のカバレッジの下限（`vitest.config.ts` に u5 の下限を足す）。`npx vitest run --project timing tests/u5/timing` | NFR6、team.md |

## 前提

- 障害の復旧・フェイルオーバー・災害対策は、対象外。
- 起動の組み立ての名前（`createSlipModule`・`registerSlipGuards`・`verifySlipPortRegistrations`・`SLIP_UNIT`・`SlipUsagePort`・ディレクトリ `src/server/slip/`）は、u4 の前例（`createPlanModule`・`registerPlanGuards`・`verifyPlanPortRegistrations`・`PLAN_UNIT`）に合わせた仮の名前。NFR Design で確かめる。[assumption]

## Sources

- `requirements.md` の NFR1・NFR2・NFR7。u1・u3・u4 の `reliability-requirements.md`。`rules.md` の BR41.1〜BR41.4・BR43.1〜BR43.3。`entities.md`。u4 の実装（`src/server/main.ts` の `PLAN_UNIT`・`src/server/plan/portCheck.ts`）。

## Assumptions & Open Questions

- u3 の `BUILT_IN_UNITS` を変えない前例（u4）は、u3・u4 のテストが空の一覧を前提にしているため。u5 でも同じ理由が当てはまるので、同じ扱いにする。[assumption]
