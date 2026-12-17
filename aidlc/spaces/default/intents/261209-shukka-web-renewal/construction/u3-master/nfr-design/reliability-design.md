# 信頼性の設計 — u3-master

元になった資料: `nfr-requirements/reliability-requirements.md`（NFR7.13〜NFR7.18・NFR1.7・NFR1.8）、`tech-stack-decisions.md`（T21〜T24）、`functional-design/rules.md`（BR10.5・BR12.2・BR12.4・BR13.1・BR16.2・BR16.3）、u1 の `nfr-design/reliability-design.md`・`src/server/db/{database,schema}.ts`。

## 1. 書き込みの型（NFR7.13・NFR7.14）

すべての書き込みのサービスは、同じ型で書く。取引は、u1 の `runWriteTransaction`（`BEGIN IMMEDIATE`）の 1 回だけ。

```
サービスの書き込み（入力）:
  runWriteTransaction(db, () => {
    1. 対象の確認        （修正・削除: 存在しなければ not_found。新規: 重複なら duplicate）
    2. 業務の検査        （ビン記号の重複・区分ごとの上限・反映の一致・出荷実績がある配合の配合表単位量 など）
    3. 使用中の確認      （削除・一部の更新: 見張りの口の checkDelete / usage。同じ取引の中）
    4. 保存              （配合は、見出しとビン別の値を、この取引の中でまとめて）
    5. 結果を返す        （失敗は、取引を取り消すために、例外ではなく、先に return する。保存の前なので何も変わらない）
  })
```

- 1〜3 は、読むだけ。4 が、変更。1〜3 のどれかで失敗したときは、4 に進まず、失敗の Result を返す（取引は、何も書かずに終わる）。4 の途中で例外が出たときは、`runWriteTransaction` が取り消す（見出しだけが残ることはない。NFR7.13）。
- 取引の中で、見張りを同期で呼ぶので、確認と保存の間に、ほかの書き込みが入らない（NFR7.14）。見張りは、u1 が開いた同じ接続を使い、取引の中にいる（テストで、見張りの中で `db.inTransaction` が真であることを確かめる）。

## 2. 10 進の値と、反映の一致の検査（NFR1.7・NFR1.8）

- DecimalCodec（`src/server/db/decimalCodec.ts`。u1 が決まりを置き、u3 が作る共通の部品）は、次だけを行う:
  - `normalizeDecimalText(text)`: 書式を確かめ、先頭の不要な 0 を直した文字を返す（`007` → `7`。`0.50` はそのまま。符号・指数は受け付けない）。
  - `decimalEquals(a, b)`: 2 つの 10 進の文字を、decimal.js の値にして比べる（`337` と `337.0` は等しい。空欄どうしは等しい）。
  - 保存と読み出しは、文字のまま（TEXT）。number を通さない。比べるときだけ decimal.js の値にする（u2 の `src/calc` は使わない。u3 は、`Decimal` を直接 import せず、比較は `decimalEquals` に集める）。
- 配合表単位量は、丸めない全桁の 10 進の文字で、画面と往復し、保存する。最後の比率ビンの余りの値（小数桁より小数が多くなりうる）も、そのまま。
- 反映の一致の検査（BR12.4）は、`reflectInput.ts` が、取引の中で、ビンのマスタから区分・小数桁・使用中かを読み、送られた比率・単位量と合わせて、u2 の `reflectMixUnitQuantities` を呼び、結果を `decimalEquals` で、送られた配合表単位量と比べる。保存済みの値と同じ入力のとき（BR12.4 のただし書き）は、検査せず、保存済みの配合表単位量を残す。u2 が problems を返したときは、invalid_input（BR13.1）。
- 往復のテスト: 28 桁の値・`0.50`・`100.3`・最後の比率ビンの余りの値を、保存して読み直し、文字が同じであること（NFR1.7）。比較のテスト: `337` と `337.0`、空欄どうし、桁の多い値（NFR1.8）。

## 3. 失敗の扱い（NFR7.17）

- 業務上の失敗（invalid_input・duplicate・in_use・conflict・forbidden・not_found）は、Result で返す（例外にしない）。
- 保存の中で出る SQLite の例外は、`mapStoreError(error)` で分ける。一意の制約（`SQLITE_CONSTRAINT_UNIQUE`・`SQLITE_CONSTRAINT_PRIMARYKEY`）なら duplicate（確認をすり抜けた重複）、それ以外は、そのまま投げ直す。投げ直した例外は、u1 の ErrorMapper が unexpected（500）にし、詳細は記録にだけ残す。
- 失敗したあと、同じ操作を、やり直せる（取引が取り消され、何も残らない）。テストは、保存の途中（ビン別の値の保存）で失敗を起こさせ、見出しも保存されていないことと、そのあとの同じ操作が成功することを確かめる（NFR7.13・NFR7.17）。

