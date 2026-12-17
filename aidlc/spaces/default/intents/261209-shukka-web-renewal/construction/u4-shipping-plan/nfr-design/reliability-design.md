# 信頼性の設計 — u4-shipping-plan

元になった資料: `nfr-requirements/reliability-requirements.md`（NFR7.21〜NFR7.26・NFR1.9・NFR6.5）、`functional-design/rules.md`（BR30.2・BR31.3・BR33.1・BR34.1〜BR34.3）、`entities.md`（保存先の決まり）、u3 の `reliability-design.md`（書き込みの型・起動の確認）。

## 1. 書き込みの型（NFR7.21・NFR7.22・NFR7.25）

すべての書き込みは、u3 と同じ型で行う: 入力の検査（取引の外）→ `runWriteTransaction`（取引の中: 存在の確認・重複の確認・採番・見張りの数え・保存）→ 結果。失敗は、取引の中で例外にして取り消す（業務の失敗は取引の中で `Result` を返す形でもよいが、何も保存しないこと）。想定外の失敗は `StoreError` で包み、unexpected（500）。

| 操作 | 取引の中で行うこと |
|---|---|
| 登録 | 契約・配合の存在（u3 の C3）→ 重複の確認（BR32.1）→ 採番（BR31.1・BR31.2）→ 予定の挿入 |
| 修正 | 予定の存在 → 3 項目の更新 |
| 削除 | 予定の存在 → 伝票の件数（`PlanUsagePort.usage`）→ 0 なら、指示値の削除 → 予定の削除 |

登録の同時の扱い（取引の中の確認と、制約への裏付け）は、scalability-design §2 のとおり。番号が消費されるのは、挿入が成功したときだけ（採番は `MIN`・`MAX` の読み出しで、番号の表を持たないため、失敗しても番号は動かない）。失敗のテスト: 削除の途中（予定の削除）と登録の挿入に、失敗を差し込み、指示値の行が残る・次の登録が同じ番号になることを確かめる。

## 2. 10 進の値（NFR1.9）

- 予定数量: 検査（`DecimalCodec` の `normalizeDecimalText`）→ 小数 2 桁にそろえた文字（`12.5` → `12.50`）で保存・返却。u1 の共通の部品 `src/server/db/decimalCodec.ts` に、`isPositiveDecimal(text)`（0 より大きいか）と `toFixedDecimalText(text, places)`（小数の桁をそろえた文字）を足す（decimal.js を使う。`Number` を使わない。u4 の `validatePlanInput` が使う）。
- 指示値: `DecimalCodec` を通した文字のまま保存・返却。取り込み（u8）は、元の文字を正規化して入れる。

## 3. 保存先の準備（NFR7.23）

`ensureSchema`（u1・u3 の続き）に、plans・instruction_values の `CREATE TABLE IF NOT EXISTS` と索引（`CREATE INDEX IF NOT EXISTS`）を足す。制約: 主キー・一意・CHECK（出荷No 1〜999・枝番 1〜99・予定数量の形・開始時刻の形）・外部キー（契約・配合は RESTRICT、予定への指示値は CASCADE、ビンは RESTRICT）。契約コード・配合番号の列は `COLLATE NOCASE`。空のデータベースと既存のデータベースの両方で起動できること、アプリを通さない書き込み（重複・範囲外・存在しない契約）を制約が拒否すること、をテストする。

バックアップ（NFR7.26）: データベースのファイルは、アプリを止めてからファイルごとコピーする。README（u3 で書いた 1 行）が、u4 の表も含めて、そのまま当てはまる。u4 は README を変えない（確かめ方は、README にその 1 行があること）。

## 4. 見張りの登録と起動の確認（NFR7.24）

