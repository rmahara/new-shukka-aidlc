# 信頼性の設計 — u5-shipping-record

元になった資料: `nfr-requirements/reliability-requirements.md`（NFR7.28〜NFR7.33・NFR1.10・NFR6.6）、`functional-design/rules.md`（BR40.3・BR41.1〜BR41.4・BR42.1・BR43.1〜BR43.3）、`entities.md`（保存先の決まり）、u3・u4 の `reliability-design.md`（書き込みの型・起動の確認）。

## 1. 書き込みの型（NFR7.28・NFR7.29・NFR7.32）

すべての書き込みは、u3・u4 と同じ型で行う: 入力の検査（取引の外）→ 取引（`runWriteTransaction`。u5 は `slipWriteTransaction` で包む。scalability-design §3）の中: 存在の確認・採番・見張りの数え・保存 → 結果。業務の失敗は、取引の中で `Result` を返す（保存の前なので、何も変わらずに取引が終わる）。想定外の失敗は `StoreError` で包み、unexpected（500）。

| 操作 | 取引の中で行うこと |
|---|---|
| 登録 | 予定の存在（u4 の C4 `getPlan`。BR40.3。なければ conflict）→ 契約・配合を予定から写す → 伝票No の採番（BR41.1）→ 当日伝票累計台数の採番（BR41.2）→ 伝票の挿入 |
| 修正 | 伝票の存在（なければ not_found）→ 3 項目（車番・製造量・発時刻）の更新（BR42.1） |
| 削除 | 伝票の存在 → バッチの件数（`SlipUsagePort.usage`。BR43.1）→ 0 なら削除（残りの番号は振り直さない。BR41.3） |

番号が消費されるのは、挿入が成功したときだけ（採番は `MAX` の読み出しで、番号の表を持たないため、失敗しても番号は動かない）。登録の同時の扱い（取引の中の確認と、制約への裏付け）は、scalability-design §2・§3 のとおり。失敗のテスト: 登録の挿入（`beforeInsert` の差し込みで例外）に失敗を差し込み、伝票が残らず、次の登録が同じ番号になること。修正の途中の失敗で、元の値が残ること。

テスト用の差し込み（`hooks`）: `createSlipModule` の最後の引数。`afterChecks`（登録の取引の中、予定の確認のあと・採番の前）・`beforeInsert`（採番のあと・挿入の前）。本番は渡さない。`today`（「今日」の差し替え。T38）も同じ引数に入れる。

## 2. 10 進の値（NFR1.10）

- 製造量: 検査（`checkDecimal`・`DecimalCodec`）→ 小数 2 桁にそろえた文字（`4` → `4.00`）で保存・返却。u4 が `src/server/db/decimalCodec.ts` に足した `isPositiveDecimal`・`toFixedDecimalText` を使う（decimal.js。`Number` を使わない）。上限 99.99 は、`decimalCompare(値, '99.99')` が 0 以下であることで確かめる（u3 の `isAtMost`・`isPositive` は u3 の入口に出ていないので使わず、u1 の `db/decimalCodec.ts` の `decimalCompare`・`isPositiveDecimal` を使う）。
- 保存先の CHECK も、文字のまま比べる: 書式（`GLOB '[0-9].[0-9][0-9]'` か `'[0-9][0-9].[0-9][0-9]'`）と、`0.00`・`00.00` でないこと（`CAST AS REAL` を使わない。u4 の予定数量の CHECK との違い）。
- 取り込み（u8）は、元の文字を正規化して入れる。

## 3. 保存先の準備（NFR7.30）

`ensureSchema`（u1・u3・u4 の続き。`src/server/db/schema.ts`）に、slips の `CREATE TABLE IF NOT EXISTS` を、予定の表（plans）のあとに足す（外部キーの参照先のため）。追加の索引は持たない（T34）。制約: 主キー・一意（出荷日, 当日伝票累計台数）・CHECK（出荷No 1〜999・枝番 1〜99・伝票No 1〜999・当日伝票累計台数 1〜9999・車番 1〜10 文字・製造量の形・発時刻の形と範囲〔`GLOB '[0-2][0-9]:[0-5][0-9]' AND departure_time <= '23:59'`。形だけでは `29:00` が通るため、u4 の予定の開始時刻と同じく上限を併記する〕）・外部キー（予定への RESTRICT）。契約コード・配合番号の列は `COLLATE NOCASE`（外部キーは持たない）。空のデータベースと既存のデータベースの両方で起動できること、アプリを通さない書き込み（重複・範囲外・存在しない予定）を制約が拒否すること、伝票がある予定を直接消そうとして外部キーが拒否すること、範囲外の時刻（`24:00`・`29:00`）を直接入れて CHECK が拒否すること、をテストする。

