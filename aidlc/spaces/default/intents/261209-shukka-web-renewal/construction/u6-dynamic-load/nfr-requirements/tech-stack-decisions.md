# 使う技術の決定 — u6-dynamic-load

元になった資料: u1 の `tech-stack-decisions.md`（T1〜T14）、u2（T15〜T20）、u3（T21〜T26）、u4（T27〜T33）、u5（T34〜T40）、`functional-design/rules.md`・`entities.md`、このユニットの `security-requirements.md`・`performance-requirements.md`・`reliability-requirements.md`・`scalability-requirements.md`・`observability-requirements.md`。

u6 は、u1〜u5 の決定（TypeScript・Node.js・Fastify・React・SQLite〔better-sqlite3〕・Zod・pino・Vitest・decimal.js）をそのまま使う。ここでは、u6 で新しく決めることだけを書く。番号は、u5 の最後（T40）に続けて T41 から付ける。

## 決定の一覧

| # | 分野 | 決定 | 理由 | 検討した別の案 |
|---|---|---|---|---|
| T41 | 保存先の表 | `src/server/db/schema.ts` に、バッチの表（`batches`）と明細の表（`batch_lines`）を足す。`batches`: 主キー（出荷日・出荷No・枝番・伝票No・バッチ数）。(出荷日・当日累計バッチ数) に一意の制約。バッチ数 1〜99・当日累計バッチ数 1〜999・出荷No 1〜999・枝番 1〜99・伝票No 1〜999 の CHECK。計量時刻は `HH:mm` の CHECK（空を許さない）。練量は TEXT で、書式（整数 1〜2 桁・小数 2 桁）と 0 でないことを、文字のまま比べる CHECK（`CAST` を使わない）。伝票の表への外部キー（出荷日・出荷No・枝番・伝票No。`RESTRICT`）。`batch_lines`: 主キー（バッチの 5 列 + ビン番号）。バッチへの外部キー（`ON DELETE CASCADE`）、計量ビンの表への外部キー（`RESTRICT`）。ビン番号 1〜13 の CHECK。設定値・計量値は TEXT で、10 進の書式（整数 1〜5 桁・小数 0〜4 桁）を文字のまま比べる CHECK。表面水率は TEXT か NULL で、書式（整数 1〜2 桁・小数 0〜1 桁）の CHECK。追加の索引は、`idx_batch_lines_bin_number`（ビン番号）の 1 つだけ。伝票の表・計量ビンの表のあとに、`CREATE TABLE IF NOT EXISTS`・`CREATE INDEX IF NOT EXISTS` を起動のたびに実行する。バッチの更新は `UPDATE` で行い、`INSERT OR REPLACE`・`ON CONFLICT ... REPLACE` を使わない（明細が `CASCADE` で消えるのを避ける） | NFR1.11・NFR2.12・NFR7.34・NFR7.36〜NFR7.38。外部キーは、アプリを通さない書き込みへの裏付けで、バッチがある伝票・明細があるビンを保存先でも消させない（u1 のデータベースは `foreign_keys = ON`）。ビン番号の索引は、明細の主キーの最後の列がビン番号で、主キーでは引けないため（見張りの数え〔NFR9.17〕と、ビンの削除のときの子の行の確認）。バッチの表の外部キー（子の主キーの先頭 4 列が親の主キー）と、明細の表のバッチへの外部キー（子の主キーの先頭 5 列）は、主キーの先頭の列で引けるので、追加の索引は要らない | 明細に、バッチ単位の値を重ねて持つ（旧システムの形。更新の食い違いの元になる。components.md の Batch・BatchLine のとおり、分ける）、明細の `ON DELETE` を `RESTRICT` にして、削除でアプリが明細を先に消す（取引の中で消すので結果は同じだが、アプリを通さない削除への裏付けが弱い）、設定値・計量値を `REAL` で持つ（NFR1 に反する）、(出荷日・当日累計バッチ数) の索引を別に足す（一意の制約の索引で足りる）、`WITHOUT ROWID`（u1〜u5 は使っていない。前例に合わせて使わない。ファイルの大きさは目標にしない〔NFR7.34〕） |
| T42 | 書き込みの取引と重複の検査 | 登録・修正・削除は、u1 の `runWriteTransaction`（`BEGIN IMMEDIATE`）の中で、検査 → 保存の順に行う。登録: 伝票の確認（u5 の C5 `getSlip`。同じ接続・同期）→ 明細のビンの確認（u3 の C3 `listBins(true)`・`getBins`）→ バッチ数の重複（主キーの引き当て）→ 当日累計バッチ数の重複（一意の制約の索引の引き当て）→ バッチの保存 → 明細の保存（設定値が入っている行だけ）。修正: 宛先の確認 → 当日累計バッチ数の重複（自分は数えない）→ バッチの `UPDATE` → 明細をすべて消す → 設定値が入っている行を入れ直す。削除: 宛先の確認 → バッチを消す（明細は `CASCADE`）。重複の「次の番号」は、重複で失敗する経路でだけ、伝票ごとの最大・出荷日ごとの最大を、索引で求める。取引の外の制約違反は、u3 の `writeTransaction`（一意・主キーの違反を `duplicate` の戻り値で返す）をそのまま使い、外部キーの違反（`StoreError`。`sqliteCode` が `SQLITE_CONSTRAINT_FOREIGNKEY`）だけを conflict に直す小さな包みを、u6 に置く（u5 の `slipWriteTransaction` と違い、一意・主キーの違反は duplicate のまま返す。NFR2.12）。CHECK・NOT NULL の違反とそのほかの失敗は、変換せず unexpected のままにする。データベースを読まずにできる検査（型・必須・桁・形式・行数・行の対）は、取引の前に行い、失敗したときは取引を開かない。ビンの区分・小数桁（C3）と、修正で「保存済みの値と同じ値か」を比べるための宛先の明細は、データベースを読むので、取引の中で読み、検査を完了する（読んだ直後に保存するので、検査のあとに値が変わらない） | BR50.3・BR51.1・BR51.2・BR51.4・BR52.5・BR53.1。旧システムと同じ規則（最大 + 1 を初期値にし、重複だけ禁止。既存行を全部消して入れ直す）を、同じ形で再現できる | 採番の表（u6 の番号は、自動で振らず、利用者が決める〔BR51.1・BR51.2〕）、重複の検査を保存先の制約だけに任せる（field つきの duplicate を返せない）、修正で明細を `INSERT OR REPLACE` で置き換える（NFR7.36）、u5 の `slipWriteTransaction` を流用する（一意の違反が conflict になり、BR51.4 の duplicate に反する） |
| T43 | u3・u5 の口への見張り・組み立て（C7） | u3 の `DeletionGuardPort` に、`Bin` の見張り（`registrant: 'u6'`、`usedByCategories: [{ usedBy: USED_BY.dynamicLoad, priority: USED_BY_PRIORITY[USED_BY.dynamicLoad] }]`。`countUsages(binKey)` は、キーの文字を整数に読み、明細の行数を `batch_lines` のビン番号の索引で数える。読めないキーは 0 件）を登録する。u5 の `SlipUsagePort` に、`SlipUsageGuard`（`registrant: 'u6'`。`countUsages(slipKey)` は、u5 の `parseSlipKey` でキーを読み、バッチの件数を `USED_BY.dynamicLoad` として返す。読めないキーは 0 件）を登録する。どちらも同期の関数で、同じ接続を使い、読むだけ（取引の中で呼ばれても、同じ接続なので整合する）。u6 は `Contract`・`Mix` には登録しない。u6 が組み込まれたことを示す名前（`DYNAMIC_LOAD_UNIT`＝`u6`）は、`BUILT_IN_UNITS` には足さず、`main.ts` の一覧（`[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT, DYNAMIC_LOAD_UNIT]`）に足す（理由: u3・u4・u5 のテストが `BUILT_IN_UNITS` の空を前提にしており、u4・u5 の前例も同じ）。見張りの登録は、組み込みの一覧をテストが決めないときだけ `main.ts` が行う（u4・u5 と同じ）。u6 に自分の口・起動の確認の部品はない（下流に登録する相手がない）。そのため、`reasonOf` の対象の例外も増やさない | BR53.2・BR53.3。同期の関数で同じ接続を使えば、取引の中で確認と削除を続けられる。u6 が u3・u5 の口に直接登録するのは、依存の向きを守る（C7。上流が口を持ち、下流が登録する） | `BUILT_IN_UNITS` に `u6` を足す（u3・u4・u5 の `toEqual([])` のテストを書き換える必要がある）、u6 が自分の口を持つ（登録する相手がなく、空の仕組みになる〔YAGNI〕）、u3・u5 が u6 を直接呼ぶ（上流が下流に依存する。C7 の決定に反する） |
| T44 | 入力の検査と読み出し | Zod のスキーマ（u1 T6）。バッチ単位の欄は u1 の入力の検査の部品（InputChecks）と u3 の `fieldChecks`（`checkText`・`checkDecimal`）・`DecimalCodec`、「保存済みの値と同じ値か」の比べ方は u1 の `db/decimalCodec.ts` の 10 進の比べ方（`decimalCompare`）を使う。宛先・伝票のキーの整数は、桁ごとに整数にする（`Number` を使わない。u4 が公開している `digitsToInt`・`isValidShipDate` を使う）。本文の上限（`BATCH_BODY_LIMIT_BYTES` ＝ 64KB）・明細の行数の上限（`MAX_BATCH_LINES` ＝ 13）・数値の欄の文字数の上限（32）は、u6 に置く（u5 から流用しない）。伝票の参照は u5 の公開の入口（`SlipReference` の `getSlip`・`listSlipsByDate`・`listSlipDates`、`parseSlipKey`・`formatSlipKey`）、ビン・契約・配合は u3 の `MasterReference`（`listBins`・`getBins`・`getMixesAndContracts`）を使う。C6 の `listBatchesOfSlips`（`BatchReference` 相当。`src/server/batch/reference.ts`）は、伝票のキーを重複を除いて 500 件ずつに分け、行値の `IN`（`(出荷日, 出荷No, 枝番, 伝票No) IN (VALUES ...)` の形）で、バッチと明細を 1 回ずつ読む。行値の `IN` の部品は、u5 の `keyTupleQuery.ts` と同じ作りのものを u6 に置く。「今日」は、u4 の `localToday`（`Today`）を使う。一覧の初期値（バッチ数・当日累計バッチ数）は、読み出したバッチから求める | BR50.2・BR52.1〜BR52.4・BR54.1・BR55.1・NFR8.52・NFR9.15・NFR9.16。同じ部品を使うと、u3〜u5 との挙動の食い違い（桁・メッセージ・「今日」）が出ない | 検査を手で書く（OpenAPI と食い違う恐れ）、伝票ごと・バッチごとに読む（N+1。NFR9.15・NFR9.16 に反する）、u5 の `keyTupleQuery.ts` を参照する（u5 の非公開の部品に依存する。u5 の入口にない）。行値の `IN` の部品は、u4・u5・u6 の 3 か所に同じ作りが並ぶことになる。`db/` の共通の場所へ集める整理は、挙動を変えない作業で、u4・u5 を触るため、この NFR では決めない（下の「前提・未確認」） |
| T45 | 画面 | u1 の共通の枠（C10）と React で、S-4 を作る。部品は u1 の決定に従う。バッチの一覧は、幅に応じて表とカードを切り替える（NFR3.9）。明細の表は、使用中のビンの行（最大 13 行）を、ページ分け・仮想化なし・新しい依存なしの、普通の表で描く。1 つの欄の入力では、その行の検査だけを行い、全行の検査は、登録・修正の送信のときに 1 回行う（NFR9.19）。Enter での欄の移動（右の欄へ・行末で次の行の先頭へ・表面水率が入力できない行を飛ばす）は、u6 の小さな関数で行う。ビンの小数桁にそろえた表示（0 を足す）は、10 進の文字の操作だけで行い、`Number` を使わない。登録・修正・削除の流れ（確認・メッセージ・選択）は、u3・u4・u5 の共通の部品（`useMasterEditor` など）で使えるものは使う | NFR3・NFR4・NFR9.19、functional-spec.md の W1〜W5、BR54.4 | u6 専用に作り直す（二重になる）、表の部品（外部の依存）を足す（13 行の表に過剰） |
| T46 | テスト | Vitest。サーバーの操作は Fastify の `inject` で呼ぶ（u1 T10）。u3・u5 の見張りは、本物の u6 の見張りを登録して確かめる（u3・u5 の削除が in_use になること）。時間の目標（NFR9.14〜NFR9.18）は、直列の `timing` の実行に入れ、カバレッジの計測なしで測る。上の規模のデータ（伝票 5 万件・バッチ 20 万件・明細 200 万行。すべて架空）は、テスト用の部品（`seedBulkBatches` 相当）が、アプリを通さずに、準備した文でまとめて入れる（1 つの取引で入れる）。同時登録は、取引の中に割り込みを差し込める見張り（テスト用）と、第 2 の接続で確かめる。u6 のコードの行カバレッジは 80% 以上（`vitest.config.ts` に u6 の下限を足す） | NFR6.7、team.md（test-after） | 規模のデータを、アプリの操作で入れる（200 万行は時間がかかりすぎる） |

