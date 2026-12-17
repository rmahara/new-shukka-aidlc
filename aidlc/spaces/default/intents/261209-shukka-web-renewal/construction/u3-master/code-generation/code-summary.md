# u3-master コードの要約

## 作ったもの

マスタ管理（契約・配合・計量ビン・会社名と工場名・合否判定基準と差の桁）の、保存・検査・削除の拒否・下流への参照と、4 つの画面（S-6a 契約・S-6b 配合・S-6c ビン・S-6d 会社名と工場名）。

- サーバー側（`src/server/master/`）: ストア（`contractStore`・`mixStore`・`binStore`・`settingsStore`、固定の SQL とプレースホルダー）、検査（`validateMasterInput`・`validateMixLines`・`fieldChecks`）、反映（`reflectInput`・`reflectService`。u2 の `reflectMixUnitQuantities` を呼ぶ）、サービス（`contractService`・`mixService`・`binService`・`settingsService`。1 つの取引の中で、対象の確認 → 業務の検査 → 使用中の確認 → 保存）、削除の見張り（`deletionGuard`・`guardCheck`）、参照（`reference`。C3）、記録（`operationLog`）、経路（`routes`・`mixRoutes`・`schemas`・`routeSupport`。C8 の 19 操作）、公開の入口（`index.ts`）。
- 10 進の部品: `src/server/db/decimalCodec.ts`（`normalizeDecimalText`・`decimalEquals`。number を通さない）。表 6 つと索引は `src/server/db/schema.ts`。
- 画面側（`src/web/master/`）:
  - 画面: `ContractsScreen`（S-6a）・`MixesScreen`（S-6b）・`BinsScreen`（S-6c）・`CompanyScreen`（S-6d）。経路は `React.lazy` で分け、最初の塊に含まれない。
  - 共通の部品: `useMasterScreen.ts`（権限・メッセージ欄・API 呼び出し・一覧の 3 つの状態・移動の前の確認）、`useMasterEditor.ts`（契約・ビンの登録・修正・削除の流れ）、`useMixEditor.ts` と `mixState.ts`（配合の入力の状態。「未反映」の状態の遷移を `useReducer` で持つ）、`mixRules.ts`（配合の検査・送る本文・反映の確認の文）、`MasterTable`・`ActionBar`・`EditorForm`・`EditorDialogs`・`MixLinesTable`・`fields.tsx`、`clientChecks.ts`（送る前の欄ごとの誤り）、`decimalText.ts`（10 進を文字のまま比べる）、`api.ts`（API の呼び出しを集めたもの）、`types.ts`、`master.css`。
  - u1 の共通の枠（ScreenFrame・ListStates・FieldError・ConfirmDialog・EnterNavigation・SubmitGuard・useRowSelection・StatusMessage・useLeaveWarning）を使った。新しい部品ライブラリは入れていない。
- 画面の経路: `/masters/contracts`・`/masters/mixes`・`/masters/bins`・`/settings/company`（メニューの項目と経路は u1 の `menuItems.ts` に最初からあった値のまま。変更なし）。

## 画面の主な動き

- 一覧の 3 つの状態（読み込み中・0 件・失敗と再読み込み）。行の選択（クリック・矢印キー）で入力欄に出し、識別子（契約コード・配合番号・ビン番号）は変更できない状態にする。「新規入力に戻す」で戻る。
- 登録の確認の既定は「はい」、削除の確認の既定は「いいえ」。欄ごとの誤りは、送る前（必須・形・文字数）と、サーバーの応答（重複など）の両方を、欄の近くに出す。入力済みの内容は消さない。
- 一般の利用者には、登録・変更・削除・反映のボタンを押せない状態で出し、入力欄は読み取り専用にする。
- 配合: 比率・単位量を変えると「未反映」になり、「配合表単位量に反映」の成功で「反映済み」に戻る。未反映のままの「登録」は、確認の前に「配合表単位量に反映してから登録してください。」で止める（サーバーも BR12.4 で止める）。反映で変わる行（表示中の配合表単位量とも、入力した単位量とも違う行）は、先頭 3 行（超えるときは「など」）を示して確認する。比率の合計が 100 でない誤り（欄名 `category N`）は、その区分に出す。
- ビン: 小数桁を減らす修正では、使用状況を読み、配合表または動荷重で使われていれば、確認の頭に警告を足し、既定を「いいえ」にする。
- 10 進の値（比率・単位量・配合表単位量・容積割増・細骨材率・基準）は文字のまま扱い、number に変換しない。整数の項目（ビン番号・区分・小数桁・呼び強度・スランプ・粗骨材の最大寸法）だけ、形を確かめてから整数にして送る。`dangerouslySetInnerHTML` は使っていない。

