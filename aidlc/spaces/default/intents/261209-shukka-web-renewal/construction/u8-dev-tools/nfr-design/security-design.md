# セキュリティ・論理部品・信頼性・性能・観察・テストの設計 — u8-dev-tools

元になった資料: このユニットの `nfr-requirements/security-requirements.md`（NFR1.14〜1.16・NFR2.17〜2.21・NFR4.8・NFR6.9〜6.10・NFR7.50〜7.58・NFR8.67〜8.77・NFR9.27〜9.29）・`tech-stack-decisions.md`（T55〜T63）・`traceability.json`（確定版）、`contract-summary.md`（C2・C3・C8・C9）。実際のコードとして、`src/server/main.ts`（`startServer`・`StartOptions`）・`config.ts`・`db/database.ts`（`openDatabase`・`runWriteTransaction`）・`db/schema.ts`（`ensureSchema`・11 の表の定義）・`db/decimalCodec.ts`・`report/index.ts`・`report/module.ts`・`report/reportService.ts`（`ReportHooks.layout`）・`report/sources.ts`（`ReportReaders`）・`report/layout.ts`（`PageLayout`・`DEFAULT_LAYOUT`・`LayoutFit`）・`identity/routes.ts`（ログイン）・`identity/initialUsers.ts`、`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`package.json`・`.gitignore`・`.prettierignore` を読んだ。旧システム（`legacy-shukka`。読み取りだけ）は、`DbInit.cs`・`Settei.cs`（表名・列名・設定のキーの名前）と、出力の機能（`FrmNonyushoPreview.cs`・`FrmTanniryoPreview.cs`）だけを見た。値・サンプルデータは見ていない。

この文書は、u8 の NFR 設計を 1 つにまとめる（engine が `security-design` と `traceability` だけを求めたため）。性能・信頼性・観察・論理部品・テストの置き場所・既存ファイルへの変更点・既存テストへの影響は、節として入れた。コードは書かない。

## 1. 位置づけと前提

- u8 は、リポジトリの直下の `tools/` に置く、開発用の 2 つのコマンド（`import-legacy`・`reconcile`）。画面・API・利用者・権限・本番の記録の仕組みは持たない。
- 本番のコード（`src/`）を、読み込むだけで使う（変更しない）。`src/` から `tools/` を読み込まない（§11 の ESLint）。
- **PDF の文字の取り出しに、新しい依存が要るかは、まだ確かめていない。** 設計は、**依存を足さない道を既定**にし（§6.3 の分岐 A）、依存を足す道（分岐 B）は、依頼者の確認が下りたときだけ足す、という 2 段にした。
- データ（旧 DB のコピー・取り込み先 DB・正解データ・報告）は、すべて `local-data/`（`.gitignore`）か、リポジトリの外に置く。値を、コード・テスト・文書・コミット・出力（差の一覧を除く）に出さない。

## 2. ファイル構成と論理部品

```
tools/
  common/
    args.ts         引数・環境変数の読み込みと検査（parseArgs + Zod）
    paths.ts        置き場所の検査（実体のパス・許可する場所・追跡される場所の拒否・同一パス）
    gitIgnore.ts    `git check-ignore -q` の呼び出し
    workspace.ts    一時のフォルダ（local-data/ の下）の作成と後始末
    freePort.ts     空いているポートを探す
    output.ts       標準出力・標準エラーへの出力（要約・失敗の知らせ・差の一覧）。値を渡せない型
    errors.ts       ToolError（終了コード・理由の種類・キーだけ。値・cause を持たない）
    exitCodes.ts    終了コード 0〜5（5＝一部だけ比べた）
  import-legacy/
    main.ts         入口（`node tools/import-legacy/main.ts`）
    run.ts          importLegacy: 流れの組み立て
    legacySchema.ts 旧 DB の表・列の名前の定数（構造だけ）
    legacyCopy.ts   旧 DB のコピー（バイト列）と横のファイルの確認
    legacyReader.ts コピーを読み取り専用で開き、表ごとに 1 回の SELECT（`.iterate()`）で読む
    mapping.ts      旧の行 → 新の行（列の対応・10 進の変換）。純粋な関数
    validate.ts     書く前の検査（形・範囲・NULL・孤児・一意・バッチ単位のずれ）
    constraints.ts  取り込み先の表定義から、主キー・UNIQUE・外部キーの一覧を作る（pragma）
    writer.ts       INSERT（準備した文）。1 つの取引の中で呼ばれる
    postCheck.ts    書いた後の検査（foreign_key_check・件数・一意）
    sqliteError.ts  書き込み中の SQLite の例外を、理由の種類とキーに変える（文を捨てる）
    counts.ts       旧の件数と新の件数の対応（NFR2.18）
  reconcile/
    main.ts         入口（`node tools/reconcile/main.ts`）
    run.ts          reconcile: 流れの組み立て
    truthSchema.ts  正解データの Zod の形（version・source・slips…）
    truthLoad.ts    読み込み・検査・自己一致の拒否。読み込み時に truthCheck.ts と notation.ts を呼ぶ
    truthCheck.ts   正解データの検算（件数・書式・合計・二重の控えの一致。分岐 A・B 共通。NFR7.57(3)）
    notation.ts     旧アプリの表記と固定桁の文字の対応表（値を変えない正規化。分岐 A の手の控えは読み込み時に、ここで正規化する）
    compare.ts      文字の完全一致で比べる・欠落・比べた値の数
    pages.ts        ページ分けの比べ
    httpRoute.ts    既定の経路: 一時のコピーで startServer → ログイン → 2 つの GET
    inProcess.ts    補助の経路: 同じプロセスで u3〜u7 を組み立て、hooks.layout を渡す
    ranges.ts       出荷日の範囲の分け方（u7 の上限の内側）
    diffReport.ts   差の一覧（標準出力と報告のファイル）
    pdfExtract.ts   （分岐 B のときだけ作る。§6.3）
tests/u8/{import,reconcile,guards,timing,support}/
local-data/         （`.gitignore`。リポジトリに入らない）
```

| 部品 | 責務 | 使うもの | 主な NFR |
|---|---|---|---|
| `args.ts` | 引数と環境変数を読み、Zod で検査する。未知の引数は誤り。既定のパスを持たない | `node:util` の `parseArgs`、`zod` | NFR8.67・NFR8.74 |
| `paths.ts` | パスを実体にして、(a) リポジトリの外か `local-data/`・`data/` の下だけを許す、(b) 旧 DB と取り込み先が同じなら拒否、(c) `gitIgnore.ts` で無視を確かめる | `node:fs`（`realpath`）、`node:path` | NFR8.70・NFR8.71 |
| `legacyCopy.ts` | 旧 DB の横の `-wal`・`-journal` を確かめ、本体をバイト列でコピーする。旧 DB を SQLite で開かない | `node:fs`（`copyFile`） | NFR8.69 |
| `legacyReader.ts` | コピーを `readonly`・`fileMustExist` で開き、表と列の存在を `pragma_table_info` で確かめて、9 の表を固定の `SELECT` で 1 回ずつ読む | `better-sqlite3` | NFR8.74・NFR9.27 |
| `mapping.ts` | 列の対応（§5.4）と、比率 0 → `NULL`・桁の補正・`NULL` → 空文字。純粋 | `decimalCodec.ts` | NFR1.14〜1.16 |
| `validate.ts` | 1 回目の読みで、行ごとの検査と、全体の検査（孤児・一意・バッチ単位のずれ）。問題を、先頭 50 件まで集める | `constraints.ts`・`mapping.ts` | NFR2.17 |
| `constraints.ts` | 取り込み先の実際の表から、`pragma index_list`・`pragma index_info`・`pragma foreign_key_list` で、一意と外部キーの一覧を作る。u8 の検査の網羅の見張りにも使う | `better-sqlite3` | NFR2.17(c) |
| `writer.ts` | 2 回目の読みで、変換した行を、準備した `INSERT` で書く。書く順は C9 の順 | `runWriteTransaction` | NFR2.19・NFR1.14 |
| `postCheck.ts` | コミットの前に、`foreign_key_check`・件数・一意を確かめ、合わなければ `ToolError` を投げて取り消す | `better-sqlite3` | NFR2.18・NFR2.21 |
| `sqliteError.ts` | 書き込み中の制約違反を、`duplicate`・`orphan`・`range`・`null` とキーに変える。SQLite の例外の文は、捨てる | — | NFR2.21・NFR8.72 |
| `output.ts` | 出力は、型で値を受け付けない（§8）。差の一覧だけ、別の関数で値を受ける | — | NFR8.72・NFR8.77 |
| `truthLoad.ts` | 正解データを Zod で検査し、`source` が許す 3 つのどれかでなければ拒否する。続けて `notation.ts` で表記を正規化し、`truthCheck.ts` で検算する | `zod` | NFR8.74・NFR7.56 |
| `truthCheck.ts` | 控えの検算（分岐 A・B 共通）: (a) 宣言した件数（伝票数・バッチ数・行数）と実際の数が合う、(b) 固定桁の書式（桁数・符号・小数点）、(c) 控えた明細の `decimal.js` での合計が、控えた合計の行と合う、(d) `--truth-recheck` があれば、同じ伝票を別に控えた 2 つのファイルが文字で一致する、(e) 控えた伝票が 6 伝票以上で、小数桁 0〜4 のうち DB のビンにあるものが控えに含まれるか（含まれない桁は要約に出す）。(a)〜(d) の不一致は終了コード 3、(e) は 6 伝票に満たなければ終了コード 3（DB の伝票が 6 に満たないときは全件）で、桁の網羅は要約の表示 | `decimalCodec.ts`・`decimal.js` | NFR7.57 |
| `notation.ts` | 旧アプリの表記と固定桁の文字の対応表。**値を変えない正規化だけ**（全角→半角・桁区切りの除去など、表にあるものだけ）。呼び手は `truthLoad.ts`（読み込み時。分岐 A の手の控えも、B の取り出し結果も通す。冪等）。表にない違いは直さず、差として残す | — | NFR7.58 |
| `compare.ts` | 前後の空白を除いたうえでの文字の完全一致。数に直さない | — | NFR7.52・NFR1.14 |
| `httpRoute.ts` | 取り込み先のコピーで、`startServer` を起動して、HTTP で帳票を取る（§6.2） | `startServer`・`fetch`（`127.0.0.1` だけ） | NFR7.52・NFR8.68・NFR8.76 |
| `inProcess.ts` | 同じコピーで、u3〜u7 のモジュールを、`main.ts` と同じ作りで組み立て、`createReportModule` に `hooks.layout` を渡す | §4 | NFR7.55 |
| `diffReport.ts` | 差の一覧（200 件まで画面、全件は報告のファイル）。先頭に注意の行 | — | NFR7.53・NFR8.72 |

## 3. 公開する関数と型（形だけ。コードではない）

```ts
// tools/common/exitCodes.ts
export const EXIT = { ok: 0, differences: 1, usage: 2, data: 3, unexpected: 4, partial: 5 } as const;
export type ExitCode = (typeof EXIT)[keyof typeof EXIT];

