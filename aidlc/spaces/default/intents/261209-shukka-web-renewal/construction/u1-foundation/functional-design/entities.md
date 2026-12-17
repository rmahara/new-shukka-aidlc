# エンティティ — u1-foundation

元になった資料: `components.md`（Identity の User）、`stories.md`（US1.1・US1.2）、`functional-design-questions.md`（Q1〜Q5、F1）。型は論理的なもので、言語やデータベースの型は、あとの段階で決める。

```yaml
entities:
  - name: User
    owner: Identity
    description: 画面からログインできる利用者。初期データとして 2 人（管理者 1 人、一般 1 人）だけがいる。画面から増やすことも、変えることもできない（Q5: A）。
    attributes:
      - { name: userName, type: text, required: true, unique: true, allowed: ["admin", "user"], note: 利用者名。固定の 2 つ（Q1: A の名前。F1 でパスワードの決め方だけ変更） }
      - { name: role, type: enum, required: true, allowed: [administrator, general], note: admin が administrator、user が general }
      - { name: passwordHash, type: text, required: true, note: 元に戻せない形（ハッシュ）で保存した値。画面・ログに出さない（BR1.3） }
    constraints:
      - 利用者は、起動のたびに、初期の 2 人に揃う（足りなければ作り、パスワードは、そのときの設定から作り直す）。
    relationships: []

  - name: Session
    owner: Identity
    description: ログインしている間の状態。無操作の期間を測るために、最後の操作の時刻を持つ。保存先（メモリかデータベースか）は、あとの段階（NFR 設計）で決める。
    attributes:
      - { name: sessionId, type: text, required: true, unique: true, note: 推測できない値。ブラウザに渡す }
      - { name: userName, type: text, required: true, references: User.userName }
      - { name: startedAt, type: datetime, required: true }
      - { name: lastActivityAt, type: datetime, required: true, note: サーバーへの操作のたびに更新する（BR1.8） }
    constraints:
      - 同じ利用者の Session は、同時に複数あってよい（Q3: A。BR1.7）。
      - lastActivityAt から 30 分を過ぎた Session は、無効（BR1.8）。ログアウトした Session も、無効（BR1.9）。
    relationships:
      - { from: Session, to: User, cardinality: many-to-one }

  - name: InitialUserSetting
    owner: Identity
    description: 起動のときに読む設定（環境変数）。データベースには保存しない値の入れ物。
    attributes:
      - { name: adminPassword, type: text, required: false, note: 未設定のときは、起動のたびに乱数で作り、一度だけ表示する（BR1.2、F1: B） }
      - { name: userPassword, type: text, required: false, note: 同上 }
    constraints:
      - 設定の値や作った乱数のパスワードを、起動の表示以外の場所（ログ・画面・ファイル）に出さない（BR1.3）。
    relationships: []
```

## 人が読む要約

| エンティティ | 持ち主 | 何を表すか | 保存するか |
|---|---|---|---|
| User | Identity | 利用者 2 人（管理者・一般） | 保存する（パスワードはハッシュ） |
| Session | Identity | ログインの状態と最後の操作の時刻 | 保存先は NFR 設計で決める（再起動でログアウトしてよい） |
| InitialUserSetting | Identity | 起動時の設定（パスワードの元） | 保存しない |

## Sources

- [Q1] 利用者名は `admin` と `user`。パスワードの決め方は [F1] で置き換えた。
- [Q3] 同じ利用者の同時ログインは許す。
- [Q5] パスワードは画面から変えられない。
- `components.md` の User（owner: Identity）。`stories.md` の AC1.1.6。

## Assumptions & Open Questions

- Session の保存先（メモリかデータベースか）と、アプリを再起動したときにログインを保つかは、NFR 設計で決める。再起動でログアウトになってもよい、と仮定する。[assumption]
- 画面に関わるエンティティ（メニューや枠）は、データではないので、エンティティにしない。`functional-spec.md` に、振る舞いとして書く。
