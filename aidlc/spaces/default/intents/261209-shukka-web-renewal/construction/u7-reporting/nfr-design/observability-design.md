# 観測のしやすさの設計 — u7-reporting

元になった資料: `nfr-requirements/observability-requirements.md`（NFR8.64〜NFR8.66・NFR5.7）、`security-requirements.md`（NFR8.63）、`security-design.md` §5、`performance-requirements.md`（NFR9.20〜NFR9.22）、`tech-stack-decisions.md`（T53）、u1・u3〜u6 の `observability-design.md`、実装（`src/server/batch/operationLog.ts`・`src/server/master/operationLog.ts`・`src/server/batch/routes.ts`・`src/server/logger.ts`・`src/server/http/errors.ts`）。

u3〜u6 は、読み出しの操作を記録しない決まり。u7 の帳票の作成は、10 秒の目標（NFR9）を持つ重い読み出しなので、例外として、作成ごとに記録を 1 行出す。出すのは、操作・条件の範囲・結果・件数・時間・段階の名前だけで、帳票の値は出さない。

## 1. 作成の記録（NFR8.64）

`withReportLog`（`src/server/report/operationLog.ts`）が、2 つの GET の 1 回ごとに、1 行を出す。u6 の `withOperationLog` は、操作の名前の型（`BatchOperation`）と event（`batch.write`）が u6 専用で、`work` が `Result` だけを返す作りなので、u7 は同じ考え方の部品を u7 に置く（`safeError` は u3 の入口から使う）。

**呼び出しの形**: `withReportLog(logger, clock, operation, key, work)`。`work` は、`ReportOutcome<T>`（`result: Result<T>`・`measure: ReportMeasure`）を返す。`clock` は、`ReportModule.now`（`performance.now` の既定。テストで差し替える）。`withReportLog` は、`Result.value`（帳票の中身）を、記録の呼び出しに渡さない（`measure` と `result` の種類だけを読む）。応答には、`result` をそのまま返す。

**項目**（名前は u3〜u6 と同じ `event`・`operation`・`key`・`result`・`durationMs` にそろえ、u7 で足すのは値でなく件数・時間・段階の名前だけ）:

| 項目 | 内容 |
|---|---|
| `event` | `report.read` |
| `operation` | `report.unitWeighing`・`report.deliveryNote` |
| `key` | 納入書: 伝票のキーの表記（u5 の `slipKeyText`。例 `2026-12-01 001-01 2`）。単位量計量印字記録: 検査を通った条件の範囲（`{出荷日の開始}..{出荷日の終了} {出荷No の開始}..{出荷No の終了}`。空欄は `*`。例 `2026-12-01..2026-12-31 001..*`）。条件・宛先の検査で誤りになったときは、`key` の項目を出さない（入力された文字を出さない） |
| `result` | `ok`・`invalid_input`・`not_found`・`unexpected`（u3〜u6 の語にそろえる） |
| `durationMs` | 処理全体の時間（ミリ秒。丸める）。入力の検査・読み出し・組み立て・`Result` の組み立てを含む |
| `readMs` | 読み出しの時間（読み取りの取引の開始から終了まで） |
| `buildMs` | 組み立ての時間（列・行・ページの分けまで） |
| `slipCount` | 組み立てた伝票の件数（納入書は 1。上限超えは 0） |
| `pageCount` | 単位量計量印字記録の全ページ数（納入書は出さない） |
| `warningCount` | 警告の件数 |
| `printCriteria` | `true`・`false`（設定の選び方。値ではない。納入書は出さない） |

- **レベル**: 成功と業務上の拒否（invalid_input・not_found）は info、想定外の失敗は error（`err` は `safeError`。種類の名前だけ）、遅い帳票は warn（§3）。0 件は成功（`ok`・`slipCount` が 0）。1 回の呼び出しで、行は 1 つだけ（成功・失敗・warn のどれでも）。
- 想定外の例外は、記録してから投げ直す（u1 の共通のエラー処理が、さらに `app.unexpected` を記録する。これは別の event）。このとき、`measure` が取れていない（例外で途中終了）場合は、`readMs`・`buildMs` を出せるぶんだけ出す（`ReportService` が例外に、取れた時間を付ける〔`ReportStageError`・`ReportReadError` の読み取り専用の項目〕。付いていなければ、項目を出さない）。
- 操作の定義の外（ログインなし・本文の形の誤りなど、`registerRoute` が受け付けの前に断る場合）は、記録しない（u1 の入口の記録に任せる）。

テスト（`tests/u7/server/logging.test.ts`）: 各操作を呼んだあとの記録（`logDestination` で取り出す）に、その行があること。結果の種類が実際の結果と合う（500 件超えで `invalid_input`・伝票がなくて `not_found`）。成功のときの `slipCount`・`pageCount`・`warningCount` が応答の値と一致する。`readMs + buildMs ≤ durationMs`（時計を差し替えて決まった値にする）。条件の検査で誤りになった呼び出しの記録に、`key` がない。1 回の呼び出しで、行が 1 つだけ。

## 2. 失敗の原因をたどる（NFR8.65）