// tools/common/errors.ts  （値・cause を持たない）
export type ReasonKind = 'shape' | 'range' | 'null' | 'type' | 'duplicate' | 'unique'
                       | 'orphan' | 'mismatch' | 'usage' | 'path' | 'io';
export interface Problem { table: string; column?: string; key?: string; reason: ReasonKind }
export class ToolError extends Error { readonly exitCode: ExitCode; readonly problems: readonly Problem[] }

// tools/import-legacy/run.ts
export interface ImportOptions { legacyPath: string; targetPath: string;
  confirmedFictional: boolean; expectSampleCounts: boolean }
export interface ImportSummary { tables: ReadonlyArray<{ legacy: string; read: number; target: string; written: number }>;
  paddedByColumn: Readonly<Record<string, number>>; elapsedMs: number }
export function importLegacy(options: ImportOptions): ImportSummary;   // 失敗は ToolError

// tools/reconcile/run.ts
export interface ReconcileOptions { targetPath: string; truthPath: string; truthRecheckPath?: string;
  reportPath?: string; allowPartial: boolean }
export interface ReconcileSummary { slipsCompared: number; slipsInDb: number; valuesCompared: number; matched: number; differences: number;
  notCompared: number; warningSlips: number; fullCoverage: boolean; uncoveredDecimalPlaces: readonly number[];
  pageMatch?: { exactInteger: number; legacyFloat32: number; skipped: boolean }; elapsedMs: number }
