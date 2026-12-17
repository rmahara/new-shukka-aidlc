# 拡張性の設計 — u7-reporting

元になった資料: `nfr-requirements/scalability-requirements.md`（NFR7.42・NFR7.43・NFR2.15・NFR2.16）、`performance-requirements.md`（NFR9.21・NFR9.22）、`tech-stack-decisions.md`（T47・T48）、`functional-design/rules.md`（BR60.2・BR60.3・BR61.1・BR61.2・BR65.1・BR65.3）、`entities.md`、u5・u6 の `scalability-design.md`、実装（`src/server/db/database.ts`・`src/server/{slip,batch,plan,master}/**`・`node_modules/better-sqlite3/lib/methods/transaction.js`・`tests/u6/server/concurrency.test.ts`・`tests/u5/support/harness.ts`）。

u7 は、表も索引も採番も書き込みの取引も持たない。番号の重複・書き込みの競合・制約の裏付けの設計は、このユニットにはない。ここに置くのは、(1) 量と上限、(2) 同時の要求と作成中の待ち、(3) 読み出しの一貫性（読み取りの取引）、(4) 変更が交わるときの扱い、(5) 1 つのプロセス。

## 1. 量と上限（NFR7.42）

- 表・索引を足さない（`src/server/db/schema.ts` を変えない。`CREATE ...` も足さない）。引き方（主キー・索引で引け、全件の走査にならないこと）の確かめは、各口の設計（u3〜u6）が行う。u7 の確かめは、口に渡す件数。
- 1 回の帳票が作る量の上限は 3 つ（`limits.ts`）: 伝票 500 件・バッチ 2000 件・全ページ 1000 ページ。納入書は、同じ予定の伝票 200 件。判定の順・時間・文は、`performance-design.md` §3。上限は、同期の処理が他の要求を止める時間（§2）と、応答の大きさ・印刷の準備を、抑えるために置く。
- 口に渡すキー・番号は、重複を除く（`sources.ts` の `uniqueKeys`）。500 伝票以下なので、各口は 1 つのまとまり（500 件）で読む。伝票 5 万件・バッチ 20 万件・明細 200 万行のデータでも、帳票が読むのは、条件に合う伝票（上限 500）と、そのバッチ・明細だけ。
- 確かめ方: 規模のデータ（`seedBulkBatches`〔u6〕に、配合・契約・予定の指示値を足す `seedReportData`。架空の値。アプリを通さず、準備した文で、1 つの取引でまとめて入れる）で、500 伝票・バッチ 2000 件が目標に収まり、501 伝票・バッチ 2001 件・全ページ 1001 ページが invalid_input になること（時間のテスト）。`schema.ts` に u7 のための表・索引がないこと（表と索引の一覧のテスト。u1 の既存のテストが、u7 の追加で書き換えなしに通ること）。

## 2. 同時の要求と作成中の待ち（NFR7.43）

- 帳票の作成は、同期の処理（`better-sqlite3` は同期。u7 の組み立ても同期）で、1 つのプロセスの 1 つの接続で動く。作成の間は、ほかの要求（ほかの帳票を含む）が待つ。待つ時間の最大は、サンプル（36 伝票）で 1 秒ほど、上限いっぱい（500 伝票・バッチ 2000 件）で 8 秒ほど。上限を、伝票の件数だけでなく、バッチの総数・全ページ数にも置くのは、バッチが少数の伝票に偏っても、待ちを 8 秒までに抑えるため。
- 待たせないための仕組み（別スレッド・作業の分割・結果の保存）は設けない（NFR7.43 の決定）。2 人の利用者の運用では、500 伝票を作る間（最大 8 秒ほど）、もう 1 人の画面が止まって見えることを許す。許せないと分かったときは、組み立て（`buildUnitWeighingReport`。純粋な関数で、読み出しの結果だけを入力にする）を別スレッドに出す案が、そのまま使える作りにしておく（読み出しと組み立てが分かれており、組み立てがデータベースに触れない）。今は作らない。
- 画面は、作成中を「作成中」で示し、「プレビュー」を押せなくする（`useSubmitGuard`。二重の送信を防ぐ）。
- 確かめ方: 36 伝票のデータで、`inject` の同時の呼び出し 2 つが、どちらも成功し、それぞれ 10 秒以内に返ること（`timing`）。同じ入力の 2 回の結果が同じ中身であること。500 伝票の作成中に呼んだ軽い操作（一覧の読み出し）が、作成の終わりまで待ってから返ること（待つことを許す記録。時間は NFR9.21 の範囲に収まる）。

## 3. 読み出しの一貫性（NFR2.15・T48）

