# u5-shipping-record コードの要約

## 作ったもの

出荷実績（伝票）の、保存・検査・採番（伝票No・当日伝票累計台数）・削除の拒否（バッチがあるとき）・下流への参照（C5）・u4 の口への見張りの登録・u5 自身の口（`SlipUsagePort`）と起動の確認と、画面 S-3 出荷実績。

- サーバー側（`src/server/slip/`。19 ファイル）:
  - ストア（`slipStore`: 固定の SQL と準備した文の使い回し。1 件・1 日の一覧・日の候補・予定ごとの一覧・範囲の検索・採番の `MAX` 2 つ・挿入・更新・削除・見張りの数え〔行値 `IN`。500 件ずつ〕）、行値 `IN` の入れ物（`keyTupleQuery`: u4 の `KeyTupleQuery` を複製した小さな入れ物。u4 は変えていない）、伝票のキー（`slipKey`: `formatSlipKey`・`parseSlipKey`）、u5 の口（`usagePort`: `SlipUsagePort`。register・usage・registrants。件数の足し合わせ）、制約の違反の変換（`slipTransaction`: `slipWriteTransaction`。一意・主キー違反〔戻り値の `duplicate`〕と外部キー違反〔`StoreError` の `sqliteCode`〕だけを conflict にする。CHECK・NOT NULL の違反は unexpected のまま）。
  - 検査（`validateSlipInput`: BR40.2。誤りは欄ごとにすべて集める）、宛先の検査（`slipTarget`）、採番（`numbering`: BR41.1・BR41.2。上限 999・9999 で conflict）、サービス（`slipService`: 1 つの取引の中で、予定の確認 → 契約・配合の写し → 伝票No → 当日伝票累計台数 → 保存。権限は確認しない。`hooks`〔`afterChecks`・`beforeInsert`・`today`〕）。
  - 参照（`reference`: C5 の `getSlip`・`listSlipsByDate`・`listSlipDates`・`findSlips`・`listSlipsOfPlan`。画面の一覧の施工者名・現場名・配合番号は u3 の `getMixesAndContracts`）、u4 の口への見張り（`guards`: `PlanUsageGuard`・`registerSlipGuards`）、起動の確認（`portCheck`: `verifySlipPortRegistrations`・`SlipPortCheckError`・`SLIP_PORT_EXPECTED = ['u6']`）、記録（`operationLog`: event `slip.write`。操作・キー・結果・時間だけ）。
  - 経路（`routes`・`schemas`・`limits`: C8 の 5 操作。すべて `auth: 'required'`。本文の上限 64KB）、組み立て（`module`: `createSlipModule`）、公開の入口（`index.ts`。`SLIP_UNIT` を含む）、型（`types`）。
- 表: `src/server/db/schema.ts` に slips（主キー (出荷日, 出荷No, 枝番, 伝票No)・一意 (出荷日, 当日伝票累計台数)・CHECK・予定への外部キー〔RESTRICT〕。追加の索引なし。`CREATE ... IF NOT EXISTS`）。製造量は文字（小数 2 桁）で保存し、CHECK は `CAST` を使わない。
- 画面側（`src/web/slip/`。10 ファイル）: `SlipsScreen`（S-3）・`SlipFields`（入力欄）・`SlipList`（一覧。幅に応じて表とカード）、`useSlipData`（表示日・一覧・予定の選択肢）、`useSlipEditor`（登録・修正・削除の流れ）、`slipChecks`（送る前の欄ごとの検査）、`deliveryNote`（「納入書」ボタンの動き）、`api.ts`、`types.ts`、`slip.css`。経路は `React.lazy` で分けた。u1 の共通の枠と u3・u4 の共通の部品を使った。新しい部品ライブラリは入れていない。
- 画面の経路: `/slips`（メニューの項目 `slips` は u1 の `menuItems.ts` に最初からあった値のまま。変更なし）。

## 画面の主な動き