export function reconcile(options: ReconcileOptions): Promise<ReconcileSummary>;  // 差は ToolError（exit 1）でなく、結果で返す
```

- 型は、値を持つ項目（`valueText` のような）を、要約・`Problem` に持たない。差の 1 件（`Difference`）だけが、`expected`・`actual` を持ち、`diffReport.ts` の中だけで使う。
- `ImportSummary`・`ReconcileSummary` の項目が、NFR8.77 の「決まった項目」のすべて。項目の追加は、設計の変更になる。

## 4. 使う u1〜u7 の口（実際のコードで確かめた）

| 使うもの | 場所 | 使い方 |
|---|---|---|
| `openDatabase(path)` | `src/server/db/database.ts` | 取り込み先を開く（`foreign_keys = ON`・`journal_mode = WAL`）。旧 DB のコピーは、これを使わず、`better-sqlite3` を `readonly` で直接開く（旧側の設定を持ち込まない） |
| `runWriteTransaction(db, work)` | 同上 | 11 の表への書き込みと、書いた後の検査を、1 つの `BEGIN IMMEDIATE` の取引に入れる |
| `ensureSchema(db)` | `src/server/db/schema.ts` | 取り込み先の表を作る。**空の確認のあとで**呼ぶ（§5.2） |
| `decimalShape`・`normalizeDecimalText`・`toFixedDecimalText`・`isPositiveDecimal`・`decimalEquals` | `src/server/db/decimalCodec.ts` | 10 進の形の検査・桁の補正（`12.5` → `12.50`。丸めが要る値は `null`）。複製しない |
| `startServer(env, options)` | `src/server/main.ts` | 既定の経路。`env` に `DB_PATH`（一時のコピー）・`PORT`（探した空きポート）・`HOST=127.0.0.1`・`LOG_LEVEL=silent`・`ADMIN_PASSWORD`・`USER_PASSWORD`（乱数）を渡す。`options.webRoot` は、空の一時のフォルダを渡す（`registerSpa` は `existsSync(webRoot)` で分岐するので、存在しなくても起動できることは確認済み。画面は使わない）。`RunningServer.stop()` で止める。ほかの `options`（`registerGuards`・`builtInUnits`）は、既定のまま（既定の起動と同じ組み込みで動かす） |
| ログイン | `POST /api/auth/login`（`{ userName, password }`。`userName` は `admin`） | セッションの Cookie を受け取り、2 つの GET に付ける。GET は Origin の確認の対象外 |
| `GET /api/reports/unit-weighing`・`GET /api/reports/delivery-note/{shipDate}/{shipNo}/{branchNo}/{slipNo}` | u7 | 応答は C0 の `Result`（`value` は `src/shared/report.ts` の型。固定桁の文字）。`printCriteria=true` を付ける。上限（伝票 500・バッチ 2000・全ページ 1000）の誤り（`invalid_input`）が返ったら、範囲を半分に分けて再試行する（`ranges.ts`） |
| `createMasterModule(db, guardPort)`・`createDeletionGuardPort(db)` | `src/server/master/index.ts` | 補助の経路: `main.ts` と同じ順に組み立てる（見張りの登録・起動の確認は、読み取りだけなので省く） |
| `createPlanModule(db, master, createPlanUsagePort())`・`createSlipModule(db, master, plan, createSlipUsagePort())`・`createBatchModule(db, master, slip)` | `src/server/{plan,slip,batch}/index.ts` | 補助の経路: 同上 |
| `createReportModule(db, { master: master.reference, plan: plan.reference, slip: slip.reference, batch: batch.reference }, { layout })` | `src/server/report/index.ts`・`module.ts` | 補助の経路: `hooks.layout`（`ReportHooks.layout?: PageLayout`。`reportService.ts` で確認）に、`{ ...DEFAULT_LAYOUT, fit }`（`fit` は `'exact-integer'`・`'legacy-float32'`）を渡す。得るのは `ReportModule`（帳票を作る口）。`DEFAULT_LAYOUT`・`PageLayout` は `src/server/report/layout.ts`。`report/index.ts` が公開していない型・値（`PageLayout`・`DEFAULT_LAYOUT`）を使うため、**コード生成で、`index.ts` から公開する小さな追加か、`layout.ts` の直接の import かを決める**（u7 の動作は変えない。§11 の「u7 への影響」） |
| `ReportReaders`（型） | `src/server/report/index.ts` | 補助の経路の組み立ての型 |
| `src/shared/report.ts` の型 | 共有 | 応答の読み取り（`UnitWeighingReport`・`DeliveryNote`・`ReportPage`・`ReportRow`） |

**使わないもの**: u3〜u6 の保存の口（サービス）・`routes`・`registerXxxGuards`・u2（`src/calc`）の関数（取り込みには）。`src/server/logger.ts`（`pino`）は、使わない（起動した新システムの記録は `silent`）。

## 5. 取り込みの設計

### 5.1 流れ

1. `args.ts`: 引数・環境変数を検査（NFR8.67・NFR8.74）。足りなければ使い方を出して終了コード 2。
2. `--confirmed-fictional` がなければ、何も読まず終了コード 2（NFR8.75）。
3. `paths.ts`: 旧 DB・取り込み先を、実体のパスにして検査（§5.2）。
4. `legacyCopy.ts`: 横の `-wal`・`-journal` があれば終了コード 2。なければ、本体を `local-data/` の下の一時のフォルダへコピー（`workspace.ts`）。
5. 取り込み先を確かめる（§5.2）。
6. `legacyReader.ts`: コピーを `readonly` で開き、表・列の存在を検査（足りなければ終了コード 3）。
7. **1 回目の読み（検査）**: 表ごとに `.iterate()` で読み、`mapping.ts`（変換だけして捨てる）と `validate.ts`（行ごとの検査と、キーの集合・バッチ単位の値の集計）を行う。メモリに持つのは、**キーと、バッチ単位の 3 つの値だけ**（NFR9.28 の目安）。問題が 1 件でもあれば、先頭 50 件までと残りの件数を出し、終了コード 3（何も書かない）。
8. 取り込み先を開き、`ensureSchema`（空の確認のあと）。
9. `runWriteTransaction` の中で、**2 回目の読み**（コピーをもう一度 `.iterate()`）を、C9 の順に `writer.ts` へ渡して書く（変換は 7 と同じ純粋な関数）。続けて `postCheck.ts`（`foreign_key_check`・件数・一意）。失敗は `ToolError` を投げて、取引が取り消される。書き込み中の SQLite の例外は `sqliteError.ts` で `ToolError`（終了コード 3）にする。
10. `wal_checkpoint(TRUNCATE)`・閉じる。道具が新しく作ったファイルが失敗で残らないよう、失敗時は、取り込み先のファイル（と `-wal`・`-shm`）を消す（もとからあった空のファイルは消さない）。
11. 一時のフォルダ（旧 DB のコピー）を消す（成功・失敗とも）。要約を出して終了コード 0。

### 5.2 パスと取り込み先の検査

- **パスの実体化**: 存在するパスは `realpath`。存在しない取り込み先は、**親フォルダを `realpath` してから、ファイル名を足す**。大文字小文字・`..`・シンボリックリンクは、この形で解く。
- **許す場所**: (a) リポジトリの根（`package.json` のあるフォルダ。実行時に、道具のファイルの位置から決める）の**外**、または (b) 根の `local-data/`・`data/` の下。それ以外（`src`・`tests`・`tools`・`aidlc`・根の直下など）は終了コード 2。
- **無視の確認**: (b) のパスは、`git check-ignore -q <path>`（`child_process.execFileSync`。引数は固定の配列。シェルを通さない）が 0 を返すことを確かめる。無視されていなければ終了コード 2。**`git` が使えない（起動できない）ときは、根の中の (b) は拒否（終了コード 2。安全側）**。根の外 (a) は次の扱い: 置き場所の親が**別の Git 作業ツリーの中**なら、`git -C <親> check-ignore -q <path>` を試し、無視されていなければ終了コード 2（別のリポジトリに実データを追跡させない）。どの作業ツリーにも入らない（または `git` が使えず判定できない）ときは通し、要約に「無視の確認はしていない」と固定の 1 行を出し、`README.md` にも、根の外では利用者が置き場所を管理する旨を書く。
- **同一パス**: 旧 DB と取り込み先の実体が同じなら終了コード 2。
- **取り込み先の空の確認**: ファイルがなければ「空」。あれば、`readonly` で開き、`sqlite_master` から 11 の表（§5.4）の存在を調べ、**ある表だけ**の行数を数える。1 行でもあれば終了コード 2（何も書いていない）。表がなければ空として扱う（`users` は数えない）。

### 5.3 検査（NFR2.17）の設計

- **理由の種類**: `shape`（10 進・日付・時刻・文字数の形）・`range`（範囲）・`null`（必須の欠け）・`type`（想定と違う型。数として返った 10 進の列など）・`duplicate`（主キーの重複）・`unique`（`UNIQUE` の重複）・`orphan`（外部キー・写しの食い違い）・`mismatch`（バッチ単位の値のずれ・件数の不一致）。
- **主キー・UNIQUE・外部キーの一覧**は、`constraints.ts` が、取り込み先の実際の表から `pragma` で作る（`index_list` の `origin` が `pk`・`u`）。`validate.ts` は、その一覧に従って、キーの集合を作り、重複と孤児を調べる（NOCASE の列は、**ASCII の A〜Z だけを a〜z に畳んで**比べる。SQLite の NOCASE と同じ範囲。`toLowerCase()` は使わない（全角英字まで畳み、表が別物として受け入れるキーを誤って重複とするため）。全角・半角が混じるコード（`Ｃ0001` と `ｃ0001`、`C0001` と `c0001`）で、前者は別、後者は重複になることを、テストに入れる）。**表定義に一意制約・外部キーが足されると、一覧が自動で広がる**。加えて、テストで、一覧の期待（11 の表の `PRIMARY KEY`・`UNIQUE`・外部キーの現在の数）を固定し、表定義が変わったら、テストが失敗して、見直しを促す（NFR2.17(c)）。現時点の一覧（`schema.ts` の確認）: 主キー 11 表、`UNIQUE` は `bins.bin_symbol`・`plans (ship_date, contract_code, mix_number)`・`slips (ship_date, daily_slip_count)`・`batches (ship_date, daily_batch_count)`、外部キーは `mix_bin_lines→mixes`・`plans→contracts, mixes`・`instruction_values→bins, plans`・`slips→plans`・`batches→slips`・`batch_lines→bins, batches`。
- **外部キー以外の整合**（`schema.ts` にないが調べる）: `mix_bin_lines.bin_number`→`bins`、伝票の契約・配合が予定と同じこと。
- **範囲・形**は、表の `CHECK` と同じ条件を、`validate.ts` が先に調べる（出荷No 1〜999・枝番 1〜99・伝票No 1〜999・バッチ数 1〜99・ビン番号 1〜13・区分 1〜6・小数桁 0〜4・日付 `YYYY-MM-DD`・時刻 `HH:MM`・数量の桁など。`schema.ts` の `CHECK` を、コード生成で読み写して一覧にする）。一覧と表の `CHECK` のずれは、テスト（正常な値は両方を通り、各範囲外の値は両方で落ちる）で見張る。
- **バッチ単位の値**（当日累計バッチ数・計量時刻・練量）: (伝票, バッチ数) ごとに最初の行の 3 つの値を覚え、ほかの行と違えば `mismatch`。
- **問題の集め方**: 先頭 50 件を `Problem` に入れ、残りは件数。1 件目で止めない（旧データを一度に直せるように）。

### 5.4 列の対応（旧 → 新。名前だけ）

| 旧の表（列） | 新の表（列） | 変換 |
|---|---|---|
| `M_BIN`（`BIN_NO`・`ZAIRYO_KBN`・`ZAIRYO_MEI`・`KEIRYO_KETA`・`SHIYO_FLG`・`BIN_KIGO`） | `bins`（`bin_number`・`category`・`material_name`・`decimal_places`・`is_in_use`・`bin_symbol`） | 整数はそのまま。`NULL`・空は `null`（`material_name`・`bin_symbol` は必須） |
| `M_KEIYAKU`（`KEIYAKU_CD`・`SEKOSHA_MEI`・`GENBA_MEI`・`GENBA_JUSHO`・`TEL`・`BIKO`） | `contracts`（`contract_code`・`contractor_name`・`site_name`・`site_address`・`phone`・`remarks`） | `NULL` → 空文字（`DEFAULT ''` の列。個数を要約に出す） |
| `M_HAIGO`（`HAIGO_NO`・`YOBIKATA`・`YOBI_KYODO`・`SLUMP`・`SAIDAI_SUNPO`・`CEMENT_SHURUI`・`YOSEKI_WARIMASHI`・`BIKO`・`SAIKOTSUZAI_RITSU`） | `mixes`（`mix_number`・`mix_name`・`design_strength`・`slump`・`max_aggregate_size`・`cement_type`・`volume_surcharge`・`remarks`・`fine_aggregate_ratio`） | 10 進は文字のまま。`mix_name`・`volume_surcharge` は必須 |
| `M_HAIGO_TANNI`（`HAIGO_NO`・`BIN_NO`・`HAIGO_RYO`・`TANNI_RYO`・`KONGO_HIRITSU`） | `mix_bin_lines`（`mix_number`・`bin_number`・`unit_quantity`・`table_unit_quantity`・`ratio`） | **`KONGO_HIRITSU` が 0 に等しい／空／`NULL` → `NULL`**（NFR1.15）。ほかは文字のまま |
| `M_SETTEI`（9 のキー: `KAISHA_MEI`・`KOJO_MEI`・`HANTEI_KIJUN_1`〜`6`・`GOSA_INJI_KETA`） | `company_settings`（会社名・工場名）・`report_criteria`（基準 6・差の桁） | `HANTEI_KIJUN_<区分>` の区分 1〜6 を、`report_criteria` の 6 つの列（セメント・混和材・水・細骨材・粗骨材・薬剤）に対応させる（対応は、u3 の区分の定義を読んで、コード生成で確かめる）。キーが欠けていたら `null`、未知のキーが残ったら `mismatch`（NFR2.18） |
| `T_YOTEI`（`SHUKKA_BI`・`SHUKKA_NO`・`EDABAN`・`KEIYAKU_CD`・`HAIGO_NO`・`YOTEI_SURYO`・`KAISHI_JIKOKU`・`BIKO`） | `plans`（`ship_date`・`ship_no`・`branch_no`・`contract_code`・`mix_number`・`planned_quantity`・`start_time`・`remarks`） | `planned_quantity` は小数 2 桁にそろえる（桁が足りないだけなら補正。NFR1.16） |
| `T_YOTEI_SHIJI`（予定のキー・`BIN_NO`・`SHIJI_RYO`） | `instruction_values`（予定のキー・`bin_number`・`instruction_value`） | 文字のまま |
| `T_JISSEKI`（予定のキー・`RUIKEI_DAISU`・`KEIYAKU_CD`・`HAIGO_NO`・`SHA_BAN`・`SEIZO_RYO`・`HATSU_JIKOKU`・`TOJITSU_RUIKEI_DAISU`） | `slips`（予定のキー・`slip_no`・`contract_code`・`mix_number`・`vehicle_number`・`quantity`・`departure_time`・`daily_slip_count`） | `quantity` は小数 2 桁にそろえる |
| `T_DOKAJU`（伝票のキー・`BATCH_NO`・`BIN_NO`・`RUIKEI_BATCH_NO`・`KEIRYO_JIKOKU`・`NERI_RYO`・`SETTEI_CHI`・`KEIRYO_CHI`・`HYOMENSUI_RITSU`） | `batches`（（伝票, バッチ数）ごとに 1 行: `daily_batch_count`・`weigh_time`・`batch_volume`）と `batch_lines`（`bin_number`・`setting_value`・`measured_value`・`surface_water_rate`） | バッチ単位の 3 値は 1 行にまとめる（ずれは `mismatch`）。`batch_volume` は小数 2 桁にそろえる。`surface_water_rate` の空は `NULL` |

- **10 進の変換**（`mapping.ts`）: 列の型が文字でなければ `type`。形は `decimalShape`、桁の補正は `toFixedDecimalText(text, places)`（`null` なら `shape`）。**補正した個数を、列の名前ごとに数える**（`paddedByColumn`）。比率の 0 判定は `decimalEquals(text, '0')`。`Number`・`parseFloat`・単項 `+` は使わない（ESLint）。

### 5.5 書き込み・書いた後の検査

- **書く順**（C9）: `bins`→`contracts`→`mixes`→`mix_bin_lines`→`company_settings`・`report_criteria`→`plans`→`instruction_values`→`slips`→`batches`→`batch_lines`。準備した文を、表ごとに 1 度だけ作って使い回す。
- **取引**: `runWriteTransaction` の 1 つ。`foreign_keys = ON` のまま（`PRAGMA foreign_keys = OFF` を使わない）。
- **書いた後の検査**（コミットの前）: ① `PRAGMA foreign_key_check` が 0 件、② 11 の表の件数が `counts.ts` の対応どおり（旧の件数と比べる。`M_SETTEI` は、読んだキーの数＝入れた項目の数）、③ `--expect-sample-counts` のとき、旧サンプルの件数（9・13・6・5・39・15・2・36・536）と一致。1 つでも違えば `mismatch` で取り消す。
- **例外の変換**: `sqliteError.ts` は、`SqliteError` の `code`（`SQLITE_CONSTRAINT_PRIMARYKEY`・`_UNIQUE`・`_FOREIGNKEY`・`_CHECK`・`_NOTNULL`）だけを見て、`duplicate`・`unique`・`orphan`・`range`・`null` に変える。**例外の `message` を読まない・捨てる**（値が含まれうる）。分かる範囲で、書いていた表と、直前の行のキー（書き手が持つ）を `Problem` に付ける。その他の例外は `unexpected`（終了コード 4。固定の文だけ）。

## 6. 突き合わせの設計

### 6.1 流れ

1. `args.ts`・`paths.ts`（取り込み先・正解データ・報告のパス）。
2. `truthLoad.ts`: 正解データを読む。Zod で形・`source`（`legacy-pdf`・`legacy-screen`・`legacy-manual` だけ）・値の長さ・行数を検査する。`source` が違う・ない場合は終了コード 3（NFR7.56）。ファイルは 64 MB まで。続けて `notation.ts` で表記を正規化し、`truthCheck.ts` で検算する（件数・書式・合計・`--truth-recheck`・6 伝票以上。不一致は終了コード 3）。
3. `workspace.ts`: 取り込み先 DB を閉じた状態でコピー（`.db`、あれば `-wal`・`-shm` も）。コピーの 11 の表の件数が元と同じか確かめる（違えば終了コード 2）。
4. **既定の経路**（`httpRoute.ts`）: `freePort.ts` で空きポートを探し、`startServer` を起動（§4）。乱数のパスワードでログインし、Cookie を持つ。出荷日の範囲（コピーの `slips` の最小〜最大から作る）ごとに、単位量計量印字記録を 1 回、全伝票の納入書を 1 回ずつ取る。`invalid_input`（上限）は範囲を半分にして再試行（`ranges.ts`）。**分け方は 2 段**: まず出荷日の範囲を半分に分け、1 日だけになっても超えるときは、u7 の GET の `shipNoFrom`・`shipNoTo`（文字列の出荷No）で半分に分ける。出荷No 1 つ（1〜999 の 1 つ）でも超える（1 つの出荷Noに伝票が上限より多い）ことは、u3〜u6 の規則（伝票の上限・予定ごとの伝票数）では起こらない想定外として、終了コード 3 で止める。**u7 の `warnings`**（帳票に出さなかったビンの警告）: 空でない伝票の数を `warningSlips` として要約に出す（比べた値には影響させない。出さなかったビンの値は比べていないので、`notCompared` にも、その項目数を足す）。u7 が帳票を作れなかった伝票（応答に現れない・エラー）は、`notCompared` に数え、要約と差の一覧（種類 `missing-in-new`）に出す。
5. **補助の経路**（`inProcess.ts`。正解に `pages` があるときだけ）: 同じコピーを `openDatabase` で開き、§4 の順に組み立て、`fit` の 2 つの値それぞれで `createReportModule(…, { layout: { ...DEFAULT_LAYOUT, fit } })` を作って、単位量計量印字記録を取る。読み取りだけ。
6. `compare.ts`・`pages.ts`: 比べる（§6.4）。
7. `diffReport.ts`: 差の一覧と要約。終了コードは §6.4 のとおり（0・1・5）。
8. 後始末: `RunningServer.stop()`・DB を閉じる・コピーとフォルダを消す（失敗しても。`finally`）。

### 6.2 既定の経路の安全

- `HOST=127.0.0.1`・`LOG_LEVEL=silent`・パスワードは `node:crypto` の乱数（メモリだけ。出力しない）。`ALLOWED_ORIGINS` は既定のまま（GET は Origin の確認の対象外）。外のホストへ通信しない（NFR8.76）。
- 起動の時間・ログインの時間は、NFR9.29 の 60 秒に含める。

### 6.3 正解データの取り出し（分岐）

| 分岐 | 内容 | 条件 | 依存 |
|---|---|---|---|
| **A（既定）: 依存を足さない** | 取り出し部品を作らない。正解データ（JSON）は、利用者が、旧アプリの画面・紙面（または PDF を目で見て）から**手で控える**。控えるのは、(a) 納入書は全件の主な項目、(b) 単位量計量印字記録は、小数桁 0〜4・複数ページ・不合格・バッチ 0/1/複数を含む **6 伝票以上**（NFR7.57 (2) の抜き取りと同じ選び方。控えられる範囲で、伝票を増やす）。`source` は `legacy-manual`。突き合わせは、控えた伝票だけを比べ、DB の伝票が正解にないものは「比べられなかった」として要約に出す（NFR7.51）。**`--allow-partial` は「途中経過の確認用」で、既定の運用にしない**。全伝票を控えるまで、比べた範囲が全体でない（N < M）ので、突き合わせは**成功（終了コード 0）にならない**（§6.4 の終了コード 5 か、`--allow-partial` なしなら 1）。控えは `truthCheck.ts` の検算（件数・書式・合計・`--truth-recheck` の二重の控え・6 伝票以上）を通る。表記の揺れは、`truthLoad.ts` が `notation.ts` で正規化する | 常に使える | なし |
| **B: PDF から機械的に取り出す** | `tools/reconcile/pdfExtract.ts` と、npm script `extract:truth` を足す。旧アプリの PDF（`local-data/truth-source/`）の文字を取り出し、`notation.ts` の表で正規化し、旧システムのレイアウトの位置（`TanniryoLayout.cs`・`NonyushoLayout.cs`）で行・列に割り当てて、`source: 'legacy-pdf'` の JSON を作る。**最初に 1 伝票で試し**、取り出せることを確かめてから、全件に使う。抜き取りの手の確認・件数・書式・旧 DB の入力との照合（NFR7.57）を併用 | **依頼者が、PDF を読む開発用の依存（名前・版・用途）を足すことを確認したあと**。確認前は、足さない・`pdfExtract.ts` を作らない | 新しい開発用の依存（`devDependencies`） |

- 分岐 B の確認が下りない場合・1 伝票の試しで取り出せない場合は、分岐 A のままにする。分岐 A では、**FR9.3（全件の一致）は、控えた伝票が全伝票に及ぶまで満たされない**。道具は、これを合格に見せない（N < M は終了コード 0 にならず、要約の先頭に「FR9.3 は未達。比べた N / DB の伝票 M」を固定の 1 行で毎回出す）。FR9.3 を満たすには、控えを全伝票に増やすか、分岐 B を使う。どちらにするかは、依頼者が決める（Assumptions）。
- 取り出し部品のあるなしで、`truthSchema.ts`・`compare.ts`・`notation.ts`・ほかの部品は変わらない（取り出しは、JSON を作る別の道具で、突き合わせの入力は JSON だけ）。

### 6.4 比べ方

- **値**: 行（単位量計量印字記録は、行の種類・バッチ数・列。納入書は項目名）を、キー（出荷日・出荷No・枝番・伝票No）で結び、**前後の空白を除いた文字の完全一致**で比べる。表記の違いの吸収は、`notation.ts` の表にあるものだけ（値を変えない正規化）を、`truthLoad.ts` が正解データの読み込み時に行う（分岐 A の手の控えも、分岐 B の取り出し結果も同じ。冪等）。`compare.ts` は、正規化済みの文字を完全一致で比べるだけで、新システム側の値は加工しない（NFR7.58）。不一致は `mismatch`、DB にあって正解にないものは `missing-in-truth`、正解にあって帳票にないものは `missing-in-new`。
- **完全性と終了コード**: 比べた値が 0 件なら 1。差・欠落があれば 1（`--allow-partial` の有無によらない）。差がなく、全伝票・全項目を比べたときだけ 0（`fullCoverage = true`）。差がなく、比べられなかった項目・伝票があるとき（N < M を含む）は、`--allow-partial` なしなら 1、あれば **5（一部だけ比べた）**。0 にはならない。要約の先頭に、固定の 1 行（0 のときは「全件を比べた」、1・5 のときは「FR9.3 は未達。比べた N / M」）を出し、合格と区別できるようにする。
- **ページ分け**: 正解に `pages` があるときだけ。ページ数・ページごとの（先頭の行・最後の行・計算式の有無）の整数の完全一致。既定の経路（`exact-integer`）の `pages` と、補助の経路の 2 方式を、全伝票で比べ、方式ごとの一致の伝票数を要約に出す。どちらの方式も合わない伝票は差の一覧に出す。補助の経路の `exact-integer` が、既定の経路と同じ `pages` を返すことを、毎回確かめる（食い違えば、組み立ての誤りとして終了コード 4）。
- **自己一致の拒否**: 正解データの `source` と、`tools/`・`tests/u8` に、新システムの出力から正解を書き出すコードがないこと（構造のテスト）。

### 6.5 差の報告

`Difference`: 伝票のキー・帳票の種類・項目（行の種類と列、または項目名）・バッチ数（あれば）・期待値・実測値・差の種類。標準出力に 200 件まで、`--report` があれば全件を報告のファイルへ（パスは `paths.ts` で検査。上書きしない・既存のファイルがあれば終了コード 2）。先頭に「この出力には、実在のデータが含まれうる。コミットしない」の 1 行。記録の仕組み（`pino`）には渡さない。

## 7. コマンドの引数・環境変数・終了コード

| コマンド | 引数 | 環境変数（引数が優先） |
|---|---|---|
| `import-legacy` | `--legacy <path>`・`--target <path>`・`--confirmed-fictional`（必須）・`--expect-sample-counts`・`--help` | `SHUKKA_LEGACY_DB`・`SHUKKA_IMPORT_TARGET` |
| `reconcile` | `--target <path>`・`--truth <path>`・`--truth-recheck <path>`（同じ伝票を別に控えた 2 つ目。あれば二重の控えの一致を検査）・`--report <path>`・`--allow-partial`（途中経過の確認用。成功にはならない）・`--help` | `SHUKKA_IMPORT_TARGET`・`SHUKKA_TRUTH` |

**整数の引数は持たない（N6）**: 引数はパス・フラグだけで、ポートや件数を利用者から受けない。ポートは `server.address()` が返す数、件数は `.length`・`COUNT(*)` の数、経過時間は `Date.now()` の引き算で、いずれも `number` のまま扱い、文字からの変換を書かない。そのため、`tools/**` に `Number(...)`・`parseInt`・単項 `+` の禁止を、例外なしで掛けられる。将来、整数の引数が要るときは、設計の変更として、`args.ts` の 1 関数（正規表現 `^(0|[1-9][0-9]{0,8})$` で検査した文字を `BigInt` 経由で読む）に限り、理由つきの許可注記を置く。

| 終了コード | 意味 | 例 |
|---|---|---|
| 0 | 成功 | 取り込み完了／突き合わせで差 0・**全件**比べた |
| 1 | 差・欠落あり | 値の不一致・伝票の欠落・比べた値が 0 件・ページ分けがどちらの方式も合わない・比べられなかった項目があり `--allow-partial` がない |
| 5 | 差はないが、一部だけ比べた | `--allow-partial` で、比べた伝票・項目が全体でない（FR9.3 は未達）。成功ではない |
| 2 | 使い方・場所の拒否・何も書いていない | 引数なし・禁止の場所・同一パス・取り込み先が空でない・`--confirmed-fictional` なし・旧 DB の横の `-wal`・`-journal`・`git check-ignore` が無視でない |
| 3 | データの失敗（取り込みは取り消し済み） | 表・列が足りない・形・孤児・一意・バッチ単位のずれ・件数の不一致・正解データの形・自己一致の拒否 |
| 4 | 想定外 | 道具のバグ・I/O の失敗（詳細は固定の文だけ。値を含まない） |

`package.json` の scripts: `import:legacy`（`node tools/import-legacy/main.ts`）・`compare:legacy`（`node tools/reconcile/main.ts`）。`--env-file` を付けない。分岐 B のときだけ `extract:truth` を足す。

## 8. 値を出さない出力（観察）

- `output.ts` の関数は、`Problem`・`ImportSummary`・`ReconcileSummary`（値を持たない型）だけを受ける。文字列の自由な引数を受ける関数を作らない（型で値を防ぐ）。`console.log` を、`tools/**` で ESLint の禁止にし、`output.ts` だけ許す（`no-console` の例外）。
- 例外の `message`・`cause` は、`ToolError` に写さない。`catch` した例外は、`code`（SQLite・Node の `code`）だけを見る。標準エラーには、固定の文と `Problem` だけ。
- **差の一覧だけが値を出す**（§6.5）。注意の行つき。報告のファイルは `local-data/` の下。
- **`REDACT_PATHS`（`src/server/logger.ts`）は変えない**。u8 は `pino` を使わず、起動する新システムは `silent`。u7 の 13 の名前で、帳票の値は記録に出ない（二重の守り）。
- 要約の項目は §3 の型のとおりに固定。

## 9. 性能の設計（NFR9.27〜9.29）

- 取り込み: 旧 DB は表ごとに 1 回の `SELECT`（全 9 回）を、検査と書き込みで 2 回読む（計 18 回。行ごとの問い合わせなし）。書き込みは準備した文の使い回し・1 取引。サンプルの規模で 5 秒以内の見込み（実際は 1 秒未満）。
- 規模の目安（NFR9.28。要件ではない）: 検査で持つのはキーとバッチ単位の値だけ。100,000 行で、時間とメモリを記録する。
- 突き合わせ: 起動 + ログイン + 単位量計量印字記録の取得（出荷日の範囲ごと）+ 納入書 36 回 + 比べる。u7 の目標（36 伝票で平均 1 秒以内・納入書 100 ミリ秒以内）の内側で、60 秒以内に収まる見込み。
- 上限を超える規模（501 伝票）は、`ranges.ts` が日付で分ける（範囲が分けられなければ終了コード 3）。

## 10. 信頼性の設計

- **後始末**: `workspace.ts` が、一時のフォルダを作り、`try/finally` で消す。プロセスの強制終了（`SIGINT`・`SIGTERM`）でも、消すよう、シグナルの処理を足す（それでも残った一時のフォルダは、次の実行の最初に、`local-data/` の下の、この道具の接頭辞（`.u8-tmp-`）のフォルダを、見つけて知らせる。自動では消さない）。
- **取り消し**: 取り込みは 1 取引。取引の外で作ったもの（取り込み先のファイル・一時のコピー）の後始末は、§5.1 の 10・11。
- **再実行**: 空の取り込み先にだけ入れる。2 回目は終了コード 2（何も変えない）。失敗後は取り込み先が空のままなので、旧 DB を直して、そのまま再実行できる。
- **突き合わせは、取り込み先を変えない**: 一時のコピーで起動する。取り込み先 DB のハッシュは、前後で同じ。

## 11. 既存ファイルへの変更点

| ファイル | 変更 | 理由（NFR） |
|---|---|---|
| `.gitignore` | `local-data/` を足す | NFR8.71。**コード生成の計画の、設定・環境の Step**。確かめは `git check-ignore` |
| `.prettierignore` | `local-data/` を足す（Prettier が実データを読まない） | NFR8.71 |
| `package.json` | scripts に `import:legacy`・`compare:legacy` を足す。依存は足さない（分岐 B のときだけ、依頼者の確認のあとに `devDependencies` へ） | T55・T61・NFR8.76 |
| `eslint.config.js` | (1) 10 進の禁止（`CALC_SYNTAX_BANS`・`SQL_TEMPLATE`）を持つ既存の区画（u3〜u7 の `files` の配列）に、`tools/**/*.ts`・`tests/u8/**/*.ts` を足す（新しい区画にせず、その配列に足す。flat config は同じ規則を後の区画で置き換えるため）。整数の引数を持たないので、例外は置かない（§7）。(2) **`no-restricted-imports` は、別の区画を足さず、既存の 2 つの区画の `patterns` に足す**: ① `files: ['src/**/*.{ts,tsx}']`（`src/calc/**` を除く）の区画の `patterns` に、`{ group: ['**/tools', '**/tools/**'], message: 'src/ から tools/ を読み込まない（NFR8.73）。' }` を、T15 の項（`**/calc/*`）と並べて足す。② `files: ['src/calc/**/*.ts']` の区画の `patterns` にも同じ項を足す（`src/calc` はこの区画で別に決まっているため、①の対象外）。ESLint のテスト（`lintRules.test.ts` と同じ作り）は、`src/**` から `tools/**` の import と、T15 の違反（`src/calc` の中身の直接の import）の**両方**が失敗することを確かめる。(3) `tools/**/*.ts`・`tests/u8/**/*.ts` に `globals.node`（既存の node 用の `files` の配列に足す）。(4) `no-console` は全体で `error` のまま。`tools/common/output.ts` だけ、独立した区画で `'no-console': 'off'` にする（出力は、この 1 ファイルを通す）。(5) `eval`・`Function` の禁止（`no-eval`・`no-new-func`・`no-implied-eval`。NFR8.74）を `tools/**` に | NFR1.14・NFR8.72・NFR8.73・NFR8.74 |
| `tsconfig.server.json` | `include` に `tools`・`tests/u8/{import,reconcile,guards,support,timing}` を足す。新しい `tsconfig.tools.json` は作らない（同じ厳しさで、`src/server` と型を共有できる。`npm run typecheck` に自動で入る） | T55・NFR6.9 |
| `vitest.config.ts` | (1) `coverage.include` に `tools/**/*.ts` を足し、`coverage.exclude` に `tools/**/main.ts` を足す（`src/web/main.tsx` と同じ扱い。`import.meta.main` のあと `process.exit` を呼ぶ入口は、単体テストで通せず、下限を押し下げるため）。**入口の `main.ts` は薄く保つ**（引数の受け取り・`run` の呼び出し・`process.exitCode` の設定だけ。10 行ほど。判断は `run.ts` の関数に置き、終了コードへの変換は `errors.ts` の関数でテストする）。入口の動きは、`child_process` で子プロセスとして 1 つだけ動かすテスト（終了コードと出力）で確かめる。(2) `thresholds` に `'tools/**': { lines: 80 }`。(3) `server` の project の `include` に `tests/u8/{import,reconcile,guards}/**/*.test.ts`。(4) `TIMING_SENSITIVE` に `tests/u8/timing/**/*.test.ts` | NFR6.9・T62 |
| `README.md` | 使い方の節（引数・環境変数・終了コード・置き場所・実行の順序） | NFR4.8 |
| `src/server/report/index.ts`（u7） | **変えるかもしれない**: `PageLayout`・`DEFAULT_LAYOUT` を公開する（`export` の追加だけ。動作は変えない）。変えずに、`tools/` が `layout.ts` を直接 import してもよい。コード生成で選ぶ。u7 のテストは、いずれの場合も変わらない見込み | NFR7.55 |
| `src/**`（そのほか）・`schema.ts`・`decimalCodec.ts`・`main.ts`・`logger.ts` | **変えない** | — |