バックアップ（NFR7.33）: データベースのファイルは、アプリを止めてからファイルごとコピーする。README（u3 で書いた 1 行）が、u5 の表も含めて、そのまま当てはまる。u5 は README を変えない（確かめ方は、README にその 1 行があること）。

## 4. 見張りの登録と起動の確認（NFR7.31）

- u5 は、u4 の口 `PlanUsagePort`（`src/server/plan/usagePort.ts`）に、`PlanUsageGuard`（`registrant: 'u5'`・`countUsages(planKey)`・`countMany(planKeys)`）を登録する（`registerSlipGuards(planPort, slip)`。`src/server/slip/index.ts`）。見張りは同期の関数で、同じ接続を使い、読むだけ。件数は「出荷実績」（`USED_BY.shippingRecord`）で返す。u3 の口には登録しない（C7）。
- u5 の口 `SlipUsagePort`（`src/server/slip/usagePort.ts`。u4 の `usagePort.ts` と同じ作り）: `register(guard)`・`usage(slipKey)`・`registrants()`。見張りは `SlipUsageGuard` で、`{ registrant, countUsages(slipKey) }`（バッチの件数を「動荷重」で返す。u6 が登録する）。件数を足し合わせ、0 件を除く（u4 の `mergeCounts` を使う）。
- 伝票のキーの文字は `{出荷日}/{出荷No}/{枝番}/{伝票No}`（0 埋めなし）。`formatSlipKey`・`parseSlipKey` を `src/server/slip/slipKey.ts` に置き、`index.ts` から公開する。解析できない文字は例外にせず、数えない（`parseSlipKey` は null を返す）。数字の変換は、u4 の `digitsToInt`（桁を足す）を使う。u5 が使う u4 の部品のうち、公開の入口（`src/server/plan/index.ts`）に出ていない `digitsToInt`・`isValidShipDate`・`formatNumbers`・`mergeCounts`（と、T38 の `localToday`・`Today`）は、u4 の入口へ再公開する（export の追加だけ。挙動は変えない。u5 のコード生成で行う）。奥のファイル（`plan/planKey.ts` など）を直接読み込まない。u3 の入口は変えない。
- u5 の起動の確認（`verifySlipPortRegistrations(port, logger, builtInUnits, expected = SLIP_PORT_EXPECTED)`。`src/server/slip/portCheck.ts`）: `SLIP_PORT_EXPECTED = ['u6']` のうち、組み込みの一覧にあるものが登録されていなければ、`SlipPortCheckError`（`missing` を持つ。`PlanPortCheckError` と同じ形）を投げて起動を止める。u6 を作るまでは、一覧に `u6` がなく、確認の対象に入らない。

### 起動の組み立て（u5 の部品を、アプリに組み込む）

u4 の `createPlanModule` と同じ作りで、`createSlipModule(db, master, plan, slipPort, hooks?)`（`src/server/slip/module.ts`）が、ストア・サービス・参照・見張りを組み立てる。`SlipModule` は `{ slips, reference, port, guard }`（`slips`: SlipService、`reference`: SlipReference〔C5〕、`port`: `SlipUsagePort`、`guard`: u4 の口に登録する `PlanUsageGuard`）。起動の手順（`main.ts`）は次のとおり変える。
1. u4 の `plan` を作ったあと、`const slip = createSlipModule(db, master, plan, createSlipUsagePort())` を作る。
2. u5 の見張りを u4 の口に登録する: `registerSlipGuards(plan.port, slip)`。u4 と同じく、`options.builtInUnits` が渡されていないときだけ登録する（テストが一覧を決めたときは、登録もそのテストが決める）。
3. `buildApp` に `slip: slip` を渡す（`AppDeps` に `slip?: SlipModule` を足す。渡されたときだけ `registerSlipRoutes` で操作を登録する）。
4. 起動の手順の最後（待ち受ける前）に、`verifyGuardRegistrations`（u3）・`verifyPlanPortRegistrations`（u4）・`verifySlipPortRegistrations(slip.port, logger, builtInUnits)`（u5）を、この順に呼ぶ。見張りの登録（2）は、u4 の確認より前。
5. 起動の失敗の理由を標準エラーに出す `reasonOf`（`main.ts`）の、`error.name` の一覧に `SlipPortCheckError` を足す。足し忘れると、理由が「起動に失敗しました。詳細は…」の一般の文になる。
6. `main.ts` の組み込みの一覧を、`[...BUILT_IN_UNITS, PLAN_UNIT, SLIP_UNIT]` にする。`SLIP_UNIT = 'u5'` は `src/server/slip/index.ts` が公開する（u4 の `PLAN_UNIT` と同じ形）。

