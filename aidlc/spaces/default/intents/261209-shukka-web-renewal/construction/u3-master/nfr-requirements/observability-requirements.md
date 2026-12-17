# 観測のしやすさの要件 — u3-master

元になった資料: `requirements.md`（NFR5・NFR7・NFR8）、`security-requirements.md`（NFR8.30）、u1 の `observability-requirements.md`。

自分の PC で動かす小さなアプリなので、メトリクス・追跡・アラート・ダッシュボードは持たない（u1 の決定。`tech-stack-decisions.md` の「使わないと決めたもの」）。u3 は、u1 の記録（pino の構造化ログ）に、操作の記録を足す。

| ID | 要件 | 確かめ方 | 元 |
|---|---|---|---|
| NFR8.32 | 書き込みの操作（登録・修正・削除・反映・設定の保存）は、1 回ごとに、記録を 1 行出す。内容は、操作の名前、対象のキー（契約コード・配合番号・ビン番号。設定は固定の名前）、結果の種類（成功・invalid_input・duplicate・in_use・conflict・forbidden・not_found・unexpected）、時間（ミリ秒）。成功と業務上の拒否は info、想定外の失敗は error（スタックを含む） | 書き込みを呼んで、記録に、上の項目が 1 行出ること。想定外の失敗で error が出ること | NFR8、BR10.1〜BR10.5 |
| NFR8.33 | 記録に、入力の値（施工者名・現場名・住所・電話・備考・会社名・工場名・配合の値・基準）を出さない。キーだけを出す。u1 の伏せる設定（redaction）の対象に、u3 の項目の名前を足す | 値を含む書き込みを呼んだあと、記録の文字列に、入力した値が含まれないこと（NFR8.30 のテスト） | NFR5、NFR8、u1 T11 |
| NFR8.34 | 起動のときの記録に、見張りの登録の確認の結果（確認した種類と、登録者の一覧）を 1 行出す。足りないときは、足りない登録の名前を error で出す | 起動のテストで、記録に確認の結果が出ること | BR16.3、NFR7.16 |

## 対象外

- メトリクス・追跡・アラート・ダッシュボード（u1 の決定）。
- 操作の履歴を、データベースに残す監査の記録（マスタの世代管理は対象外）。

## 前提

- 記録は、標準出力（pino の JSON）。保存や集計の仕組みは持たない。
- 記録の「時間」は、サーバーの中の処理の時間（応答の時間の目安）。

## Sources

- `requirements.md` の NFR5・NFR7・NFR8。u1 の `observability-requirements.md`・`tech-stack-decisions.md`（T11）。

## Assumptions & Open Questions

- 記録の項目の名前（`operation`・`key`・`result`・`durationMs`）は、NFR Design で決める。[assumption]