## 12. 既存テストへの影響

- **ない見込み**（確かめた範囲）: `tools/` と `tests/u8/` は新規。`src` を変えない（u7 の `index.ts` の公開の追加だけが、あるかもしれない。既存テストは、その `export` に影響しない）。`eslint.config.js` の変更は、既存の区画の `files` の配列と `patterns` への**追加**（`tools/**` の足し込みと、`**/tools/**` の項）で、既存の規則の中身は変えない（T15 の項は残る）。既存の `src/**` の ESLint の結果が変わらないことを、`npm run lint` で確かめる。`vitest.config.ts` の変更は、新しい `include`・`thresholds` の追加。`tsconfig.server.json` は、`include` の追加。
- `npm run check` で、全体が通ること（既存テストの数が変わらず通ること）を、コード生成の最後に確かめる。
- 注意: `coverage.include` に `tools/**` を足すと、全体の行カバレッジに u8 のコードが入る。u8 のカバレッジが低いと、全体の下限（80%）に影響する。u8 に 80% の下限を別に置くのは、そのため。
- 時間のテストは `TIMING_SENSITIVE` に入るので、`server` の project から外れる（u3〜u7 と同じ）。

## 13. テスト戦略

**置き場所**: `tests/u8/import/`・`reconcile/`・`guards/`・`timing/`・`support/`。Vitest の `server` project（node）。時間のテストは `timing` project。テストの値は、すべて架空（`C0001`・`テスト施工`・`M1`・`TEST-01` と手で決めた数）。

