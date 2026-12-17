# u4-shipping-plan コードの要約

## 作ったもの

出荷予定（予定と出荷指示配合値）の、保存・検査・採番・重複の拒否・削除の拒否・下流への参照・削除の見張りの登録と、画面 S-2 出荷予定。

- サーバー側（`src/server/plan/`）:
  - ストア（`planStore`: 固定の SQL と準備した文の使い回し。一覧・日の候補・1 件・`getPlans` の行値 `IN`〔500 件ずつ〕・採番の `MIN`/`MAX`・重複の確認・挿入・更新・削除・指示値の削除・見張りの数え）、予定のキー（`planKey`: `formatPlanKey`・`parsePlanKey`）、使用状況の口（`usagePort`・`usageCounts`: `PlanUsagePort`。register・usage・usageMany・registrants。件数の足し合わせ）。
  - 検査（`validatePlanInput`: BR30.2・BR30.3。誤りは欄ごとにすべて集める）、採番（`numbering`: BR31.1・BR31.2）、サービス（`planService`: 1 つの取引の中で、対象の確認 → 重複の確認 → 採番 → 保存。権限は確認しない）、宛先の確認（`planTarget`）。
  - 参照（`reference`: C4 の `getPlan`・`listPlansByDate`・`listPlanDates`・`getPlans`。施工者名・現場名・呼び方は u3 の `getMixesAndContracts`）、今日の日付の差し替え口（`today`）、削除の見張り（`guards`: 契約・配合・ビンの 3 種類を u3 の口に登録）、起動の確認（`portCheck`: `verifyPlanPortRegistrations`・`PlanPortCheckError`）、記録（`operationLog`: 操作・キー・結果・時間だけ）。
  - 経路（`routes`・`schemas`・`limits`: C8 の 5 操作。すべて `auth: 'required'`。本文の上限 64KB）、組み立て（`module`: `createPlanModule`）、公開の入口（`index.ts`）、型（`types`）。
- 表: `src/server/db/schema.ts` に plans と instruction_values の 2 つの表と補足の索引（`CREATE ... IF NOT EXISTS`）。主キー・(出荷日・契約・配合) の一意・CHECK・外部キー（予定→契約・配合は RESTRICT、指示値→予定は CASCADE、指示値→ビンは RESTRICT）。
- 10 進の部品: `src/server/db/decimalCodec.ts` に `isPositiveDecimal`・`toFixedDecimalText`（number を通さない）。
- 画面側（`src/web/plan/`）: `PlansScreen`（S-2）・`PlanFields`（入力欄）・`PlanList`（一覧。幅に応じて表とカード）、`usePlanData`（表示日・一覧の 3 つの状態）、`usePlanEditor`（登録・修正・削除の流れ）、`planChecks`（送る前の欄ごとの検査）、`api.ts`（API の呼び出しを集めたもの）、`types.ts`、`plan.css`。経路は `React.lazy` で分け、最初の塊に含まれない。u1 の共通の枠と u3 の共通の部品を使った。新しい部品ライブラリは入れていない。
- 画面の経路: `/plans`（メニューの項目と経路は u1 の `menuItems.ts` に最初からあった値のまま。変更なし）。

## 画面の主な動き

- 表示する出荷日の選択（既定は今日の予定があれば今日、なければ最新の日、なければ空）。一覧の 3 つの状態（読み込み中・0 件・失敗と再読み込み）。
- 行の選択（クリック・矢印キー）で入力欄に出し、出荷日・契約・配合は読み取りだけにする。「新規入力に戻す」で戻る。修正できるのは予定数量・開始時刻・備考だけ。
- 登録の確認の既定は「はい」、削除の確認の既定は「いいえ」。欄ごとの誤りは欄の近くに出し、入力済みの内容は消さない。重複のときは、既存の番号を示す。
- 登録・修正のあとは、表示日がその予定の日になり、その行が選ばれる。削除のあとは、入力欄が新規入力に戻る。実績（伝票）があると、削除は拒否される。
- 一般の利用者も、登録・修正・削除ができる（NFR8.35。ログインは必要）。
- 予定数量は文字のまま扱い、number に変換しない。`dangerouslySetInnerHTML` は使っていない。

## テスト