| 失敗 | 記録に出すもの |
|---|---|
| 作れない伝票がある（BR60.4。invalid_input） | `failedSlips`: 作れなかった伝票のキーの表記（`slipKeyText`）の先頭 5 件。`omittedSlips`: 残りの件数（5 件以下なら出さない）。`failedFields`: u2 が返した `field` の名前の先頭 5 件（重複を除く）。u2 の `message` の文は出さない |
| 想定外の失敗（u2・組み立ての例外） | `stage`: 段階の名前（`sum`・`round`・`columns`・`forward`・`judge`・`backward`・`format`・`deliveryNote`・`paginate`・`assemble`）。値を含めない。`err` は `safeError`（種類の名前と「想定外の失敗」） |
| 読み出しの口が失敗 | `source`: どの口か（`C3`・`C4`・`C5`・`C6`）。`step`: 読み出しの名前（`slips`・`batches`・`plans`・`mixes`・`bins`・`company`・`criteria`・`slip`・`planSlips`） |

`stage`・`source`・`step` の値は、定数の語（値ではない）。`ReportStageError`・`ReportReadError` が持つ（`errors.ts`。固定の文と、この 3 つの語だけ）。`withReportLog` は、`error instanceof` で見分けて、記録に足す。

## 3. 遅い帳票（NFR8.66）

`durationMs` が 5000 を超え、かつ `slipCount` が 100 以下のときは、info でなく warn で、同じ 1 行を出す（件数・`readMs`・`buildMs` つき）。`slipCount` が 100 を超えるときは、5 秒を超えても info のまま（500 伝票の作成は、8 秒までが想定の範囲）。定数は `limits.ts`（`SLOW_REPORT_MS = 5000`・`SLOW_REPORT_MAX_SLIPS = 100`）。サンプルの規模（36 伝票）で warn が出たら、設計の見直しの合図（Build and Test で、実測の時間を記録に残す）。

テスト: `clock` を差し替えて、5 秒を超えた呼び出しが warn で、そうでないものが info であること。`slipCount` が 101 のとき、5 秒を超えても info であること。warn の行も、1 回の呼び出しで 1 行だけ。

## 4. 値を出さない（NFR5.7・NFR8.63）

- 記録に出す項目は、§1・§2 の表だけ。帳票の値（計量値・設定値・基準・差・車番・現場名・施工者名・宛先・会社名・工場名・配合の呼び方・備考・計量時刻・発時刻・製造量・行・セル・警告の文）を、記録の呼び出しに渡さない作り。
- `REDACT_PATHS` に 13 の名前（帳票の中身 7 つ・基準 6 つ）を足す（`security-design.md` §5）。
- 想定外の失敗の `err` は、`safeError`（種類の名前と固定の文）。`ReportStageError` は、元の例外を持たない（`decimal.js` の入力の値が、記録に出ない）。
- サンプルデータ・テストの値・記録に出る試験用の値・手の確認で印刷する帳票は、架空のものだけ。旧アプリの正解データに実在の取引先名や単価が混ざっていないかを、記録（コミット）の前に確認する（`project.md` の決まり。Build and Test の手順に入れる）。帳票の画面のスクリーンショット・印刷の控えを、リポジトリに置くときも、架空の値だけにする。
- テスト: 値を含む帳票を作ったあと（成功・0 件・500 件超え・作れない伝票・想定外の失敗を含む）の記録の文字列に、架空の車番・現場名・施工者名・会社名・備考・計量値・設定値・配合の呼び方が含まれないこと。`failedFields` に u2 の `message` の文が含まれず、`field` の名前だけであること。

## 5. 起動の記録

u7 は、新しい確認の記録（event）を作らない（見張りを登録せず、自分の口も持たない）。`guard-check`・`slip-port-check`（u3・u5 が出す）は、u7 の追加で変わらない（`reliability-design.md` §6）。確かめ方は、起動のテストで、2 つの記録の内容が u6 までと同じであること。

## 6. 対象外

メトリクス・追跡・アラート・ダッシュボード（u1 の決定）。帳票を作った履歴（誰が・いつ・どの帳票を出したか）をデータベースに残す監査の記録。印刷（ブラウザの印刷の画面から先）の記録（サーバーは、印刷されたかどうかを知らない）。帳票の画面の操作（拡大率・ページ送り）の記録（サーバーを呼ばない）。u3〜u6 の読み出しの口の呼び出しの記録。

## Sources

- `observability-requirements.md`。`security-requirements.md`（NFR8.63）。`security-design.md` §5。u1・u3〜u6 の `observability-design.md`。`src/server/batch/operationLog.ts`・`src/server/master/operationLog.ts`・`src/server/batch/batchKey.ts`・`src/server/slip/slipKey.ts`（`slipKeyText`）・`src/server/logger.ts`・`src/server/http/errors.ts`。

## Assumptions & Open Questions

- event の名前（`report.read`）・項目の名前（`readMs`・`buildMs`・`slipCount`・`pageCount`・`warningCount`・`printCriteria`・`stage`・`source`・`step`・`failedSlips`・`omittedSlips`・`failedFields`）は、仮。コード生成で、記録を読む人にとって紛らわしくないかを確かめる。[assumption]
- 例外のときの `readMs`・`buildMs`（取れたぶんだけ）の受け渡しは、`ReportStageError`・`ReportReadError` の読み取り専用の項目にする案。例外に付けずに、`ReportService` が `measure` を先に記録の部品へ渡す案（`withReportLog` に、時間を書き込む入れ物を渡す）でもよい。コード生成の計画で、読みやすいほうに決める。[assumption]
- 5 秒・100 件・先頭 5 件は、10 秒の目標から置いた仮の値。実測のあとに見直す。[assumption]
- 単位量計量印字記録の `key` の表記（`..` で範囲をつなぐ）は、検査を通った条件（キーであって値ではない）の書き方として置いた。u5・u6 の `slipKeyText`・`batchKeyText` とは別の形なので、記録を読む人にとって紛らわしければ、コード生成で直す。[assumption]