## 本文の上限の値の決定・Zod の issues の扱い

- マスタの書き込みと反映の本文の上限は 64KB（`MASTER_BODY_LIMIT_BYTES`。u1 の `BODY_LIMIT_BYTES` 1MB より小さい値だけ使う）。ビン別の行は 13 件以内。
- 本文のスキーマ（Zod）の誤りは、u1 の共通の処理で、欄名つきの固定の文になる（値は出ない）。旧システムの文・ビン番号つきの欄名が要る誤りは、サービスの業務の検査で `invalid_input` の欄ごとの誤りとして集める。

## テスト

- u3 は 368 件（すべて成功）: サーバー側 297 件（表と DecimalCodec・ストア・検査・サービス・見張りと参照・API・API の安全・禁止の規則 14 件）、画面 66 件（`tests/u3/web/`。Testing Library）、時間のテスト 5 件（`tests/u3/timing/`）。実行は `npx vitest run tests/u3`（時間のテストは含まない）と `npx vitest run --project timing tests/u3/timing`。
- `npm run check`（型・ESLint・Prettier・ビルド・Vitest とカバレッジ）が通る。全体 664 件成功・7 件はカバレッジ計測中に飛ばす時間のテスト。カバレッジ: 全体の行 97.74%（下限 80%）、`src/server/master/` 行 99.69%、`src/web/master/` 行 97.86%。
- `npm audit`: 指摘 0 件。
- 時間のテスト（`timing` の実行）: 読み出し 200 回・書き込み 100 回（契約・配合）・反映 100 回の平均、契約 1,000 件と配合 1,000 件の一覧が、いずれも目標内（NFR9.2・NFR9.4・NFR9.5・NFR7.12）。目標の値は変えていない。

## 規則とテストの対応表（BR10〜BR16）