## 4. 起動（NFR7.15・NFR7.16）

- `ensureSchema`（u1）に、u3 の表の作成を足す。`CREATE TABLE IF NOT EXISTS` と `CREATE INDEX IF NOT EXISTS` だけで、何度実行しても壊れない。失敗したら、u1 の起動の手順が、起動を止め、理由を標準エラーに出す（NFR7.15）。
- 表（T21・T22）:

| 表 | 主キー・一意 | 主な列（10 進は TEXT） |
|---|---|---|
| `contracts` | `contract_code`（`COLLATE NOCASE`） | contractor_name・site_name・site_address・phone・remarks |
| `mixes` | `mix_number`（`COLLATE NOCASE`） | mix_name・design_strength・slump・max_aggregate_size・cement_type・volume_surcharge・fine_aggregate_ratio・remarks |
| `mix_bin_lines` | (`mix_number`, `bin_number`) | ratio・unit_quantity・table_unit_quantity。`bin_number` の索引 |
| `bins` | `bin_number`（1〜13 の `CHECK`）、`bin_symbol`（`COLLATE NOCASE` の `UNIQUE`） | category（1〜6 の `CHECK`）・material_name・decimal_places（0〜4 の `CHECK`）・is_in_use（0／1） |
| `company_settings` | `setting_key`（固定の `company`。`CHECK`） | company_name・factory_name |
| `report_criteria` | `setting_key`（固定の `report-criteria`。`CHECK`） | 基準 6 つ（TEXT）・difference_digits（0〜2 の `CHECK`） |

- 見張りの確認（NFR7.16）: 起動の手順の最後で、`verifyGuardRegistrations(registry, builtInUnits)` を呼ぶ。`expected` は、種類ごとの期待する登録者の表（`Contract`: u4、`Mix`: u4、`Bin`: u4・u6。C7）。`builtInUnits` は、アプリに組み込まれたユニットの一覧（コードの定数。u4・u6 を作るときに、その定数へ加える）。期待する登録者のうち、一覧に入っているものが登録されていなければ、起動を止め、足りない登録の名前を記録に出す。一覧に u4・u6 が入っていない間は、期待する登録者がなく、起動は失敗しない。
- 見張りの口は、アプリを組み立てる 1 か所（`src/server/app.ts`）で作り、登録する側（u4・u6）に渡す。口の公開の入口は、`src/server/master/index.ts` の `createDeletionGuardPort()`。

## 5. 保存データの保護（NFR7.18）

- データベースのファイルは、アプリを止めてから、ファイルごとコピーするとバックアップになる。自動のバックアップ・復旧は持たない。`README.md` に、1 行で手順を書く（コード生成のときに足す）。
- 取り込み（u8）は、アプリを止めて行う（C9）。

## 要件との対応

| 要件 | 設計 |
|---|---|
| NFR7.13 | §1（1 つの取引・失敗は取り消し）・§3（途中の失敗のテスト） |
| NFR7.14 | §1（確認と保存を同じ取引の中で。見張りが取引の中にいるテスト） |
| NFR1.7 | §2（TEXT で保存・往復のテスト）・§4（表） |
| NFR1.8 | §2（`decimalEquals`・u2 の同じ反映を使う） |
| NFR7.15 | §4（`ensureSchema` に表を足す・冪等・失敗で停止） |
| NFR7.16 | §4（見張りの確認・組み込みのユニットの一覧） |
| NFR7.17 | §3（業務上の失敗は Result・想定外は ErrorMapper・やり直せる） |
| NFR7.18 | §5（ファイルのコピー） |

## Sources

- `reliability-requirements.md`。u1 の `reliability-design.md`・`database.ts`・`schema.ts`。`rules.md` の BR10.5・BR12.2・BR12.4・BR13.1・BR16.2・BR16.3。`contract-summary.md` の C7・C9。

## Assumptions & Open Questions

- `CHECK` の制約（ビン番号 1〜13・区分 1〜6・小数桁 0〜4・差の桁 0〜2）は、取り込み（u8）で、範囲外の旧データを拒否する。旧アプリのサンプルは範囲内のはず。範囲外が出たら、u8 の取り込みで見つかる。[assumption]
- `COLLATE NOCASE` の一意の制約は、旧データに、大文字小文字だけが違う重複があると、取り込みで失敗する。サンプルでは起きないはず。[assumption]
