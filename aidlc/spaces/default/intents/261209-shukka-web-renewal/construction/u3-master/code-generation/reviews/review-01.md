## Review

**Verdict:** READY
**Verdict Dictated:** no
**Reviewer:** aidlc-architecture-reviewer-agent
**Iteration:** 1

### Prior findings

なし（初回）。

### New findings

| ID | 重大度 | 場所 | 内容 | 直し方 |
|---|---|---|---|---|
| N-1 | Major | src/web/master/BinsScreen.tsx > `formToBin`・`checkBin`・`makeConfig`（`Number.parseInt(form.binNumber, 10)` ほか）。入力欄は src/web/master/fields.tsx の `type="text"` | ビン番号・小数桁の欄は文字の入力で、`checkBin` は「空でないか」しか見ない。そのまま `Number.parseInt` に渡すので、`1.5`・`2abc`・`1e1` が黙って 1・2・1 になり、サーバーには正しい整数として届く。小数桁が `0.5` → 0 のように、入力と違う値が検査を通って保存される。使われているビンの小数桁は配合表単位量の丸めに効くので、気づかれにくい。同じ文字から整数への変換は clientChecks.ts の `optionalInteger` では桁数の正規表現で守られており、ここだけ抜けている。画面のテスト（bins.test.tsx）に、整数でない入力のケースもない | `checkBin` に、ビン番号・材料区分・小数桁が `^\d{1,2}$` の形であることの検査を足し、形が合わないときは欄の誤りを出して送らない（または `optionalInteger` を使う）。整数でない入力のテストを bins.test.tsx に足す |
| N-2 | Major | aidlc/spaces/default/intents/261209-shukka-web-renewal/construction/u3-master/code-generation/traceability.json > coverage の AC1.2.5（target: tests/u3/server/settingsReference.test.ts） | 対象のテストは `settingsReference.test.ts`だが、そのファイルには一般の利用者の権限を確かめる項目が 1 つもない（会社名・基準の保存と参照だけ）。AC1.2.5（一般の利用者は合否判定基準・差の桁の欄が見るだけ）を実際に確かめているのは、`apiSecurity.test.ts`（一般の Session で `PUT /api/settings/report-criteria` が 403・データ不変）と `company.test.tsx` 側のはずで、code-summary.md の対応表は後者を挙げている。traceability と summary が食い違い、機械の対応表のほうが名前だけ一致した形になっている。あわせて NFR8.31 の target が `npm` だけで、ファイルでも検証の手順でもない | AC1.2.5 の target を `apiSecurity.test.ts`（と一般の利用者の画面テスト）に直す。NFR8.31 の target は「`npm audit` の実行結果（code-summary.md）」のように、確かめた方法が読める形にする |
| N-3 | Minor | src/server/master/guardCheck.ts > `BUILT_IN_UNITS = []`、`EXPECTED_REGISTRANTS` | 報告済みの逸脱（3）。u4・u6 が未着手の間は、契約・配合の削除は件数 0 で通る（出荷の表がまだないので実害はない）。ただし、u4・u6 を作る人が `BUILT_IN_UNITS` に足し忘れると、見張りを登録しないまま起動が通り、BR16.3 の確認が働かない。この手の「足し忘れ」を防ぐ仕組みが手作業の定数 1 か所だけである | u4・u6 の Code Generation の計画に「`BUILT_IN_UNITS` に自ユニットを足す」を受け入れ条件として書き残す。許容できる逸脱 |
| N-4 | Minor | src/server/master/routes.ts > `registerBinRoutes`（約 55 行）、`registerContractRoutes`（約 52 行）、`registerSettingsRoutes`（約 55 行） | 報告済みの逸脱（経路の登録関数が 50 行超）。中身は同じ形の `registerRoute` の宣言の並びで、分岐はない。読みにくさは小さい | 許容。直すなら 1 操作ずつの宣言を小さな関数に分ける（必須ではない） |
| N-5 | Minor | src/server/master/operationLog.ts > `safeError`、src/server/master/storeError.ts > `StoreError` | 報告済みの逸脱（2）。想定外の失敗は `err.message` が固定文になり、`code`（`SQLITE_CONSTRAINT_TRIGGER` など）だけが残る。apiSecurity.test.ts が、トリガーに仕込んだ秘密の値が記録に出ないことと、`code`・固定文が出ることを確かめている。値が漏れない目的を満たしており許容できる。ただし原因の調査には `code` と操作名・キーしか手がかりがない | 許容。運用で足りなければ、`StoreError` に SQLite の拡張コードの説明の固定表を足す程度に留める |
| N-6 | Minor | src/server/master/routeSupport.ts > `parseBinNumber` | 報告済みの逸脱（4）。1 桁ずつ整数にする書き方は、`number` への変換関数を使わない禁止の規則（eslint の no-restricted-syntax）に合わせたもの。`/^[0-9]{1,2}$/` と 1〜13 の範囲で守られており、`01` のような形も 1 として通る点だけ、宛先の正規形（`1`）と違う | 許容。`01` を 404 にしたければ先頭 0 を弾く（任意） |