## 補足の決定

- 索引: 追加の索引は、`idx_batch_lines_bin_number` だけ。引き方は、(1) 出荷日ごとの一覧・日の絞り込みは、バッチの主キーの先頭の列、(2) 伝票ごとのバッチの件数・バッチ数の最大・C6 の読み出しは、主キーの先頭 4 列、(3) 当日累計バッチ数の重複・最大は、一意の制約の索引、(4) バッチの明細は、明細の主キーの先頭 5 列、(5) ビンごとの明細の件数は、ビン番号の索引。すべて、実行計画（EXPLAIN）で、表そのものの全件の走査（`SCAN batches`・`SCAN batch_lines` に `USING ... INDEX` がないもの）がないことを確かめる。1 日の一覧の並べ替え（`USE TEMP B-TREE FOR ORDER BY`）は許す。
- 大文字小文字: 契約コード・配合番号は、バッチの表には持たない（伝票の値を、u5 の C5 で読む）。
- ESLint: 禁止の規則（`Number`・`parseFloat`・単項 `+`、`dangerouslySetInnerHTML`）の区画に、`src/server/batch/**` と `src/web/batch/**` を足す。u3・u4・u5 の区画の規則を、すべて含める。
- 記録の伏せ設定: `REDACT_PATHS` に、u6 の入力の名前（`settingValue`・`measuredValue`・`surfaceWaterRate`・`batchVolume`・`weighTime`）と、明細の配列の名前（`lines`）を足す（直下と `*.` つき）。確かめ方は、5 つの値のすべてが記録に出ないことと、`lines` の中身が出ないこと。
- vitest: `tests/u6/**` を、各 project（`server`・`timing`・`web`）の include と、時間に敏感なテストの一覧（`TIMING_SENSITIVE`）に足し、カバレッジの下限に `src/server/batch/**`・`src/web/batch/**` を足す。
- 同時登録のテスト: u5 の補足の決定と同じ（better-sqlite3 は同期で、単一の接続では取引なしでも順番に動くため、取引の効果は、`db.inTransaction` が真であることと、待ち時間 0 の第 2 の接続の `SQLITE_BUSY` に限って確かめる。別のプロセスから同時に書く試験は行わない）。制約が最後の裏付けとして働くことは、同じ接続の差し込み（hook）と、取引なしの書き込みで確かめる。
- ディレクトリ・名前: `src/server/batch/`・`src/web/batch/`・`tests/u6/`。名前は仮で、NFR Design で確かめる。

