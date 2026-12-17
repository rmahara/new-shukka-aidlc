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
| N1 | Major | src/web/batch/useBatchEditor.ts（選択なしの状態）・src/web/batch/BatchesScreen.tsx・tests/u6/web/batches.test.tsx（「動荷重が 0 件でも伝票があれば…登録できる」「その日の最後のバッチを削除すると、入力欄は空（新規入力）になる」）。traceability.json の AC5.2.4 | AC5.2.4 は「バッチが 1 件もない日は、入力欄は空で、見るだけの状態」、機能設計 functional-spec.md の画面状態の表も「空で、見るだけ」、旧システムの ClearBatch も伝票の欄・バッチ数・当日累計バッチ数を使えなくする。実装には「見るだけ」の状態がなく、選択がなければ常に新規入力（伝票の欄は有効、登録ボタンも有効）になる。テストは逆の振る舞い（`input-slipId` が enabled、`action-submit` が enabled）を確かめていて、traceability.json は AC5.2.4 を OK としている。AC5.2.2 も、設計は「新規入力に戻す」を押したときに案内を出すとしているが、実装は伝票がない日に案内を常時表示する（こちらは軽微な違い）。 | 「見るだけ」の扱いを決めて合わせる。A) 設計どおり、バッチがない日と読み込み失敗のときは入力欄を使えなくし、「新規入力に戻す」を押したときに新規入力にする（伝票がない日は、そのとき案内を出す）。B) 今の振る舞いを採るなら、AC5.2.4 と functional-spec.md の状態表を「空の新規入力」に改め、承認を得る。どちらでも、AC5.2.4 のテストの期待値を合わせて直す。 |
| N2 | Minor | tests/u6/server/startup.test.ts >「既定の一覧で…（DYNAMIC_LOAD_UNIT の足し忘れの検出）」。src/server/main.ts の builtInUnits の既定 | 起動の確認は `builtInUnits` に `DYNAMIC_LOAD_UNIT` が入っているときだけ効く。テストの題は「DYNAMIC_LOAD_UNIT の足し忘れの検出」と言うが、中身は `registerBatchGuards` が呼ばれていることを確かめている。`DYNAMIC_LOAD_UNIT` だけを落としても、どのテストも落ちない（見張りは登録されるので、起動は成功したまま）。`registerBatchGuards` を落とした場合は、registrants と in_use のテストで検出できる。BUILT_IN_UNITS は空のまま。 | テストの題を実際の中身（見張りが登録される）に直す。足し忘れの検出まで確かめたいなら、既定の builtInUnits に `DYNAMIC_LOAD_UNIT` が含まれることを確かめるテストを足す。 |
| N3 | Minor | src/server/batch/lineContext.ts > readLineContext | ビンの読み出しが失敗すると `?? []` で空のビンの一覧にして続けるため、利用者には「ビン番号 N は計量ビンマスタにありません」という誤った検査結果が出る（読み出しの失敗が隠れる）。 | 読み出しの失敗は、検査の誤りにせず、想定外の失敗として投げる（または、失敗の Result を返す）。 |
| N4 | Minor | src/web/batch/BatchesScreen.tsx > Dialogs（登録の確認の文） | 旧システムの確認は「出荷No…の伝票No…に バッチ数 N（当日累計 M）を追加します。よろしいですか？」だが、新規の確認は「動荷重を追加します。よろしいですか？」だけで、どの伝票・番号を登録するか分からない（修正は「バッチ数 N を更新します」）。既定の「はい」は旧システムに合っている。 | 新規・修正とも、旧システムの文（伝票の表記・バッチ数・当日累計バッチ数入り）に合わせる。 |

### 確認した内容（指摘なし）

- 実行結果: `npx vitest run tests/u6` は 14 ファイル 272 件が通った。`npx eslint src/server/batch src/web/batch tests/u6` と `npx tsc -p tsconfig.server.json --noEmit` は出力なし（エラーなし）。
- 規則 BR50〜BR55: バッチ単位の検査、伝票の確認、重複の検査と保存が 1 つの取引の中にあり、重複の順序（バッチ数 → 当日累計バッチ数）と「番号を変えていない修正は調べない」が旧システム（CheckBatchBangou）と一致する。修正は `UPDATE` ＋明細の入れ替えで、`batch_lines` の CASCADE を踏まない。削除は制限なし。表面水率は区分 4・5（骨材）だけ。
- 取引・制約: 取引の外の一意違反は field なしの duplicate、外部キー違反は conflict。フックによる途中失敗・入れ子・第 2 の接続の SQLITE_BUSY のテストがあり、何も残らないことまで確かめている。
- 見張り: u3 の `Bin`（明細の行数）と u5 の `SlipUsagePort`（バッチ数）の登録が実際に動き、in_use になる。`builtInUnits` 指定時は登録をテストに任せ、未指定時は登録して確認する作りも妥当。
- C6: `SlipKey[]` を受け、不正なキーは捨て、重複を除き、500 件ずつ、バッチ 1 回・明細 1 回。SQL は固定の文とプレースホルダーだけで連結なし。
- セキュリティ: `Number(`・`parseInt` の禁止の規則がサーバー側にあり、テストで確かめている。ログは操作・キー・結果・時間だけで、値の項目と `lines` が伏せ字の対象に入っている。上限（13 行・32 文字・64KB）あり。10 進は文字のまま。
- 追跡文書: source-manifest.json は src/server/batch・src/web/batch・tests/u6 の全ファイルを含み、存在しないパスはない。traceability.json の AC の対応先は、AC5.2.4 の内容（N1）を除き、妥当。
- 実データ・new-shukka 参照の混入なし。既存テストの変更は、表の一覧（database.test.ts）ほか、期待の値だけに見える（git に履歴がなく差分では確認できなかったため、検索による確認）。

### Summary

規則・取引・見張り・C6・ログの安全性は実装とテストで確かめられ、Blocking はない。Major は 1 件（N1: AC5.2.4「見るだけ」と実装・テストが食い違う）で、READY の範囲（Major 2 件以下）だが、承認の前に N1 の扱いを決めてほしい。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