- u4 は 251 件（すべて成功）: サーバー側 216 件（表と 10 進の部品・ストア・検査・サービス・参照・見張りと起動の確認・API・同時の登録・記録・禁止の規則）、画面 31 件（`tests/u4/web/`。Testing Library）、時間のテスト 4 件（`tests/u4/timing/`）。実行は `npx vitest run tests/u4`。
- `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）が通る。全体 914 件成功。カバレッジ: 全体の行 98.12%（下限 80%）、`src/server/plan/` 行 100%、`src/web/plan/` 行 99.08%。
- `npm audit`: 指摘 0 件。
- 時間のテスト 4 件は成功（読み出し 200 回・書き込み 100 回の平均、予定 1 万件での 1 日の一覧・日の候補・`getPlans`。NFR9.6〜NFR9.9・NFR7.20）。目標の値は変えていない。
- u2 の時間のテスト 2 件（`tests/u2/timing`）は、`npx vitest run --project timing` では、別プロセスの CPU の影響により落ちる（u3 の報告と同じ既知の件）。`npm run check` では、カバレッジの計測中に飛ばす設計のため、通る。u2 のコード・テストは変えていない。

## 規則とテストの対応表（BR30〜BR36）

| 規則 | 主なテスト |
|---|---|
| BR30.1 一般の利用者も使える（ログインは必要） | `tests/u4/server/api.test.ts`（一般の Session で登録・修正・削除が成功。ログインなしは 401）、画面 `plans.test.tsx` |
| BR30.2 欄ごとの検査 | `validation.test.ts`、`api.test.ts`（400）、画面 `plans.test.tsx`（欄ごとの誤り・入力済みの内容が残る） |
| BR30.3 契約・配合は登録済みのものだけ | `planService.test.ts`（ない契約・ない配合の invalid_input。保存済みの綴りにそろう） |
| BR31.1 採番（MIN・MAX+1。欠番は埋めない） | `planService.test.ts`、`stores.test.ts`（採番の読み出し・実行計画） |
| BR31.2 出荷No 999・枝番 99 の上限 | `planService.test.ts`、`schema.test.ts`（境界の値） |
| BR31.3 確認・採番・保存は 1 つの取引の中 | `planService.test.ts`（`db.inTransaction` が真・途中の失敗で何も残らず番号も使われない）、`concurrency.test.ts`（第 2 の接続での同時の登録） |
| BR32.1 同じ出荷日・契約・配合は重複 | `planService.test.ts`（既存の番号つき）、`stores.test.ts`、`schema.test.ts`（一意の制約）、画面 `plans.test.tsx` |
| BR33.1 修正は予定数量・開始時刻・備考だけ | `planService.test.ts`、`validation.test.ts`、画面 `plans.test.tsx`（読み取りだけの欄） |
| BR33.2 実績があっても修正できる | `planService.test.ts` |
| BR34.1 実績のある予定は削除できない・指示値は一緒に削除 | `planService.test.ts`、`schema.test.ts`（CASCADE）、`api.test.ts`（409）、画面 `plans.test.tsx`（拒否の文・既定は「いいえ」） |
| BR34.2 u3 の削除の見張りへの登録（契約・配合・ビン） | `guard.test.ts`（件数・優先度・取引の中・問い合わせの回数が一定・見張りが失敗すれば削除は失敗） |
| BR34.3 予定の使用状況の口・起動の確認 | `guard.test.ts`（u5 が欠けると止まる。u3 の見張りが欠けると止まる）、`stores.test.ts`（`planKey`・口の足し合わせ） |
| BR35.1 一覧・表示日の既定 | `reference.test.ts`（`today()` の差し替え。今日・最新・空）、`stores.test.ts`、画面 `plans.test.tsx` |
| BR35.2 登録・修正・削除のあとの動き | 画面 `plans.test.tsx`（表示日がその日になり行が選ばれる・削除のあとは新規入力に戻る・表示日の切り替えで新規入力に戻る） |
| BR36.1 下流への参照 | `reference.test.ts`（見つからないキーは結果に含めない・参照は何も変更しない）、`stores.test.ts`（501 件で 2 回ずつ・問い合わせの回数） |
| BR36.2 指示値を入力する操作は作らない | `planService.test.ts`（操作がないこと） |

## 受け入れ基準（AC）とテストの対応

| AC | テスト |
|---|---|
| AC3.1.1〜AC3.1.5 | `planService.test.ts`、`validation.test.ts`、`api.test.ts`、画面 `plans.test.tsx` |
| AC3.1.6 | `reference.test.ts`（C4 の参照）、`schema.test.ts`、`stores.test.ts` |
| AC3.2.1・AC3.2.2・AC3.2.5 | `reference.test.ts`、画面 `plans.test.tsx` |
| AC3.2.3・AC3.2.4 | `planService.test.ts`、`guard.test.ts`、画面 `plans.test.tsx` |

## u1・u3 への追加の一覧

- `src/server/db/schema.ts`（u4 の 2 つの表と索引。`CREATE ... IF NOT EXISTS`）。
- `src/server/db/decimalCodec.ts`（`isPositiveDecimal`・`toFixedDecimalText`）。
- `src/server/logger.ts`（伏せる項目の追加）。
- `src/server/app.ts`（`AppDeps` に `plan?: PlanModule`。渡されたときだけ u4 の操作を登録）・`src/server/main.ts`（`createPlanModule`・`registerPlanGuards`・`verifyPlanPortRegistrations` を起動の手順で呼ぶ。`PlanPortCheckError` を起動の失敗の理由に足した）。
- `eslint.config.js`（`src/server/plan/**` の number への変換の禁止、`src/web/plan/**` の `dangerouslySetInnerHTML` の禁止）。
- `vitest.config.ts`（u4 のテストの入口と、`src/server/plan/**`・`src/web/plan/**` の行 80% の下限。時間のテストの入口。NFR6.5）、`tsconfig.server.json`・`tsconfig.web.json`（`src/server/plan`・`tests/u4` の各フォルダ）。
- `src/web/App.tsx`（`/plans` の経路。`React.lazy`）。`src/web/screens/menuItems.ts` は変更なし（項目と経路は最初からあった）。
- u1 のテスト 2 件の期待を、u4 の表と `/plans` の経路の追加に合わせて直した。
  - `tests/u1/server/database.test.ts`: 表の一覧の期待値に、u4 の 2 つの表（`plans`・`instruction_values`）を足した。
  - `tests/u1/web/authFlow.test.tsx`: `/plans` の経路が実際の画面になったことに合わせて、期待を直した。確かめる内容（メニューの項目・戻り先の検査）は同じ。
- `README.md` は変更なし（バックアップの 1 行は u3 で足した値のまま）。

## 設計からの逸脱

1. `BUILT_IN_UNITS`（`src/server/master/guardCheck.ts`）に `u4` を足していない。u3 のテストが `BUILT_IN_UNITS` が空であることを前提にしているため。代わりに、`main.ts` の `PLAN_UNIT` で、`builtInUnits` オプションが指定されていないときだけ、u4 の見張りを登録する。起動の確認の効果は同じ（u4 の登録が欠けると、u3 の確認で止まる）。
2. `GET /api/plans` の `shipDate` クエリを、OpenAPI のスキーマに宣言せず、手で読んでいる（形を確かめて、誤りは 400）。
3. 制約の重複（UNIQUE 違反）の後に、既存の番号を取引の外で引き直す分岐は、テストで通せていない。フックでの書き込みが、取引ごと巻き戻るため。引き直しで既存の番号が見つからない場合の分岐は、テストで確かめた。

## 実行していないテスト・未確認のこと

- 旧アプリの数値との突き合わせ・取り込みは u8 で行う。
- 伝票の見張り（u5 の `PlanUsageGuard`）の登録は u5 で作る。u4 では、テスト用の見張りで口の動きだけを確かめた。
- ブラウザでの目視（360px の幅での横スクロール・キーボードの流れ）は、この段階では行っていない。画面のテスト（jsdom）で、文字とアイコンの状態の表示・Tab・Enter・矢印・幅に応じた表とカードを確かめた。
- 画面のファイルの大きさ（u1 NFR3.5）のテストは通る（画面は別の塊）。

補足: `src/server/master/index.ts` に、u4 が使う u3 の部品（`writeTransaction`・`runStatement`・`checkDecimal`・`invalidInput` など）の再公開を足した（挙動は変えない）。

## Sources

- `functional-design/functional-spec.md`・`rules.md`・`entities.md`・`traceability.json`、`nfr-requirements/*.md`、`nfr-design/*.md`。
- `inception/contract-design/contract-summary.md`（C0・C1・C3・C4・C7・C8）、`inception/units-generation/unit-of-work.md`、`inception/requirements-analysis/requirements.md`。
- `code-generation/code-generation-plan.md`・`unit-test-instructions.md`、u3 の `code-generation/code-summary.md`（書き方の手本）。
- `team.md`（develop ブランチ、test-after、行 80%、CI なし、Prettier・ESLint）、`project.md`（実データの確認）。
- テストの件数・カバレッジ・`npm audit` は、実行した結果（`npx vitest run tests/u4`、`npm run check`、`npm audit`）。

## Assumptions & Open Questions

- None.

## 実データの確認

テストの値は、架空の値（`C0001`・`テスト施工`・`テスト現場`・`M1` など）だけ。実在の取引先名・単価は入れていない。コミットはしていない。