### 観点ごとの確認結果

- 規則とテスト（観点 1）: BR10.1 は `apiSecurity.test.ts` が全書き込み 12 操作を一般・未ログイン・管理者で検査し、403 のときに DB 全体の内容が変わらないことまで確かめている。BR10.2（大文字小文字）は、契約・配合・ビン記号とも `c0001` / `s1` で重複を確かめ、表の列にも `COLLATE NOCASE` がある。BR12.4 は不一致・空欄・保存済みと同じ入力の 3 通りがあり、取引の中でビンのマスタを読み直して反映をやり直す作りも確認した（`writeTransaction` は `BEGIN IMMEDIATE`）。BR12.5 は `#blankedRecordedLine` が出荷実績の件数を見て止める。BR16.3・BR14.5 も対応するテストがある。名前だけの一致は N-2 の 1 件だけ。
- セキュリティ（観点 2）: 書き込みは全部 `required-admin`。SQL は固定の文とプレースホルダーだけで、`IN (...)` も `?` の個数だけを連結する。本文は 64KB の上限。記録は操作名・キー・結果・時間だけで、秘密の値が出ないことを、失敗の記録を含めて確かめるテストがある。`dangerouslySetInnerHTML`・`innerHTML` は src/web/master にない。
- 10 進（観点 3）: サーバー側に `Number(`・`parseFloat`・単項 `+` はなく、eslint の規則とそのテスト（lintRules.test.ts）で守られている。比較は decimal.js（`decimalEquals`）で、`337` と `337.0` を同じ扱いにする。画面側の `decimalText.ts` も文字のまま。整数の項目の変換だけが N-1 の問題。
- 削除の見張り（観点 4）: 優先順位は 動荷重 > 出荷実績 > 出荷予定 > 配合表 で、先頭の種類から文を作る。使用を外したビンの行も配合表として数える。契約・配合・ビンの削除はいずれも、確認と削除が同じ取引。
- 実データ（観点 6）: テストの値は `C0001`・`テスト施工`・`S1` などの架空の値。`legacy-shukka`・`new-shukka` への参照は src/server/master・src/web/master にない。
- 実行はしていない（依頼の指示どおり）。件数・カバレッジは code-summary.md の記載を信用しておらず、確かめていない。

### Summary

規則・セキュリティ・10 進の扱い・削除の見張りは、設計どおりに実装され、テストも実際にその規則を確かめている。報告済みの 4 つの逸脱はいずれも許容できる。直すべきは、ビン画面の整数欄が黙って切り捨てられる点（N-1）と、traceability の対応先が実態とずれている点（N-2）で、どちらも Blocking ではないので READY とする。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