## 使わないと決めたもの

- 新しい依存の追加。u6 は、u1〜u5 の依存だけで作る。
- 番号の専用の表（バッチ数・当日累計バッチ数は、利用者が決める）、マイグレーションの道具、ページ分けの仕組み、表の部品の依存、仮想化の仕組み、メッセージの仕組み。
- u6 専用の口と、起動の確認の部品（下流に登録する相手がない）。

## 影響

- u1: `REDACT_PATHS` に 6 つの名前を足す。`schema.ts` にバッチと明細の表・索引を足す。`main.ts` と `app.ts` の組み立てに u6 を足す。`eslint.config.js`・`vitest.config.ts` に u6 の区画を足す。
- u3: 変えない（`BUILT_IN_UNITS` も、`EXPECTED_REGISTRANTS` も。すでに `Bin` の期待する登録者に `u6` がある）。u3 のビンの削除・小数桁を減らす警告・使用状況の読み出しは、u6 の見張りを通して、動荷重の明細を数える。
- u4: 変えない（公開の入口にある `digitsToInt`・`isValidShipDate`・`localToday`・`Today`・`mergeCounts` を使う）。
- u5: 変えない（`SLIP_PORT_EXPECTED` はすでに `u6` を持つ）。u5 の伝票の削除は、u6 の見張りで、バッチがあれば in_use で止まる。
- u7: C6（`listBatchesOfSlips`）を使う（NFR9.15）。区分・小数桁・材料名は、u7 が u3 の C3 から読む。
- u8: u6 の表の形（T41）に、元の値のまま取り込む（C9）。旧システムの動荷重 536 行・66 バッチは、バッチ単位の値を 1 つにまとめて、バッチと明細に分けて入れる。バッチのキー（出荷日・出荷No・枝番・伝票No・バッチ数）と (出荷日・当日累計バッチ数) が、制約に合うこと。練量は小数 2 桁にそろえた文字で入れること（CHECK に合わせる）。