**support（部品）**:
- `legacyDb.ts`: 旧 DB の見本を作る。一時のフォルダに、旧システムの表の構造（§5.4 の名前。`DbInit.cs` の定義と同じ列・型）で SQLite を作り、架空の値を入れる。小さい例（1 予定・1 伝票・2 バッチ。ビン 4〜5 本）と、サンプルと同じ件数の形（9・13・6・5・39・15・2・36・536）と、壊れた見本（各ケース）を作れる。
- `handTruth.ts`: **手で計算した**正解データ（上の小さい例の、期待の文字をテストに直接書いたもの。新システムの出力から作らない）。
- `tmpRepo.ts`: 禁止の場所・無視の確認を再現するための、一時の Git リポジトリ（`git init`・`.gitignore`）を作る。
- `runTool.ts`: 道具の `run` 関数を呼び、標準出力・標準エラー・終了コードを集める（出力に値が出ないことの検査に使う）。

**取り込み（import/）**:
- 通し: 小さい例で取り込み、11 の表の内容が、手で決めた期待どおり（比率 0 → `NULL`、`3.30` が `3.30`、`12.5` → `12.50` の補正と個数）。サンプルの形（536 行）で、件数が一致し、`--expect-sample-counts` が通る。
- 失敗系（各ケースで、何も書かれず・終了コード 3・理由の種類とキーが出て・値が出ない）: 孤児（外部キーごと）・主キーの重複・`bins.bin_symbol` の大文字小文字違い・`plans (出荷日, 契約, 配合)` の重複・当日伝票累計台数の重複・当日累計バッチ数の重複・バッチ単位の値のずれ・必須の欠け・不正な小数（文字・桁あふれ・空・`NULL`・範囲外）・数として保存された 10 進・表や列が足りない・件数の不一致。
- 取り消し: 最後の表の途中で失敗させて、すべての表が空・道具が作ったファイルが残らない。書き込み中の制約違反（事前の検査を外した状態）が終了コード 3・`duplicate`。
- 再実行: 失敗後に旧 DB を直して成功する。成功後の 2 回目は終了コード 2・行数が変わらない。
- 網羅の見張り: `constraints.ts` の一覧が、`schema.ts` の実際の主キー・`UNIQUE`・外部キーの現在の数と一致する。

