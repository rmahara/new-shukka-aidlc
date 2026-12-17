# 観測のしやすさの要件 — u5-shipping-record

元になった資料: `requirements.md`（NFR5・NFR7・NFR8）、`security-requirements.md`（NFR8.47）、u1・u3・u4 の `observability-requirements.md`。

自分の PC で動かす小さなアプリなので、メトリクス・追跡・アラート・ダッシュボードは持たない（u1 の決定）。u5 は、u1 の記録（pino の構造化ログ）に、操作の記録を足す。出すのは、操作・キー・結果・時間だけ。

| ID | 要件 | 確かめ方 | 元 |
|---|---|---|---|
| NFR8.49 | 書き込みの操作（登録・修正・削除）は、1 回ごとに、記録を 1 行出す。内容は、操作の名前（`slip.create`・`slip.update`・`slip.delete`）、対象のキー（出荷日・出荷No・枝番・伝票No。登録は、成功したときは、振った伝票No を含むキー。失敗したときは、宛先の予定のキー）、結果の種類（成功・invalid_input・conflict・in_use・not_found・unexpected）、処理の時間（ミリ秒）だけ。想定外の失敗では、error の記録に、詳細を出す（入力の値を含めない）。u4 の記録の部品は、操作の名前の型が u4 専用なので、u5 は同じ作りの小さな部品を u5 に置く（項目の名前は u4 と同じ） | 各操作を呼んだあとの記録に、その行があること。結果の種類が実際の結果と合うこと。登録が conflict のとき、キーが予定のキーになること | NFR8、NFR7、u3 NFR8.32、u4 NFR8.41 |
| NFR5.5 | 記録に、入力の値（車番・製造量・発時刻）を出さない。キーだけを出す（NFR8.47 と同じ。実在の車両の情報が、記録に残らないようにするため）。サンプルデータ・テストの値は、架空のものだけにする | 値を含む書き込みを呼んだあとの記録の文字列に、入力した車番・製造量・発時刻の値が含まれないこと。テストの値が架空であること（Build and Test での確認） | NFR5、`project.md`（実データを混ぜない） |
| NFR8.50 | 起動のときの記録に、u5 の見張りの登録の確認の結果を 1 行出す。event の名前は `slip-port-check`（u3 は `guard-check`、u4 は `plan-port-check`）、項目は `registrants`（登録者の一覧）・`missing`（足りない登録）。u4 の `plan-port-check` の記録の `registrants` には、u4 の口に `u5` が登録されたことが含まれる。足りないときは、足りない登録の名前を error で出す | 起動のテストで、event が `slip-port-check` の記録に `registrants`・`missing` が出ること。event が `plan-port-check` の記録の `registrants` に `u5` が含まれること | BR43.2、BR43.3、NFR7.31 |

## 対象外

- メトリクス・追跡・アラート・ダッシュボード（u1 の決定）。
- 操作の履歴を、データベースに残す監査の記録。
- 読み出しの操作ごとの記録（書き込みだけ記録する。u3・u4 と同じ）。

## 前提

- 記録は、標準出力（pino の JSON）。保存や集計の仕組みは持たない。
- 記録の「時間」は、サーバーの中の処理の時間。

## Sources

- `requirements.md` の NFR5・NFR7・NFR8。u1・u3・u4 の `observability-requirements.md`。

## Assumptions & Open Questions

- 記録の項目の名前は、u3・u4 と同じ（`event`・`operation`・`key`・`result`・`durationMs`）にそろえる。書き込みの event の名前は `slip.write`、起動の確認の event の名前は `slip-port-check`。NFR Design で確かめる。[assumption]
