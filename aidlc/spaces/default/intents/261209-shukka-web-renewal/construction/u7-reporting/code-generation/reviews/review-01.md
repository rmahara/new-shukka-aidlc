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
| N1 | Minor | src/server/report/operationLog.ts の遅い帳票の warn 記録（SLOW_REPORT_MS）／traceability.json の NFR8.66 | 5 秒超の warn 記録の分岐にテストがない。traceability.json は N/A としているが、`hooks.now` で時計を差し替えられるので、専用のテストは書ける。N/A の理由が実際の制約になっていない。 | `hooks.now` を進めるテストを 1 件足して NFR8.66 を OK にする。足さないなら、N/A の理由を「未実施」と正直に書き直す。 |
| N2 | Minor | src/server/report/slipSheet.ts の batchValues（`backward.perBatch.find(...)?.perBin ?? []`） | u2 の逆算がバッチの結果を返さなかったときに、`?? []` で空の値にして帳票を作ってしまう。u6 のレビューで出た「失敗を空に変えて隠す」型。実害は低い（u2 は入力のバッチごとに必ず返す）が、sources.ts の `take` と方針がそろっていない。 | 見つからなければ ReportStageError('backward') を投げる。または、u2 が必ず返す前提をコメントとテストで固定する。 |
| N3 | Minor | src/server/report/rows.ts の labelOf・functional-spec のバッチ行の見出し | バッチ行の見出しを 1 バッチ目だけに出し、2 バッチ目以降とページ先頭を空にしている。旧システムはページの先頭でも見出しを出すので、ブロックがページをまたぐと、続きのページの行に見出しが出ない。コード要約に近似として書いてあり、数値・行・ページ分けは変わらない。 | 近似として許容する。ブラウザの手の確認（NFR3.12）で、ページをまたぐ場合の読みやすさを見る。 |
| N4 | Minor | src/web/report/DeliveryNoteScreen.tsx の useNote | 同じ画面を開いたまま伝票のキー（クエリ）だけが変わると、effect は再読み込みするが状態を「作成中」に戻さないので、前の納入書が新しい読み込みが終わるまで表示されたままになる。S-3 の「納入書」ボタンは、画面を開き直す経路で、通常は起きない。 | キーが変わったとき、状態を creating に戻す。または、起きないことをコメントに残す。 |

### 確認した内容（指摘なしの観点）

- 実行: `npx vitest run tests/u7` は 14 ファイル・214 件すべて成功。`npx eslint src/server/report src/web/report tests/u7` と `npx tsc -p tsconfig.server.json --noEmit` は出力なし（成功）。
- (1)(2) 旧システムとの一致。
  - 計算式 22 行は TanniryoCalc.Inji.cs の KEISAN_SHIKI と一字一句同じ。ヘッダー 12 項目の名前・行・左右の位置・時刻の区切り 2 空白は TanniryoPrint.cs の GetHeaderKomoku と一致。
  - 警告 3 種の文面と順序（入りきらない・未使用・マスタにない。各種内はビン番号順）は MakeKeikoku と一致。未使用で区分が 1〜6 でないときの空白 1 つの差は、rules.md が決めた文面。
  - ページ分け: DEFAULT_LAYOUT は旧システムの定数（A4 827×1169、余白 40/35、タイトル 36、ヘッダー 4×16、隙間 6、見出し 30）から 1710/11340 を再計算して一致。行の高さ 13.5、縮小の下限 0.8、計算式の高さ（14＋11×11）と隙間 8、ブロック単位で送る処理（MakeGyoIchi）も一致。
  - layout.fit の 2 方式は、1 手ずつ Math.fround で丸める再現と整数比較が分かれて実装され、全件一致のテストがある。
  - 納入書の配合表は 13 列固定で、配合の行だけから作る。動荷重だけのビンは足していない。
- (3) 数値の扱い。
  - 数値の計算は、ビンごとの合計の足し算（sumDecimals）と丸めない値の表示用の丸め（roundFixed）の 2 つだけ。
  - server/report に Number・parseFloat・単項 + はない（eslint の禁止の規則と、その規則自体のテストがある）。
  - 10 進の複製の設定は u2 と同じ（精度 28・四捨五入）。テストで一致を確かめている。
  - 手計算の期待値（337×1.015=342.055→342→684→336.9、桁 5 の 1.000005→1.00001）は、実装の写しではなく u2 の既存テストとも別に計算されている。
  - 小数桁 4 のビンは、桁の決まり（format は 4 以下、round は 5 以下）に収まっている。
- (4) 読み取りの取引は `db.transaction(work)()`。u2 の呼び出しは取引の外。問い合わせの回数・上限・書き込みなしのテストがある。
- (5) SQL を書かない。例外は固定文で cause を持たない。ログは値を出さない。REDACT_PATHS の追加は 7＋6＝13 個。
- (6) S-5 の 8 状態と S-5a の 5 状態は、機能設計の状態表のとおり。件数の上限の誤りは出荷日の開始の欄の誤りとして出す。初期値の読み込みの失敗は既定値で隠さない。最後の欄の Enter は「プレビュー」へ移る。印刷は A4 縦・A5 横で、全ページを描いてから呼ぶ。不合格は文字と太字で示す。u5 の `deliveryNoteTarget` と受ける側の `readTarget` は一致。
- (8)(10) 追跡文書の target は、対応するテストの内容と整合している。N/A は 4 件（NFR3.12・NFR7.43・NFR2.14・NFR6.8）で、理由を書いてある（NFR8.66 は N1 で指摘）。変更した既存テストは tests/u5/web/slips.test.tsx と support.tsx（slipFake の最小の応答）だけ。
- (9) テストの値は架空の値だけで、legacy-shukka のサンプルの実値の写しは見当たらない。

### Validation Tool Results

| Tool | Result | Interpretation |
| --- | --- | --- |
| npx vitest run tests/u7 | PASS（214 件） | 時間のテスト 10 件は別の project（`--project timing`）で、この指定には含まれない。code-summary.md に書いてある。 |
| npx eslint src/server/report src/web/report tests/u7 | PASS | 禁止の規則の違反なし。 |
| npx tsc -p tsconfig.server.json --noEmit | PASS | 型の誤りなし。 |

### Summary

Blocking は 0 件、Minor は 4 件。規則 BR60〜BR66 と AC6.1.1〜AC6.2.5 は、実装とテストで満たされ、旧システムの文面・定数・ページ分けとも一致する。u7 が数値を計算しない原則も守られている。

### Findings

| ID | Severity | Location | Finding | Required action | Status |
|---|---|---|---|---|---|
| - | - | - | No findings | No action required | Resolved |
