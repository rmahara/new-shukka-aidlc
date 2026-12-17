# 使う技術の決定 — u4-shipping-plan

元になった資料: u1 の `tech-stack-decisions.md`（T1〜T14）、u2（T15〜T20）、u3（T21〜T26）、`functional-design/rules.md`・`entities.md`、このユニットの `security-requirements.md`・`performance-requirements.md`・`reliability-requirements.md`。

u4 は、u1〜u3 の決定（TypeScript・Node.js・Fastify・React・SQLite〔better-sqlite3〕・Zod・pino・Vitest・decimal.js）をそのまま使う。ここでは、u4 で新しく決めることだけを書く。

## 決定の一覧

| # | 分野 | 決定 | 理由 | 検討した別の案 |
|---|---|---|---|---|
| T27 | 保存先の表 | `src/server/db/schema.ts` に、予定の表（主キー: 出荷日・出荷No・枝番。(出荷日・契約コード・配合番号) に一意の制約。出荷No 1〜999・枝番 1〜99・予定数量の CHECK。契約・配合への外部キー〔RESTRICT〕）と、指示値の表（主キー: 出荷日・出荷No・枝番・ビン番号。予定への外部キー〔CASCADE〕、ビンへの外部キー〔RESTRICT〕）を足す。`CREATE TABLE IF NOT EXISTS` を起動のたびに実行する（u3 と同じ）。10 進の値は TEXT | NFR1.9・NFR2.4・NFR7.23。外部キーは、アプリを通さない書き込みへの裏付け（u1 のデータベースは `foreign_keys = ON`） | 外部キーを持たない（旧アプリと同じ。取り込み・使用中の削除を保存先で防げない） |
| T28 | 採番 | 出荷No・枝番は、登録の取引（u1 の `runWriteTransaction`。`BEGIN IMMEDIATE`）の中で、`MIN`・`MAX` の問い合わせで決める。番号を別の表（採番の表）に持たない。主キーと一意の制約を、最後の裏付けにする | BR31.1〜BR31.3。旧アプリと同じ規則を、同じ形で再現できる | 採番の表（欠番の挙動が旧アプリと変わる）、連番（旧アプリの MIN の挙動を再現できない） |
| T29 | 見張りと口（C7） | u3 の `DeletionGuardPort` に、`u4` の見張りを Contract・Mix・Bin で登録する。u4 の口（ShippingPlanEntry）は、`src/server/plan/` に、u3 と同じ作りの小さな登録の仕組みで置く（見張りは `countUsages(planKey)`・`countMany(planKeys)`。予定のキーの文字は `{出荷日}/{出荷No}/{枝番}`）。起動の確認は、u3 の `BUILT_IN_UNITS` に `u4` を足し、u4 の口の期待する登録者の表（`u5`）を別に持つ | BR34.2・BR34.3。同期の関数で同じ接続を使えば、取引の中で確認と削除を続けられる | 見張りが自分の接続を持つ（確認と削除がずれる）、u5 が u3 の口に直接登録する（u5 → u3 の依存を作る。C7 の決定に反する） |
| T30 | 入力の検査 | Zod のスキーマ（u1 T6）。日付（yyyy-MM-dd・2000〜2099・実在の日付）・時刻（HH:mm）・10 進（整数 3 桁・小数 2 桁）の検査は、u1 の InputChecks と u3 の `DecimalCodec` を使う。宛先の整数は、桁ごとに整数にする（`Number` を使わない。u3 と同じ） | BR30.2・NFR8.36・NFR8.37 | 検査を手で書く（OpenAPI と食い違う恐れ） |
| T31 | 「今日」の取得 | 日付を返す小さな関数（`today()`）を、u4 の組み立てで受け取り、既定は PC の現地の日付（`new Date()` の年月日の各部分）。テストでは固定の日付に差し替える | BR35.1。UTC の日付にしない | 呼ぶたびに `Date.now()` を直に使う（テストで日付を決められない） |
| T32 | 画面 | u1 の共通の枠（C10）と React で、S-2 を作る。部品は u1 の決定に従う。一覧は、幅に応じて表とカードを切り替える（NFR3.7）。登録・修正・削除の流れ（確認・メッセージ・選択）は、u3 の共通の部品（`useMasterEditor` など）で使えるものは使う | NFR3・NFR4、functional-spec.md の W1〜W5 | u4 専用に作り直す（二重になる） |
| T33 | テスト | Vitest。サーバーの操作は Fastify の `inject` で呼ぶ（u1 T10）。見張りの口は、テスト用の見張り（u5 の代わり）を登録して確かめる。時間の目標（NFR9.6・NFR9.9）は、直列の `timing` の実行に入れ、カバレッジの計測なしで測る。u4 のコードの行カバレッジは 80% 以上（`vitest.config.ts` に u4 の下限を足す） | NFR6.5、team.md（test-after） | 見張りを本物の u5 で確かめる（まだ存在しない。結合は u5 の作成で行う） |

