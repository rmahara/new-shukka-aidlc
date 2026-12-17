# 拡張性の設計 — u3-master

元になった資料: `nfr-requirements/scalability-requirements.md`（NFR7.12・NFR7.19・NFR2.2・NFR2.3）、`tech-stack-decisions.md`（T21・T23）、`functional-design/rules.md`（BR10.2・BR10.4・BR10.5）、u1 の `nfr-design/scalability-design.md`。

## 1. 規模と構成（NFR7.12・NFR7.19）

- 1 つのプロセス・1 つのデータベースのファイル・1 つの接続（better-sqlite3。同期の API）。複数のプロセスに分けない。u3 が使う接続は、u1 の `openDatabase` が作った 1 つを、アプリ全体で共有する。
- データの量は、契約 1,000・配合 1,000（1 配合あたり最大 13 行）・計量ビン 13・設定 2 行。一覧は、ページ分けせずに 1 回で読む。超える規模は対象外。必要になったら、一覧の操作に、件数と開始位置を足す（C8 は、項目を足すだけの変更を安全としている）。
- 上限（ビン番号 1〜13・区分ごとのビン数・配合のビン別の値は 13 行まで）は、保存の規則（BR14.1・BR14.3）と本文のスキーマ（配合の行は 13 件以内。NFR8.26）で守る。

## 2. 同時の書き込み（NFR2.2・NFR2.3）

- 書き込みは、1 つの接続の同期の処理で、1 つずつ行われる。取引（`BEGIN IMMEDIATE`）を始めたら、終わるまで、ほかの書き込みは入らない。確認から保存までが、1 つの切れ目のない処理になる。
- 重複の確認（BR10.2）は、取引の中で、保存の直前に行う。後ろ盾として、保存先に、大文字小文字を同一視した一意の制約を持つ（T21）:
  - `contracts.contract_code`・`mixes.mix_number`・`bins.bin_symbol`: `TEXT NOT NULL COLLATE NOCASE` ＋ `UNIQUE`（契約コード・配合番号は主キー）。
  - `bins.bin_number`: 整数の主キー。
  - `mix_bin_lines`: `(mix_number, bin_number)` を主キー。`mix_number` は `COLLATE NOCASE`。
- 制約に当たった保存の失敗（`SQLITE_CONSTRAINT_UNIQUE`・`SQLITE_CONSTRAINT_PRIMARYKEY`）は、duplicate に直す（reliability-design §3）。ほかの失敗は直さず、unexpected にする。
- 修正・削除の対象が見つからない（ほかの画面で削除された）ときは、取引の中で、対象の存在を確かめて、not_found を返し、何も変えない（NFR2.3）。更新の文は、`WHERE` の主キーに合う行がなければ、変更の件数が 0 になるので、件数を見て not_found にする。
- テストは、直列で、同じ値の登録を 2 回続けて呼び、2 回目が duplicate になることを確かめる。同期の 1 つの接続では、同時の書き込みの結果は、直列の結果と同じになる。確認をすり抜けた重複は、制約に直接重複を入れて、拒否されることで確かめる。

## 3. 画面の一覧の鮮度

- 画面の一覧は、自動では更新しない（requirements の前提）。登録・修正・削除のあと、その画面が一覧を読み直す。ほかの画面（ほかのブラウザ）の変更は、再表示で反映する。楽観ロックは設けない。

## 要件との対応

| 要件 | 設計 |
|---|---|
| NFR7.12 | §1（規模・1 回で読む・超える場合の拡張の道） |
| NFR7.19 | §1（1 つのプロセス・1 つの接続） |
| NFR2.2 | §2（取引の中の確認・大文字小文字を同一視した一意の制約・duplicate への直し） |
| NFR2.3 | §2（変更の件数が 0 なら not_found） |

## Sources

- `scalability-requirements.md`。u1 の `scalability-design.md`・`database.ts`（`runWriteTransaction`）。`rules.md` の BR10.2・BR10.4。

## Assumptions & Open Questions

- better-sqlite3 の例外の種類（`SQLITE_CONSTRAINT_UNIQUE` など）は、コード生成のときに、導入した版で確かめる。[assumption]