| 規則 | 主なテスト |
|---|---|
| BR10.1 管理者だけが変更 | `tests/u3/server/apiSecurity.test.ts`（一般の Session で全書き込みが 403・データ不変）、`contractService.test.ts`、画面 `contracts.test.tsx`・`mixes.test.tsx`・`bins.test.tsx`・`company.test.tsx`（ボタンが押せない） |
| BR10.2 重複は大文字小文字を同一視 | `contractService.test.ts`、`binService.test.ts`、`stores.test.ts`、`schema.test.ts` |
| BR10.3 誤りは欄ごとにすべて集める | `validation.test.ts`、画面（欄ごとの誤りの表示） |
| BR10.4 識別子は変えられない | `contractService.test.ts`、`mixService.test.ts`、画面（行を選ぶと識別子が変更不可） |
| BR10.5 全部成功か何も変えない | `contractService.test.ts`、`mixService.test.ts`（途中の失敗で何も残らない） |
| BR10.6 一覧の並び | `stores.test.ts`、`binService.test.ts` |
| BR11.1 契約の検査 | `contractService.test.ts`、`validation.test.ts` |
| BR11.2 使用中の契約の削除の拒否 | `contractService.test.ts`、`guard.test.ts`、画面 `contracts.test.tsx` |
| BR12.1 配合の検査 | `mixService.test.ts`、`validation.test.ts`、画面 `mixes.test.tsx` |
| BR12.2 使用を外したビンの行を消す | `mixService.test.ts` |
| BR12.3 使用中の配合の削除の拒否 | `mixService.test.ts`、画面 `mixes.test.tsx` |
| BR12.4 反映していない配合の拒否 | `mixService.test.ts`（一致・不一致・保存済みと同じ入力）、画面 `mixes.test.tsx`（未反映の登録を止める） |
| BR12.5 出荷実績がある配合の配合表単位量を空欄にできない | `mixService.test.ts` |
| BR13.1 配合表単位量への反映 | `mixService.test.ts`、`apiSecurity.test.ts`、画面 `mixes.test.tsx`、`tests/u3/timing/performance.test.ts` |
| BR13.2 ビン別の値の検査 | `validation.test.ts`、画面 `mixes.test.tsx` |
| BR14.1 ビンの検査 | `binService.test.ts`、`validation.test.ts`、画面 `bins.test.tsx` |
| BR14.2 ビン記号・ビン番号の重複 | `binService.test.ts`、`stores.test.ts`、画面 `bins.test.tsx` |
| BR14.3 区分ごとの上限 | `binService.test.ts` |
| BR14.4 使用中のビンの削除の拒否 | `binService.test.ts`、画面 `bins.test.tsx` |
| BR14.5 小数桁を減らす警告 | `binService.test.ts`、画面 `bins.test.tsx`（確認の頭に警告・既定は「いいえ」） |
| BR14.6 使用を外したビンの扱い | `mixService.test.ts` |
| BR15.1・BR15.2 会社名・工場名 | `settingsReference.test.ts`、`validation.test.ts`、画面 `company.test.tsx` |
| BR15.3 基準・差の桁の保存 | `settingsReference.test.ts`、`validation.test.ts` |
| BR15.4 未設定のときの既定（すべて 0・差の桁 0） | `settingsReference.test.ts` |
| BR16.1 下流への参照 | `settingsReference.test.ts`（`getMixesAndContracts` は問い合わせ 3 回を含む）、`stores.test.ts` |
| BR16.2 使用状況の答え | `guard.test.ts` |
| BR16.3 起動時の見張りの確認 | `guard.test.ts` |

## 受け入れ基準（AC）とテストの対応

| AC | テスト |
|---|---|
| AC1.2.1〜AC1.2.3・AC1.2.5 | `apiSecurity.test.ts`、画面の一般の利用者のテスト（4 画面） |
| AC1.2.4 | 対象外（u1 へ受け渡し済み） |
| AC2.1.1〜AC2.1.5 | `contractService.test.ts`、`api.test.ts`、画面 `contracts.test.tsx` |
| AC2.2.1〜AC2.2.6 | `mixService.test.ts`、`guard.test.ts`、画面 `mixes.test.tsx` |
| AC2.3.1〜AC2.3.5 | `binService.test.ts`、画面 `bins.test.tsx` |
| AC2.4.1〜AC2.4.4 | `settingsReference.test.ts`、画面 `company.test.tsx`（AC2.4.2・AC2.4.4 の印字は u7 で確かめる） |

## u1 への追加の一覧

- `src/server/db/schema.ts`（u3 の 6 つの表と索引。`CREATE ... IF NOT EXISTS`）。
- `src/server/http/routeDef.ts`（省略できる `bodyLimit`）。
- `src/server/logger.ts`（伏せる項目の追加）。
- `src/server/app.ts`・`src/server/main.ts`（経路の登録と、見張りの確認。起動の手順の最後）。
- `eslint.config.js`（`src/server/master/**`・`src/server/db/decimalCodec.ts` の number への変換の禁止、`src/web/master/**` の `dangerouslySetInnerHTML` の禁止）。
- `vitest.config.ts`（u3 のテストの入口と、u3 単独の行 80% の下限。`src/server/master/**`・`src/web/master/**`。NFR6.4）、`tsconfig.server.json`・`tsconfig.web.json`（`tests/u3` の各フォルダ）、`README.md`（データベースのファイルのバックアップ 1 行）。
- `src/web/App.tsx`（4 画面の経路。`React.lazy`）。`src/web/screens/menuItems.ts` は変更なし（項目と経路は最初からあった）。
- `src/web/api/client.ts`（`requestResult` のメソッドに `PUT`・`DELETE` を足した）。
- u1 のテスト: `tests/u1/web/authFlow.test.tsx` の 1 件（Tab と Enter で先頭の項目を開く）。先頭の項目が、まだない画面（見つからない画面）から契約マスタの画面になったので、契約の一覧の読み出しに空の一覧を返し、開いた画面の名前（契約マスタ）を確かめる形に直した。確かめる内容（キーボードだけで開ける・メニューへ戻れる）は同じ。`tests/u1/server/database.test.ts` は、表が 7 つになったことに合わせて直した（次の「設計との違い」の 1）。