**要件**: 1 回の帳票の作成の読み出し（単位量計量印字記録は 11 回以内、納入書は 7 回以内）を、同じ時点のデータから作る。別の接続（取り込みの道具 u8 など、別のプロセス）が、読み出しの途中で書いても、伝票は更新前・バッチは更新後、のような食い違いを作らない。

**調べた事実**（実装を読んで確かめた）:

1. u3〜u6 の口（`MasterReference`・`PlanReference`・`SlipReference`・`BatchReference`）の中の保存先の部品（`*Store`）は、`main.ts` が 1 つだけ開く `Db`（`better-sqlite3` の 1 つの接続）を、作成のときに受け取り、準備した文を持つ。4 つの口は、同じ接続を使う（`createMasterModule(db, …)`・`createPlanModule(db, …)`・`createSlipModule(db, …)`・`createBatchModule(db, …)`）。
2. 4 つの口の読み出しの操作は、自分で取引を開かない（`src/server/` で `transaction(` を使うのは、`db/database.ts` の `runWriteTransaction` だけ。口の読み出しは通常の `SELECT` の実行だけ）。
3. `db.transaction(work)()` は、`BEGIN`（既定の遅延の取引。書き込みの鍵を取らない）で始め、`work` の中の同じ接続の `SELECT` をすべて含める。すでに取引の中なら、`SAVEPOINT` になる（入れ子でも壊れない）。`work` は、同期の関数で、`Promise` を返せない（u7 の読み出しは同期）。ファイルのデータベースは WAL（`openDatabase`）で、読む側は最初の `SELECT` の時点の写しを見続け、書く側を待たせない。

**結論**: 取引を外から張れない口でも、読み取りの取引は成り立つ。口の作りを変えずに、`Db` を受け取った u7 が、4 つの口の呼び出しを 1 つの `db.transaction(...)()` で包む。u3〜u6 の変更は要らない。

**設計**（`readTransaction.ts`・`sources.ts`）:

```ts
// readTransaction.ts（これが db を使う唯一の場所）
export function readInSnapshot<T>(db: Db, work: () => T): T {
  return db.transaction(work)(); // BEGIN（IMMEDIATE にしない）。例外なら ROLLBACK して投げ直す
}
```

- 取引の中で行うのは、口の呼び出し（読み出し）だけ。結果は、plain なメモリの値（`ReportSource`）にして、取引の外へ返す。組み立て（`buildUnitWeighingReport`）は、取引の外で行う（読み出しの結果だけを使うので、中でも外でも結果は同じ。外に出すと、取引を開く時間が短く、`readMs` と `buildMs` を分けて測れる）。
- 上限の判定（a）（b）は、取引の中の、その読み出しの直後（取引はそのまま閉じる）。納入書の 200 件も同じ。
- 口が失敗の `Result` を返したとき（`ok: false`）は、`ReportReadError`（どの口か〔`port`: `C3`〜`C6`〕だけを持つ）を投げる。取引は取り消され（読み取りだけなので、何も起きない）、unexpected になる（NFR7.49）。例外は、取引が `ROLLBACK` して投げ直す。
- 取引を `BEGIN IMMEDIATE` にしない。書き込みの鍵を取ると、別の接続の書き込みを待たせる（WAL の利点を失う）。読むだけの取引なので、鍵は要らない。
- 取引の中で、何も書かない（`PRAGMA` も含めて発行しない）。
- `createReportModule(db, readers, hooks?)` の `hooks.afterRead(step)`（テスト用の差し込み。本番は渡さない）を、各読み出しの直後（取引の中）に呼ぶ。`step` は、読み出しの名前（`slips`・`batches`・`plans`・`mixes`・`bins`・`company`・`criteria`・納入書の `slip`・`planSlips`）。割り込みのテストが、読み出しの途中に別の接続の書き込みを差し込む。

**確かめ方**（`tests/u7/server/consistency.test.ts`。u6 の `concurrency.test.ts`・u5 の `tests/u5/support/harness.ts` の `tempDb`・`openSecondConnection` と同じ作り。`:memory:` は第 2 の接続で共有できないので、一時ファイルのデータベース）:

- 第 2 の接続（`busy_timeout = 0`）を開き、`afterRead('slips')`（伝票を読んだあと・バッチを読む前）で、そのバッチの値・伝票の車番・配合の値を書き換えて確定させる。(a) その書き込みが `SQLITE_BUSY` にならず成功する（読む側が、書く側を妨げない。取引が `BEGIN IMMEDIATE` でない確かめ）。(b) 帳票は、書き換え前の値だけで作られる（食い違いが混ざらない）。(c) 差し込まない呼び出し（対照）は、書き換え後の値を反映する。
- 取引の中で、口が呼ばれていること（`afterRead` の中で `db.inTransaction` が真）。取引の外では偽（読み出しの前後）。
- 納入書の読み出しでも、同じ確かめ（`afterRead('slip')`）。
- 取引を張らない場合との差を示す対照のテストは、置かない（口を差し替えて壊れた状態を作る作りは、本物の口を使う u3〜u6 の決まりに合わない）。