### `BUILT_IN_UNITS` に足さない理由（u4 の前例と同じ問題が起きる）

`src/server/master/guardCheck.ts` の `BUILT_IN_UNITS` は `[]` で、u3（`tests/u3/server/guard.test.ts`）と u4（`tests/u4/server/guard.test.ts`）のテストが、`expect(BUILT_IN_UNITS).toEqual([])` で縛っている。u5 を足すと、この 2 つのテストを書き換えることになる。u5 は u3 の `EXPECTED_REGISTRANTS` に入っていない（u3 の口には登録しない）ので、足しても u3 の確認は変わらず、効果もない。u4 の `verifyPlanPortRegistrations` が `u5` を確認するのは、`main.ts` が一覧を明示して渡すとき（既定の一覧では、`BUILT_IN_UNITS` が空なので確認されない）。したがって、u4 の前例（`PLAN_UNIT`）のとおり、`main.ts` の一覧に `SLIP_UNIT` を足す形にする。
- 起動の確認のテスト（u5 の確認が止めること）: 一覧に `u6` を入れると、u3 の `verifyGuardRegistrations` が先に動き、`EXPECTED_REGISTRANTS.Bin` に `u6` があるので、`GuardCheckError`（`u6:Bin`）で先に止まる。u5 の確認（`SlipPortCheckError`）に届かせるには、`registerGuards`（`StartOptions`）で `u6` の Bin の見張りを先に登録する。その上で、u5 の口に `u6` の登録がなければ `SlipPortCheckError` で止まる。成功側の対照（`u6` を入れて登録があれば起動する）は、u5 の口が `main.ts` の中で作られ、テストから見張りを登録する差し込みがないので、起動のテストでは書けない。代わりに、`createSlipModule` に直接 `u6` の代わりの見張りを登録して、`verifySlipPortRegistrations` が通ることを確かめる。`StartOptions` に差し込みを足すのは、u6 を作るときにする。
- 足し忘れの検出: 一覧を渡さない起動（既定）で、伝票を持つ予定の削除が in_use（409）になるテスト（u5 の見張りが登録されている）。足し忘れても、外部キー（RESTRICT）が、伝票がある予定の削除を保存先で止める（ただし、そのときの応答は in_use ではなく unexpected になるので、テストで検出する）。
- `u6` は一覧に入れない（u6 を作るときに、`main.ts` の一覧に足す。そのとき u5 の確認が、`u6` の登録を求める）。

### 見張りの 2 つの形

u3 の `DeletionGuard`（u3 の口に登録。u4 が作る）、u4 の `PlanUsageGuard`（u4 の口に登録。u5 が作る）、u5 の `SlipUsageGuard`（u5 の口に登録。u6 が作る）は、別の型・別の口で、互いを拡張しない。u5 は、2 つの型に関わる: u4 の `PlanUsageGuard` を作って登録し、u5 の `SlipUsageGuard` を受ける口を持つ。

## 5. 失敗の範囲

失敗の単位は 2 つ: ①1 つの要求（取引が取り消され、何も変わらない）、②プロセス全体（起動の失敗: 表の準備・見張りの確認）。u5 の失敗は、u3 のマスタ・u4 の予定の保存に影響しない（読むだけの参照と、登録された見張りの呼び出しだけで結ばれる）。u5 の見張りが例外になったとき、u4 の削除（予定・契約・配合）は unexpected になり、何も削除されない（安全側に倒れる）。

## 6. 品質の下限（NFR6.6）

`vitest.config.ts` の変更は 3 か所: ①`coverage.thresholds` に、`src/server/slip/**`・`src/web/slip/**` の行 80% の下限を 2 行足す。②`TIMING_SENSITIVE` に `tests/u5/timing/**/*.test.ts` を足す（`timing` project の include は `TIMING_SENSITIVE` を使うため、別に足さない）。③`server` project の include に `tests/u5/server/**/*.test.ts`、`web` project の include に `tests/u5/web/**/*.test.{ts,tsx}` を足す。

## Sources

- `reliability-requirements.md`。u3・u4 の `reliability-design.md`。`src/server/main.ts`・`src/server/plan/portCheck.ts`・`src/server/plan/usagePort.ts`・`src/server/master/guardCheck.ts`。

## Assumptions & Open Questions

- `SlipUsagePort`・`createSlipModule` などの名前・関数の形は、コード生成の計画で確かめる。[assumption]
- 取り込み（u8）が伝票を直接入れるとき、(出荷日, 当日伝票累計台数) の一意と、予定の存在（外部キー）を満たす順序（予定を先に入れる）が要る。u8 の設計で確かめる。[assumption]