**守り（guards/）**:
- パス: 引数・環境変数なし → 終了コード 2 で何も開かない。禁止の場所（`src`・`tests`・`tools`・`aidlc`・根の直下）・`..`・シンボリックリンク → 終了コード 2。同一パス → 2。`git check-ignore` が 0 でない場所（`tmpRepo.ts`）→ 2。`local-data/`・`data/` の下・リポジトリの外は通る。
- `--confirmed-fictional` なし → 終了コード 2・何も読まない。
- 旧 DB: 取り込みの前後で、ハッシュ・大きさ・変更時刻が同じ。読み取り専用の属性でも成功。横に `-wal`・`-journal` → 終了コード 2・コピーなし。終了後に一時のフォルダが残らない（失敗・取り消しでも）。
- 値が出ない: 特徴のある架空の目印の文字列を、各ケースの値に入れて、全出力（標準出力・標準エラー・要約）に目印が出ない（差の一覧は例外で、注意の行がある）。
- 自己一致の拒否: `source` がない・`new-system` の正解データが終了コード 3。
- 構造（文字の検査）: `tools/` に、ドライブ文字つきのパス・`shukka.db` の語・`eval`・`new Function`・`import(`・`DELETE`・`DROP`・`TRUNCATE`・`PRAGMA foreign_keys = OFF`・旧 DB のパスを `new Database(` に渡す箇所・`truth` を書き出す処理がない。`src/**` に `tools/` の import がない。`package.json` の依存が増えていない。`git ls-files` に `*.db`・`*.sqlite` がない。
- ESLint の規則のテスト（u7 の `lintRules.test.ts` と同じ作り）: `tools/**` で `Number(...)`・`parseFloat`・単項 `+`・`.toNumber()` が失敗する。`src/**` から `tools/**` の import が失敗し、同時に T15 の違反（`src/calc/*` の直接の import）も失敗する（置き換わりで T15 が消えていないこと）。`src/calc/**` から `tools/**` の import も失敗する。`tools/common/output.ts` 以外の `console.log` が失敗する。
- 入口: `main.ts` を子プロセスで 1 つ動かし、終了コードと出力を確かめる（引数なしで 2）。
- 置き場所（N4）: `git` が使えない状態（`PATH` を空にした子プロセス）で、根の中の `local-data/` が終了コード 2。根の外で、別の Git 作業ツリーの中の、無視されていない場所が終了コード 2。どの作業ツリーにも入らない場所は、通って「無視の確認はしていない」の 1 行が出る。
- NOCASE（N3）: `C0001` と `c0001` は `duplicate`、全角の `Ｃ0001` と `ｃ0001` は重複としない（表も別物として受け入れる）。