- 表示する出荷日の選択（既定は伝票がある最新の日、なければ今日）。一覧の状態（読み込み中・0 件・その日に予定がない文と登録できないこと・失敗と再読み込み）。
- 行の選択（クリック・矢印キー）で入力欄に出し、予定・伝票No・当日伝票累計台数は読み取りだけにする。「新規入力に戻す」で戻る。修正できるのは車番・製造量・発時刻だけ。
- 登録の確認の文に番号を出さない（登録の結果で知らせる）。削除の確認の既定は「いいえ」。欄ごとの誤りは欄の近くに出し、入力済みの内容は消さない。
- 登録・修正のあとは、表示日がその伝票の日になり、その行が選ばれる。削除のあとは、入力欄が新規入力に戻る。バッチがあると、削除は拒否される（件数つきの文）。
- 一般の利用者も、登録・修正・削除ができる（NFR8.43。ログインは必要）。
- 製造量は文字のまま扱い、number に変換しない。`dangerouslySetInnerHTML` は使っていない。

## テスト

- u5 は 225 件（すべて成功。`npx vitest run tests/u5` で実測）: サーバー側 198 件（表・ストア・検査・サービス・参照・見張りと起動の確認・API・同時の登録・記録・禁止の規則）、画面 22 件（`tests/u5/web/`。Testing Library）、時間のテスト 5 件（`tests/u5/timing/`）。
- `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）が通る。全体 1134 件成功。カバレッジ: 全体の行 98.22%（下限 80%）、`src/server/slip/` 行 99.67%、`src/web/slip/` 行 97.5%。
- `npm audit`: 指摘 0 件。
- 時間のテスト 5 件は成功（伝票 5 万件・予定 1 万件で、日の一覧・日の候補の読み出し 200 回の平均 50 ミリ秒以内、`findSlips`〔1 日・1 か月・出荷No 1 つ〕、書き込み〔登録・修正・削除〕100 回の平均 200 ミリ秒以内、実行した SQL に表の全件の走査がないこと。NFR9.10・NFR9.12・NFR9.13・NFR7.27）。目標の値は変えていない。
- u2 の時間のテスト（`tests/u2/timing`）は、`npx vitest run --project timing` 全体では、別プロセスの CPU の影響で落ちることがある（u3・u4 の報告と同じ既知の件）。今回確かめたのは u5 の時間のテスト 5 件（`npx vitest run --project timing tests/u5/timing`）。`npm run check` では、カバレッジの計測中に飛ばす設計のため、通る。u2 のコード・テストは変えていない。

## 規則とテストの対応表（BR40〜BR46）

| 規則 | 主なテスト |
|---|---|
| BR40.1 一般の利用者も使える（ログインは必要） | `tests/u5/server/api.test.ts`（「一般の Session で成功」・ログインなしは 401） |
| BR40.2 欄ごとの検査 | `validation.test.ts`、画面 `slips.test.tsx`（欄ごとの誤り・入力済みの内容が残る） |
| BR40.3 予定は登録済みのもの・契約と配合は予定から写す | `slipService.test.ts`（予定がなければ conflict・写し） |
| BR41.1 伝票No（予定ごとの最大 + 1。999 の上限） | `slipService.test.ts`、`stores.test.ts`（採番の `MAX`・実行計画） |
| BR41.2 当日伝票累計台数（出荷日ごとの最大 + 1。9999 の上限） | `slipService.test.ts`、`schema.test.ts`（一意・範囲） |
| BR41.3 欠番は埋めない・最大は再利用 | `slipService.test.ts` |
| BR41.4 確認・採番・保存は 1 つの取引の中 | `slipService.test.ts`（`db.inTransaction` が真・途中の失敗で何も残らず番号も使われない）、`concurrency.test.ts`（第 2 の接続の BUSY・入れ子の登録・制約への裏付け）、`stores.test.ts`（制約違反の変換） |
| BR42.1 修正は車番・製造量・発時刻だけ | `slipService.test.ts`、`validation.test.ts`、画面 `slips.test.tsx`（読み取りだけの欄） |
| BR43.1 バッチがあれば削除できない・取引の中で数え直す | `slipService.test.ts`、`api.test.ts`（409）、画面 `slips.test.tsx`（拒否の文・既定は「いいえ」） |
| BR43.2 u4 の口への見張りの登録 | `guard.test.ts`（予定の削除が in_use・契約と配合の使用状況に出る・取引の中・読めないキーは 0 件・`countMany` の分割） |
| BR43.3 u5 の口・起動の確認 | `guard.test.ts`（`SlipPortCheckError`・`u6` がないとき）、`stores.test.ts`（`slipKey` の往復・口の足し合わせ） |
| BR44.1 一覧の並び・表示日の既定 | `reference.test.ts`（`today` の差し替え・問い合わせの回数）、`stores.test.ts`（並び順）、画面 `slips.test.tsx` |
| BR44.2 登録・修正・削除のあとの動き | 画面 `slips.test.tsx` |
| BR45.1 予定から選ぶ・予定がなければ促す | 画面 `slips.test.tsx` |
| BR45.2 「納入書」ボタン | 画面 `slips.test.tsx`（選んでいないときの文） |
| BR46.1 伝票の参照（C5） | `reference.test.ts`（`findSlips` の範囲・見つからなければ空・参照は何も変更しない） |

## 受け入れ基準（AC）とテストの対応

| AC | テスト |
|---|---|
| AC4.1.1・AC4.1.3 | `slipService.test.ts`、`validation.test.ts`、`api.test.ts`、画面 `slips.test.tsx` |
| AC4.1.2 | 画面 `slips.test.tsx`（予定がない日の案内・予定から選ぶ） |
| AC4.1.4 | `concurrency.test.ts`、`slipService.test.ts` |
| AC4.2.1 | `reference.test.ts`、画面 `slips.test.tsx` |
| AC4.2.2〜AC4.2.4 | `slipService.test.ts`、`guard.test.ts`、画面 `slips.test.tsx` |
| AC4.2.5 | 画面 `slips.test.tsx` |

## u1・u3・u4 への追加の一覧

- `src/server/db/schema.ts`（slips の表。`CREATE ... IF NOT EXISTS`）。
- `src/server/logger.ts`（伏せる項目に `vehicleNumber`・`quantity`・`departureTime`）。
- `src/server/app.ts`（`AppDeps` に `slip?: SlipModule`・`registerSlipRoutes`）・`src/server/main.ts`（`createSlipModule`・組み込みの一覧に `SLIP_UNIT`・`verifySlipPortRegistrations`・`reasonOf` に `SlipPortCheckError`。見張りの登録は `builtInUnits` が指定されていないときだけ）。
- `src/server/plan/index.ts`（u4 の既存の関数・型の再公開: `digitsToInt`・`isValidShipDate`・`formatNumbers`・`mergeCounts`・`localToday`・`Today`。export の追加だけで、挙動は変えていない）。
- `eslint.config.js`（`src/server/slip/**` の number への変換の禁止、`src/web/slip/**` の `dangerouslySetInnerHTML` の禁止、`tests/u5` の node・browser の区画）。
- `vitest.config.ts`（u5 のテストの入口と、`src/server/slip/**`・`src/web/slip/**` の行 80% の下限。時間のテストの入口。NFR6.6）、`tsconfig.server.json`・`tsconfig.web.json`（u5 の各フォルダ）。
- `src/web/App.tsx`（`/slips` の経路。`React.lazy`）。`src/web/screens/menuItems.ts` は変更なし。
- u1 のテスト 1 件の期待を、u5 の表の追加に合わせて直した: `tests/u1/server/database.test.ts`（表の一覧の期待値に `slips` を足した）。`tests/u1/web/authFlow.test.tsx` は変えていない。
- 変えていないもの: `src/server/master/`（`BUILT_IN_UNITS`・`EXPECTED_REGISTRANTS`・入口を含む）、`src/server/db/decimalCodec.ts`（既存の部品を使った）、`README.md`。u3・u4 のテストは変えていない。

## 設計からの逸脱

1. `BUILT_IN_UNITS` に `u5` を足していない（u3・u4 のテストが `BUILT_IN_UNITS` が空であることを前提にしているため。設計どおりの決定）。代わりに、`main.ts` の一覧に `SLIP_UNIT` を足し、`builtInUnits` が指定されていないときだけ、u5 の見張りを登録する。
2. 製造量の上限（99.99）は、`decimalCompare` でなく、桁数の検査（整数 2 桁・小数 2 桁）で、同じ範囲を確かめている。
3. 登録の返り値は `{ shipDate, shipNo, branchNo, slipNo, dailySlipCount }`（設計の `{ slipNo, dailySlipCount }` を含む。画面が知らせの文に使う）。
4. `findSlips` の引数は `SlipRange` オブジェクト（`fromDate`・`toDate`・`fromShipNo`・`toShipNo`）。
5. u6 が組み込まれていないときの起動のテストは、`builtInUnits` を `['u4', 'u6']` にして、u5 の口の確認（`SlipPortCheckError`）まで届かせる（u3 の確認は、`registerGuards` で `u6` の Bin の見張りを先に登録して通す）。
6. `tests/u5/support/` は、`explain`・`queryCounter` を複製せず、u4 のものを import している。
7. 「納入書」ボタンは、伝票を選んでいないとき案内を出し、選んでいるときは何もしない（移り先は u7 の画面。`deliveryNote.ts` に TODO を残した）。
8. 表示日が伝票のない日（今日など）のときは、表示日の選択肢に加える。予定が 0 件と分かるまで、「予定がありません」の案内文を出さない（読み込み中の誤表示を避けるため）。

## 実行していないテスト・未確認のこと

- 旧アプリの数値との突き合わせ・伝票 36 件の取り込みは u8 で行う。
- バッチを数える見張りの登録（u6）は u6 で作る。u5 では、テスト用の見張りで、口の動きだけを確かめた。「納入書」の移り先（u7）も同じ。
- ブラウザでの目視（360px の幅での横スクロール・キーボードの流れ）は、この段階では行っていない。画面のテスト（jsdom）で、文字とアイコンの状態の表示・Tab・Enter・矢印・幅に応じた表とカードを確かめた。
- バックアップ（NFR7.33）は、README の 1 行（u3 で書いたもの）がそのまま当てはまるため、README を変えていない。専用のテストはない。
- 画面のファイルの大きさ（u1 NFR3.5）のテストは通る（画面は別の塊）。

## レビュー 1 回目のあとの変更

- 表示する出荷日を、候補の選択に加えて、日付の入力でも切り替えられるようにした（`src/web/slip/DisplayDateInput.tsx`。実在する日付・2000〜2099 年）。伝票も予定もない日（今日の最初の伝票など）を選んで登録できる。設計（W2・BR44.1）にも書き足した。
- 「納入書」ボタンは、選んだ伝票のキーをつけて `/reports/delivery-note` へ移動する（`src/web/slip/deliveryNote.ts`）。移り先の画面は u7（S-5a）の仕事で、u7 ができるまでは、未定義の経路の画面になる。
- 選んだ伝票が一覧から外れたとき（日の切り替えなど）は、選択を解除して新規入力に戻す。
- 登録の失敗の記録で、形が不正な宛先は、送られた文字を出さず `invalid` と記録する。
- テストは 234 件（サーバー 198・画面 31・時間 5）、`npm run check` 通過（1143 件成功。全体の行 98.23%、`server/slip` 行 99.66%、`web/slip` 行 97.65%）。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`・`traceability.json`、`nfr-requirements/*.md`、`nfr-design/*.md`。
- `inception/contract-design/contract-summary.md`（C0・C1・C3・C4・C5・C7・C8・C9）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- `code-generation/code-generation-plan.md`・`unit-test-instructions.md`、u4 の `code-generation/code-summary.md`（書き方の手本）。
- `team.md`（develop ブランチ、test-after、行 80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。
- テストの件数・カバレッジ・`npm audit` は、実行した結果（`npx vitest run tests/u5`、`npm run check`、`npm audit`）。変更したファイルの一覧は、ファイルの更新時刻で確かめた（`source-manifest.json`）。

## Assumptions & Open Questions

- None.

## 実データの確認

テストの値は、架空の値（`C0001`・`テスト施工`・`テスト現場`・`M1`・`TEST-01` など）だけ。実在の取引先名・単価・車両の番号は入れていない。コミットはしていない。