## 設計との違い（前の担当の報告にある 4 点と、画面の段階の点）

1. u1 の database テストを、表が 7 つ（u1 の 1 + u3 の 6）になったことに合わせて直した（表の一覧の期待値のみ）。
2. 保存の想定外の失敗を記録に残すときの `err` の message は固定の文になる（元の例外の `message` を引き継がない。SQL・値が記録に出ないため。NFR8.30・NFR8.33）。
3. `BUILT_IN_UNITS` は、いまは空。u4・u6 を作るときに、見張りの登録者の名前を足す（足りないと起動が止まる。BR16.3）。
4. 経路の値（`/api/bins/:binNumber` のビン番号）は、1 桁ずつ整数にしている（`parseBinNumber`。number への変換を文字列の整数の形に限る）。
5. 画面の段階: 送る前の欄ごとの検査（`clientChecks.ts`）は、必須・形・文字数だけにした。最終の判断はサーバー側（旧システムの文）に任せ、サーバーの欄ごとの誤りも、同じ欄の近くに出す。
6. 画面の段階: S-6b の画面の案にあった「単位量は先頭のビンだけ」は、`functional-spec.md` の Q1（A）のとおり、使用中のすべてのビンで入力できる形にした。
7. 画面の段階: マスタ 4 画面の入力欄は、一般の利用者には読み取り専用（選択・チェックは押せない状態）で出す。ボタンだけでなく、入力も変えられない。
8. 画面の段階: 反映で変わる行の確認は、「表示中の配合表単位量とも、入力した単位量とも違う行」だけを数える（旧システムの動きに合わせた）。
9. 画面の段階: 画面の API 呼び出しの失敗（401）は、u1 の `reportResult` でログイン画面へ移る。

## 実行していないテスト・未確認のこと

- 旧アプリの数値との突き合わせ・取り込みは u8 で行う。
- 出荷予定・出荷実績・動荷重の見張りの登録は、u4・u6 で作る。u3 では、テスト用の見張りで口の動きだけを確かめた。
- ブラウザでの目視（360px の幅での横スクロール・キーボードの流れ）は、この段階では行っていない。画面のテスト（jsdom）で、文字とアイコンの状態の表示・Tab・Enter・矢印を確かめた。
- 画面のファイルの大きさ（u1 NFR3.5）のテストは通る（4 画面とも別の塊）。
- u2 の時間のテスト（`tests/u2/timing`）は、この環境の `npx vitest run --project timing` で失敗する（次の節）。

## u2 の時間のテストの調査

- `npm run check` では、時間のテストはカバレッジ計測中に飛ばす設計のため、失敗は再現しない（通る）。
- `npx vitest run --project timing` では再現する。1 伝票 20 ミリ秒の目標に対して、1 回目は平均 39.4 ミリ秒（36 伝票の合計は 1.19 秒）、別のプロセスを止めたあとの 2 回目は平均 27.6 ミリ秒（36 伝票の合計は目標内）。u2 のコード・テストは変えていない。計測の最中に、別の作業フォルダの作業が起動した `python3 -` のプロセス（CPU を使い続けている）が動いており、その影響を受けている可能性が高い。u2 の完了時の実測は 1 伝票が約 16.5 ミリ秒だった。目標の値は下げていない。u3 の時間のテストは、同じ状態でも通る。

## 実データの確認

テストの値は、架空の値（`C0001`・`テスト施工`・`テスト現場`・`S1` など）だけ。実在の取引先名・単価は入れていない。コミットはしていない。