**突き合わせ（reconcile/）**:
- 通し: 小さい例の旧 DB を取り込み → 手で計算した正解データと突き合わせ → **差 0・終了コード 0**。続けて、正解データの 1 つの値を 1 桁だけ変えて**差を検出**（終了コード 1。伝票・項目・期待値・実測値・差の種類が出る）。桁数だけ違う値（`3.3` と `3.30`）・符号違いも差。
- 完全性: 伝票の欠落（両方向）・項目の欠落・比べた値が 0 件 → 終了コード 1。**N < M（控えた伝票が DB の伝票より少ない）は、`--allow-partial` なしで 1、あれば 5（0 にならない）。要約の先頭に「FR9.3 は未達。比べた N / M」の固定の 1 行**。全件を比べて差 0 のときだけ 0。
- 正解データの検算（`truthCheck.ts`）: 件数の宣言と実際が合わない・桁の書式違反・合計の不一致・`--truth-recheck` の 2 つの控えの不一致・6 伝票に満たない控えが、それぞれ終了コード 3。表記の揺れ（全角の数字・桁区切りなど、`notation.ts` の表にあるもの）は、正規化されて一致し、表にない違いは差になる（分岐 A の手の控えで確かめる）。
- 範囲の分割（N5）: 501 伝票の見本で、日付で分かれて全件が比べられる。1 日が 500 伝票を超える見本で、出荷Noで分かれて比べられる。1 つの出荷Noでも超える見本は終了コード 3。`warnings` が空でない伝票の数が `warningSlips` に出る。帳票が作れない伝票が `notCompared` に数えられる。
- 取り込み先を変えない: 突き合わせの前後でハッシュが同じ。終了後に一時のフォルダが残らない（差があった場合・失敗でも）。`-wal` が残った取り込み先のコピーでも、11 の表の件数が元と同じ。
- ページ分け: ページ情報つきの正解で、合う方式が要約に出る。どちらも合わない見本で終了コード 1。ページ情報のない正解では、飛ばした旨が要約に出る。補助の経路の `exact-integer` が、既定の経路と同じ `pages`。
- 差の報告: 200 件を超える差で、画面が 200 件・要約に総数・報告のファイルに全件（置き場所の検査・上書きしない）。
- 分岐 B のとき（依存が下りたら）: 架空の PDF の見本（テストの中で作る）から行・列・文字を取り出せる。件数・書式・入力照合の検算が、不一致の見本で失敗する。

**時間（timing/。直列）**: NFR9.27（サンプルの規模の取り込み 5 秒以内・20 回の最大）、NFR9.29（36 伝票の突き合わせ 60 秒以内）、NFR9.28（100,000 行の見本の取り込み。時間とメモリを記録し、目安を超えても失敗にしない）。

**手の確認（Build and Test）**: 実サンプルの取り込み前の目視（NFR8.75）・取り込み → 突き合わせ（利用者の正解データ）。分岐 A の控えは、6 伝票以上と区分の網羅（小数桁 0〜4・複数ページ・不合格・バッチ 0/1/複数）を、利用者が満たす手順で行い、道具の検算（`truthCheck.ts`）と `--truth-recheck` の二重の控えを通す。結果は、件数と一致・不一致の数だけを `code-summary.md` に書き、**FR9.3 が全件か控えた範囲かを、要約の「比べた N / M」で明記する**。

## 14. NFR 要件を満たす設計の対応表

| NFR | 満たす設計（部品） | 確かめるテスト |
|---|---|---|
| NFR1.14 | `mapping.ts`・`compare.ts`・`writer.ts`（10 進は文字のまま。型が文字でなければ `type`）。ESLint（§11） | import/ 失敗系（数として保存された 10 進）・guards/ ESLint の規則 |
| NFR1.15 | `mapping.ts`（比率 0 → `NULL`。ほかは文字のまま） | import/ 通し（`0`・`0.0`・`0.00`・空・`NULL`・`0.5`・`3.30`） |
| NFR1.16 | `mapping.ts`（桁の補正だけ許す）・`validate.ts`（ずれは失敗・50 件まで・値なし）・`paddedByColumn` | import/ 失敗系・補正の個数 |
| NFR2.17 | `constraints.ts`・`validate.ts`・`sqliteError.ts`（§5.3） | import/ 失敗系（全ケース）・網羅の見張り |
| NFR2.18 | `counts.ts`・`postCheck.ts` | import/ 通し・件数の不一致・`--expect-sample-counts` |
| NFR2.19 | `run.ts`（`runWriteTransaction` の 1 取引）・ファイルの後始末 | import/ 取り消し |
| NFR2.20 | `paths.ts`/`run.ts`（空の取り込み先にだけ入れる） | import/ 再実行 |
| NFR2.21 | `postCheck.ts`・`sqliteError.ts`（`foreign_keys = ON` のまま） | import/ 取り消し・構造（`PRAGMA foreign_keys = OFF` がない） |
| NFR4.8 | `args.ts`（`--help`）・`README.md` | 手の確認（引数なしで使い方が出る・README の節）。guards/ 引数なし |
| NFR6.9 | `vitest.config.ts`（`tools/**` の下限 80%） | `npm run check` |
| NFR6.10 | §13 全体 | tests/u8 |
| NFR7.50 | `exitCodes.ts`・`errors.ts`・`main.ts` の変換（0〜5） | guards/ と各 run の終了コード（0/1/2/3/4/5 を 1 つずつ） |
| NFR7.51 | `compare.ts`（欠落・0 件・`--allow-partial` は 5 で 0 にならない・要約の先頭の固定行） | reconcile/ 完全性 |
| NFR7.52 | `compare.ts`（文字の完全一致） | reconcile/ 通し（差の検出） |
| NFR7.53 | `diffReport.ts` | reconcile/ 差の報告 |
| NFR7.54 | `workspace.ts`・`httpRoute.ts`（一時のコピー・後始末・`-wal` 同居） | reconcile/ 取り込み先を変えない |
| NFR7.55 | `inProcess.ts`・`pages.ts`（既定の経路 + 補助の経路。`hooks.layout`） | reconcile/ ページ分け |
| NFR7.56 | `truthLoad.ts`・`truthSchema.ts`（`source` の検査）・構造のテスト | guards/ 自己一致の拒否 |
| NFR7.57 | §6.3（分岐 A 既定: 手の控え。分岐 B: 取り出し部品）。検算は両分岐とも `truthCheck.ts`（件数・書式・合計・二重の控え・6 伝票以上） | reconcile/ 正解データの検算。手の確認（Build and Test）。分岐 B のとき reconcile/ 取り出し |
| NFR7.58 | `notation.ts`（表と、値を変えない正規化）。呼び手は `truthLoad.ts`（分岐 A・B とも読み込み時） | reconcile/ 通し・表にない違いは差 |
| NFR8.67 | `args.ts`・`paths.ts`（既定なし） | guards/ パス・構造（ドライブ文字・`shukka.db`） |
| NFR8.68 | `httpRoute.ts`（乱数のパスワード・`.env` を読まない・`--env-file` なし） | guards/ 値が出ない（パスワードが出力にない）・構造 |
| NFR8.69 | `legacyCopy.ts`・`legacyReader.ts`（旧 DB を SQLite で開かない・コピーを読む） | guards/ 旧 DB・構造 |
| NFR8.70 | `paths.ts`（空の確認・同一パス）・`run.ts` | guards/ パス・import/ 再実行 |
| NFR8.71 | `paths.ts`・`gitIgnore.ts`（実体・許可・`git check-ignore`。git 不可は根の中を拒否・根の外は別作業ツリーなら確認）。`.gitignore`・`.prettierignore` | guards/ パス（`tmpRepo.ts`） |
| NFR8.72 | `output.ts`（値を受けない型）・`errors.ts`・`sqliteError.ts`（例外の文を捨てる）・`diffReport.ts`（注意の行） | guards/ 値が出ない |
| NFR8.73 | ESLint の `no-restricted-imports`（既存の `src/**`・`src/calc/**` の区画の `patterns` に `**/tools/**` を足す。別区画にしない）。`tools/` の配置 | guards/ ESLint・構造（`src` に `tools` の import がない）・`dist` の確認 |
| NFR8.74 | `args.ts`・`legacyReader.ts`・`truthLoad.ts`（Zod・表と列の確認・大きさ） | guards/ 引数・import/ 表や列が足りない・正解データの形・構造（`eval` なし） |
| NFR8.75 | `--confirmed-fictional`（`args.ts`/`run.ts`）・`tests/u8` の見本を作る部品・`git ls-files` | guards/（フラグなし・追跡されるファイル） |
| NFR8.76 | `httpRoute.ts`（`127.0.0.1` だけ）。新しい依存なし（分岐 B のときは依頼者の確認） | guards/ 構造（相手が `127.0.0.1` だけ・依存の一覧） |
| NFR8.77 | `output.ts`・`ImportSummary`・`ReconcileSummary` | guards/ 値が出ない（要約の項目の固定） |
| NFR9.27 | §9（表ごとに 1 回の SELECT・準備した文・1 取引） | timing/ |
| NFR9.28 | §5.1 の 7（キーとバッチ単位の値だけを持つ）。要件にない目安 | timing/（記録だけ） |
| NFR9.29 | §6.1・`ranges.ts` | timing/ |

