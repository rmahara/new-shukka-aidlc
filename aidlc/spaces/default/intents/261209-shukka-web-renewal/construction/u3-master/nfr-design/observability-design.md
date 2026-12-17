# 観測のしやすさの設計 — u3-master

元になった資料: `nfr-requirements/observability-requirements.md`（NFR8.32〜NFR8.34）、`security-requirements.md`（NFR8.30）、`tech-stack-decisions.md`（T26）、u1 の `nfr-design/observability-design.md`・`src/server/logger.ts`。

メトリクス・追跡・アラート・ダッシュボードは持たない（u1 の決定）。u1 の記録（pino の JSON を標準出力へ）に、操作の記録を足す。

## 1. 操作の記録（NFR8.32）

- 書き込みの操作は、`withOperationLog(logger, operation, key, work)` で包む（`src/server/master/operationLog.ts`）。work の結果（Result）を見て、記録を 1 行出す。

| 項目 | 内容 |
|---|---|
| `operation` | 操作の名前: `contract.create`・`contract.update`・`contract.delete`・`mix.create`・`mix.update`・`mix.delete`・`mix.reflect`・`bin.create`・`bin.update`・`bin.delete`・`settings.company.update`・`settings.criteria.update` |
| `key` | 対象のキー（契約コード・配合番号・ビン番号。設定は固定の名前。反映は配合番号があれば、なければ空） |
| `result` | `ok` または、失敗の種類（invalid_input・duplicate・in_use・conflict・forbidden・not_found・unexpected） |
| `durationMs` | 処理の時間（ミリ秒） |

- 成功と、業務上の拒否（invalid_input・duplicate・in_use・conflict・not_found）は info。想定外の失敗（unexpected）は error。forbidden は、管理者の確認で止まるので、サービスに届かない（記録は u1 の入口の記録）。
- 想定外の失敗のときは、例外を `err` として、スタックと一緒に記録する（pino の標準の `err` の形）。例外の `message` に、入力の値が入らないように、サービスは、入力の値を例外の文に含めない（固定の文だけで例外を作る）。想定外の失敗は、u1 の ErrorMapper が `request.log.error({ err })` で記録するため、`withOperationLog` の `safeError` を通らない。そこで、サービスが、保存の例外を `StoreError`（`code` と固定の文だけを持つ。元の例外は `cause` に持たせず、`message` を引き継がない）に包んで投げ直す。ErrorMapper が記録する `err` の `message`・`stack` に、入力の値が入らない。値を含みうる SQLite の `message` は、記録に出ない（元の例外は、テストのときだけ確かめる）。

## 2. 値を記録しない（NFR8.33）

- `withOperationLog` は、操作の名前・キー・結果・時間だけを受け取る。入力の本文は、受け取らない（引数の型に、本文がない）。値が、記録の呼び出しに届かない作りにする。
- 念のため、u1 の伏せる設定（`REDACT_PATHS`）に、u3 の項目の名前を足す: `contractorName`・`siteName`・`siteAddress`・`phone`・`remarks`・`companyName`・`factoryName`・`mixName`・`materialName`（と、それぞれの `*.` の形）。要求の本文（`req.body`・`body`）は、すでに伏せている。
- テスト: 書き込みを呼んだあと（想定外の失敗を起こしたときの error の記録を含む）、記録の文字列を集め、入力した名前・電話・備考・会社名の値が、どこにも含まれないこと（NFR8.30・NFR8.33）。

## 3. 起動の記録（NFR8.34）

- 見張りの登録の確認（reliability-design §4）の結果を、info で 1 行出す: `{ event: 'guard-check', kinds: { Contract: [登録者の一覧], Mix: [...], Bin: [...] }, missing: [] }`。足りない登録があるときは、`missing` に名前を入れ、error で出して、起動を止める。
- テスト: 起動を呼び、記録に `guard-check` の行が出ること。登録を抜いたとき、`missing` が空でなく、起動が止まること。

## 要件との対応

| 要件 | 設計 |
|---|---|
| NFR8.32 | §1（`withOperationLog`・操作の名前・キー・結果・時間・水準） |
| NFR8.33 | §2（本文を受け取らない作り・伏せる項目の追加・テスト） |
| NFR8.34 | §3（起動の記録） |

## Sources

- `observability-requirements.md`。u1 の `observability-design.md`・`logger.ts`。

## Assumptions & Open Questions

- 項目の名前（`operation`・`key`・`result`・`durationMs`）は、コード生成のときに、u1 の記録の名前（`requestId` など）と並べて、確かめる。[assumption]
- SQLite の例外の `message` に値が入るかは、導入した版で確かめる。入る場合は `safeError` で `message` を出さない。[assumption]