## Sources

- u1〜u5 の `tech-stack-decisions.md`。`rules.md` の BR50.2・BR50.3・BR51.1〜BR51.4・BR52.1〜BR52.5・BR53.1〜BR53.3・BR54.1・BR54.4・BR55.1。`entities.md`。`contract-summary.md` の C3・C5・C6・C7・C8・C9・C10。u5 の実装（`src/server/main.ts`・`src/server/slip/slipTransaction.ts`・`src/server/slip/index.ts`）と、u3 の `src/server/master/storeError.ts`・`guardCheck.ts`。

## Assumptions & Open Questions

- 行値の `IN` の部品を、u4・u5・u6 で共通の場所（`db/`）へ集める整理は、この NFR では決めない。u6 のコード生成で、u6 に小さく置き（挙動を変えない）、集める整理をするかは、依頼者の判断に任せる。[assumption]
- 明細の書式の CHECK（設定値・計量値の整数 1〜5 桁・小数 0〜4 桁）が、SQLite の文字の関数（`GLOB`・`length`・`instr`）で書けることは、コード生成で確かめる。書けない部分は、アプリの検査だけに任せ、保存先の CHECK は、書けた範囲に留める（NFR1.11 の確かめ方の「保存先への直接の入力」は、その範囲で確かめる）。[assumption]
- 画面で、u3・u4・u5 の共通の部品を使えるかは、実際の作りで確かめる（使えなければ、u6 で小さく足す）。[assumption]
- 起動の組み立ての名前（`createBatchModule`・`registerBatchGuards`・`DYNAMIC_LOAD_UNIT`・`BatchReference`・ディレクトリ `src/server/batch/`）は仮。NFR Design で確かめる。[assumption]