## 15. 実装の順序の見通し

1. 設定と骨組み: `.gitignore`・`.prettierignore`・`package.json` の scripts・`eslint.config.js`・`tsconfig.server.json`・`vitest.config.ts`・`tools/`・`tests/u8/` の骨組み。`common/`（`args.ts`・`paths.ts`・`gitIgnore.ts`・`output.ts`・`errors.ts`・`exitCodes.ts`・`workspace.ts`）。守りのテスト（パス・値が出ない・構造・ESLint）。
2. 取り込みの純粋な部品: `legacySchema.ts`・`mapping.ts`・`constraints.ts`・`validate.ts`（データベースなし／小さな SQLite）。そのテスト（変換・失敗系）。
3. 取り込みの流れ: `legacyCopy.ts`・`legacyReader.ts`・`writer.ts`・`postCheck.ts`・`sqliteError.ts`・`run.ts`・`main.ts`。`support/legacyDb.ts`。取り込みのテスト（通し・取り消し・再実行・件数）。
4. 突き合わせの部品: `truthSchema.ts`・`truthLoad.ts`・`truthCheck.ts`・`notation.ts`・`compare.ts`・`diffReport.ts`・`ranges.ts`。そのテスト（`handTruth.ts`）。
5. 突き合わせの経路: `httpRoute.ts`・`freePort.ts`・`inProcess.ts`・`pages.ts`・`run.ts`・`main.ts`。通しのテスト（取り込み → 突き合わせ → 差の検出）。
6. 時間のテスト。`README.md`。`npm run check`。
7. 実サンプルでの実行（Build and Test。利用者の作業）。分岐 B（PDF の取り出し）は、依頼者の確認が下り、1 伝票の試しが通ったときだけ、別の Step として足す。

## Sources

- `functional-spec`: u8 には機能設計の段がなく、この成果物は存在しない。機能の定義は `requirements.md` の FR9 と `stories.md` の US8.1・US8.2 で代え、機能の細部（列の対応・変換・正解データの形）は、このユニットの `nfr-requirements/` と、この文書の §5・§6 に置いた。performance・scalability・reliability・observability の各 requirements も、同じ理由で、専用のファイルを持たず、`security-requirements.md`（§3〜§6 の節）に入っている。
- `nfr-requirements/security-requirements.md`・`tech-stack-decisions.md`・`traceability.json`（このユニット。確定版）。`contract-summary.md`（C2・C3・C8・C9）。`requirements.md`（FR9.1〜FR9.3）・`stories.md`（US8.1・US8.2）。
- u7 の `nfr-design/`（手本）、`src/server/report/`（`index.ts`・`module.ts`・`reportService.ts`・`sources.ts`・`layout.ts`・`types.ts`）、`src/server/main.ts`・`config.ts`・`db/database.ts`・`db/schema.ts`・`db/decimalCodec.ts`・`identity/routes.ts`・`identity/initialUsers.ts`、`eslint.config.js`・`vitest.config.ts`・`tsconfig.server.json`・`package.json`・`.gitignore`・`.prettierignore`。
- 旧システム（読み取りだけ）: `DbInit.cs`・`Settei.cs`（表名・列名・設定のキー）、`FrmNonyushoPreview.cs`・`FrmTanniryoPreview.cs`・`NonyushoPrint.cs`（出力の機能）。値・サンプルデータは見ていない。

## Assumptions & Open Questions

- **FR9.3 は「全 36 伝票の全件の一致」を求める。分岐 A（手の控え。既定）では、控えた伝票が全伝票に及ぶまで、これを満たせない。** 道具は、一部だけ比べた結果を成功にしない（終了コード 0 にならず、`--allow-partial` は 5。要約の先頭に「FR9.3 は未達。比べた N / M」を毎回出す）。満たす道は 2 つ: 全 36 伝票を手で控える（利用者の手間。`truthCheck.ts` と二重の控えで誤りを防ぐ）か、分岐 B（PDF から取り出す。新しい開発用の依存が要る。1 伝票の試しが通ることが条件）。**依頼者が、(1) どちらで FR9.3 を満たすか、(2) 満たさないまま（6 伝票以上の抜き取りだけ）とするなら、FR9.3 の未達を了解するか、を確認する点**。[assumption]
- 突き合わせの終了コードに 5（一部だけ比べた）を足したので、`nfr-requirements/security-requirements.md` の NFR7.50・NFR7.51 の文言を合わせた（0 にできる条件を外した）。[assumption]
- 引数に整数を持たない（パスとフラグだけ）ので、`tools/**` の `Number` 禁止に例外を置かない。整数の引数が要る変更は、設計の変更として扱う（§7）。[assumption]
- `M_SETTEI` の `HANTEI_KIJUN_<区分>`（1〜6）と、`report_criteria` の 6 つの列（セメント・混和材・水・細骨材・粗骨材・薬剤）の順序の対応は、新システムの区分の定義（u3）から推定した。コード生成で、u3 のコードを読んで確かめる。[assumption]
- 補助の経路が使う `PageLayout`・`DEFAULT_LAYOUT` は、u7 の `index.ts` が公開していない。`index.ts` に `export` を足すか、`layout.ts` を直接 import するかは、コード生成で決める（u7 の動作は変えない）。[assumption]
- `startServer` の `webRoot` は、`registerSpa` が `existsSync(webRoot)` で分岐し、存在しなくても起動できることを確かめた（空の一時のフォルダを渡す）。
- 旧システムの日付・時刻の文字の形（`YYYY-MM-DD`・`HH:MM` か）は、値を見ていないので、確かめていない。形が違えば `shape` で止まる（取り込みは安全側）。止まったときは、依頼者と、補正の範囲を決める。[assumption]
- 取り込み先の `schema.ts` の `CHECK` の条件を、`validate.ts` に写す（§5.3）。写しと表のずれを、テストで見張るが、`schema.ts` が変わるたびに写しの見直しが要る。[assumption]
- NFR9.27 の「旧 DB の読み出しは全 9 回」は、この設計では、表ごとに検査と書き込みの 2 回（計 18 回）に読み替える（メモリにキーだけを持つため。NFR9.28）。要点は、問い合わせの回数が、伝票・行の数によらず一定であること。時間のテストは、18 回で一定であることを確かめる。[assumption]
- シグナル（`SIGINT`・`SIGTERM`）での強制終了で、一時のフォルダが残りうる。次回の実行で知らせるだけにして、自動では消さない（実データのコピーを、確認なしに消さないため）。[assumption]