## 4. 変更が交わるときの扱い（NFR2.16）

- 帳票は、作成を始めた時点の保存データから作った写し。あとの変更（伝票の追加・削除・バッチの修正）は、すでに受け取った帳票に反映されない。反映は「プレビュー」を押し直したとき（BR61.3）。画面は、他の画面の変更を自動では読み直さない。
- 納入書を開こうとした伝票が、選んでから開くまでの間に削除されていたとき: `getSlip` が not_found（u5 の文）。画面は、その文と「出荷実績へ戻る」を出す（BR65.1・BR66.2）。
- 条件に合う伝票が、押し直す間に 0 件になっていたとき: 0 件として「条件に合う出荷実績がありません。」を出す（失敗にしない。BR61.2）。
- 楽観ロックは設けない。帳票の作成は、ほかの利用者の登録・修正・削除を待たせず、待たされもしない（読み取りの取引は、書き込みを妨げない。§3）。
- **同じ入力・同じ保存データなら、同じ帳票**: 作成のたびに変わる値（時刻・乱数・通し番号の持ち越し）を、帳票の中身に入れない。並びは、すべて決まっている。伝票は出荷日・出荷No・枝番・伝票No の順（`findSlips`）、バッチはバッチ数の順・明細はビン番号の順（`listBatchesOfSlips`）、列は区分・詰め順の順（`assignColumns` と `columns.ts` の並べ替え）、警告はビン番号の小さい順で、伝票の順にまとめる。`Map` の走査の順に頼って並びを決める所を作らない（並べてから出す）。`pageNo` は、1 回の作成の中の通し番号（呼び出しをまたいで持ち越さない）。
- 確かめ方: 伝票を削除してから納入書を呼び、404（BR65.1 の文）。条件に合う伝票を削除して 0 件にし、空の帳票（`ok`・`slips` が空・`pageCount` が 0）になること。同じ入力・同じデータで 2 回呼び、応答の本文が文字として完全に同じであること。作成のあとに伝票を変更しても、すでに受け取った帳票の値が変わらないこと。画面の部品のテストで、納入書が not_found のとき、その文と「出荷実績へ戻る」が出ること。

## 5. 1 つのプロセス

複数のプロセスに分ける構成は、対象外（u1 NFR7.2 と同じ）。読み出しと組み立てを同じプロセスの同期の呼び出しで続けるのは、この前提による。別の接続（取り込み u8）が書くときは、アプリを止めて行う使い方を前提にしてよい（u6 NFR2.14 と同じ）。そのため、§3 の読み取りの取引は、保険として置く。構成の説明は、`tech-stack-decisions.md`（T48）。

## Sources

- `scalability-requirements.md`。`performance-requirements.md`（NFR9.21・NFR9.22）。u5・u6 の `scalability-design.md`。`src/server/db/database.ts`・`src/server/main.ts`・`src/server/master/sqlSupport.ts`・`node_modules/better-sqlite3/lib/methods/transaction.js`・`tests/u6/server/concurrency.test.ts`・`tests/u5/support/harness.ts`。

## Assumptions & Open Questions

- 読み取りの取引は、4 つの口が同じ `Db` を使い、口の読み出しが自分で取引を開かないことに頼る。u3〜u6 の口が、あとで別の接続を使う・読み出しで取引を開く作りに変わったら、`consistency.test.ts`（`afterRead` の中の `db.inTransaction`・第 2 の接続の割り込み）が失敗して知らせる。[assumption]
- 取引の外で組み立てるため、組み立ての間は、読み取りの写し（WAL の読み取りの位置）を握らない。組み立てが長い（最大 8 秒）間に、WAL のチェックポイントが妨げられないという利点がある。組み立てを取引の中で行う作りに比べて、結果は同じ。[assumption]
- `hooks.afterRead` は、本番では渡さない（`undefined`）。`createReportModule` の最後の引数で受ける作りは、u5・u6 の `hooks` と同じ。名前・形は、コード生成の計画で確かめる。[assumption]
- 別の接続が WAL でなく、ジャーナルの方式（`:memory:` 以外のファイルで `journal_mode` を変えた場合）では、読み取りの取引の間、別の接続の書き込みが待つ（`SQLITE_BUSY`）。u1 は WAL に固定しているので、この組み合わせは起きない。[assumption]