## 補足の決定

- 索引: 見張り（BR34.2）は、契約コード・配合番号・ビン番号だけで予定・指示値を数える。主キー・一意の制約では引けないため、予定の表に (契約コード)・(配合番号)、指示値の表に (ビン番号) の索引を足す（外部キーの RESTRICT の確認にも効く）。
- 大文字小文字: 予定の表の契約コード・配合番号の列は、u3 の表と同じ `COLLATE NOCASE` にする（保存するのは u3 の保存済みの綴りだが、一意の制約と外部キーの照合をそろえる）。
- ESLint: 禁止の規則（`Number`・`parseFloat`・単項 `+`、`dangerouslySetInnerHTML`）の区画に、`src/server/plan/**` と `src/web/plan/**` を足す。u3 の区画の規則を、すべて含める。
- 本文の大きさ: 予定の操作の本文は 64KB 以内。超えたときは、u1 の共通のエラー処理で invalid_input（400）。定数は u3 から流用せず、u4 に置く。
- 記録の伏せ設定: `REDACT_PATHS` に、u4 の入力の名前（`remarks`・`plannedQuantity`・`contractCode`・`mixNumber`・`instructionValue`）を足す。確かめ方は、備考だけでなく、これらすべての値が記録に出ないこと。
- vitest: `tests/u4/**` を、各 project（`server`・`timing`・`web`）の include と、時間に敏感なテストの一覧（`TIMING_SENSITIVE`）に足す。
- 同時登録のテスト: better-sqlite3 は同期で、単一のプロセスでは取引なしでも順番に動くため、並列の呼び出しだけでは取引の効果を確かめられない。取引の中に割り込みを差し込める見張り（テスト用）で、確認から保存の間に別の登録を挟み、番号が重ならないことを確かめる（一意の制約を外した版でも、取引が効いていること）。

## 使わないと決めたもの

- 新しい依存の追加。u4 は、u1〜u3 の依存だけで作る。
- 採番の専用の表、マイグレーションの道具、ページ分けの仕組み。

## 影響

- u3: `BUILT_IN_UNITS` に `u4` を足す。`EXPECTED_REGISTRANTS` は変えない（すでに u4 を期待している）。
- u5: u4 の口に、伝票を数える見張りを登録する。予定のキーの作り方・読み方（`formatPlanKey`・`parsePlanKey`）は u4 が公開する。u5 を組み込むとき、u4 の口の期待する登録者の確認の対象に `u5` を足す。
- u7: C4 の `getPlans` を使う（NFR9.7）。
- u8: u4 の表の形（T27）に、元の値のまま取り込む（C9）。指示値は、空の行を入れない。

## Sources

- u1〜u3 の `tech-stack-decisions.md`。`rules.md` の BR30.2・BR31.1〜BR31.3・BR34.1〜BR34.3・BR35.1。`contract-summary.md` の C3・C4・C7・C9・C10。

## Assumptions & Open Questions

- 予定のキーの文字の書式は、NFR Design で、u5 が使いやすい形に確かめる。[assumption]
- 画面で、u3 の共通の部品を使えるかは、実際の作りで確かめる（使えなければ、u4 で小さく足す）。[assumption]