- 起動の手順（`main.ts` の `registerGuards`）で、u4 は、u3 の `DeletionGuardPort` に `{ registrant: 'u4', ... }` を Contract・Mix・Bin に登録する。u3 の `BUILT_IN_UNITS` に `'u4'` を足す。
- u4 の口 `PlanUsagePort`（`src/server/plan/usagePort.ts`）: `register(guard)`・`usage(planKey)`・`usageMany(planKeys)`・`registrants()`。見張りは `{ registrant, countUsages(planKey), countMany(planKeys) }`（C7 の細目。BR34.3）。件数を足し合わせ、0 件を除く。
- u4 の起動の確認（`verifyPlanPortRegistrations`）: 期待する登録者 `['u5']` のうち、組み込みの一覧（`BUILT_IN_UNITS`）にあるものが登録されていなければ、起動を止める。u5 を組み込むまでは、確認の対象に入らない。
- 予定のキーの文字は `{出荷日}/{出荷No}/{枝番}`。`formatPlanKey`・`parsePlanKey` を `src/server/plan/planKey.ts` に置き、`index.ts` から公開する。解析できない文字は例外にせず、数えない（`parsePlanKey` は null を返す）。

### 起動の組み立て（u4 の部品を、アプリに組み込む）

u3 の `createMasterModule` と同じ作りで、`createPlanModule(db, master, planPort, hooks?)`（`hooks` はテスト用の差し込みで、本番は渡さない）（`src/server/plan/module.ts`）が、ストア・サービス・参照・口・見張りを組み立てる。`PlanModule` は `{ plans, reference, port }`。起動の手順（`main.ts`）は次のとおり変える。
1. `createDeletionGuardPort(db)`（u3）のあと、`const master = createMasterModule(db, guardPort)`、`const plan = createPlanModule(db, master, createPlanUsagePort())` を作る。
2. u4 の見張りを u3 の口に登録する: `registerPlanGuards(guardPort, plan)`（u4 の `index.ts`。`registerGuards` の既存の差し替え口は、テスト用に残す）。
3. `buildApp` に `plan: plan` を渡す（`AppDeps` に `plan?: PlanModule` を足す。渡されたときだけ `registerPlanRoutes` で操作を登録する）。
4. 起動の手順の最後（待ち受ける前）に、`verifyGuardRegistrations`（u3）と `verifyPlanPortRegistrations(plan.port, logger, builtInUnits)`（u4）を、順に呼ぶ。後者は、足りないとき、u3 の `GuardCheckError` と同じ形の `PlanPortCheckError`（`missing` を持つ）を投げる。起動の失敗の理由を標準エラーに出す `reasonOf`（`main.ts`）に、この種類を足す。
`BUILT_IN_UNITS` に `u4` を足す。u5 を組み込むときは、u5 が `plan.port.register` で登録し、u4 の `PLAN_PORT_EXPECTED` が `u5` を期待する（`BUILT_IN_UNITS` に `u5` が入るのと同時）。

### 見張りの 2 つの形

u3 の `DeletionGuard`（`registrant`・`usedByCategories`・`countUsages(key)` だけ）は、u4 が契約・配合・ビンのために作って u3 の口に登録する。u4 の口の見張り `PlanUsageGuard`（`registrant`・`countUsages(planKey)`・`countMany(planKeys)`）は、u5 が作って u4 の口に登録する。別の型・別の口で、u3 の型を拡張しない。

## 5. 失敗の範囲

失敗の単位は 2 つ: ①1 つの要求（取引が取り消され、何も変わらない）、②プロセス全体（起動の失敗: 表の準備・見張りの確認）。u4 の失敗は、u3 のマスタ・u5 の伝票の保存に影響しない（読むだけの参照と、登録された見張りの呼び出しだけで結ばれる）。

## 6. 品質の下限（NFR6.5）

`vitest.config.ts` の変更は 3 か所: ①`coverage.thresholds` に、`src/server/plan/**`・`src/web/plan/**` の行 80% の下限を 2 行足す（u3 と同じ形）。②`TIMING_SENSITIVE`（カバレッジの計測中に飛ばす一覧。`server` project はこれを exclude し、`timing` project はこれだけを include する）に `tests/u4/timing/**/*.test.ts` を足す。`timing` project の include は、`TIMING_SENSITIVE` を使うため、別に足さない。③`server` project の include に `tests/u4/server/**`、`web` project の include に `tests/u4/web/**/*.test.{ts,tsx}` を足す。

## Sources

- `reliability-requirements.md`。u3 の `reliability-design.md`。

## Assumptions & Open Questions

- `PlanUsagePort` の名前・関数の形は、コード生成の計画で確かめる。[assumption]
