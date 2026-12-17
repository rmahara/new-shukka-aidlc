import type { Role } from '../../shared/auth.ts';
import type { Db } from '../db/database.ts';

export interface UserRecord {
  readonly userName: string;
  readonly role: Role;
  readonly passwordHash: string;
}

interface UserRow {
  user_name: string;
  role: Role;
  password_hash: string;
}

const UPSERT_SQL =
  'INSERT INTO users (user_name, role, password_hash) VALUES (?, ?, ?) ' +
  'ON CONFLICT(user_name) DO UPDATE SET role = excluded.role, password_hash = excluded.password_hash';

/** User の取得と保存。SQL は、プレースホルダーだけで書く。 */
export class UserStore {
  readonly #db: Db;

  constructor(db: Db) {
    this.#db = db;
  }

  get(userName: string): UserRecord | undefined {
    const row = this.#db
      .prepare('SELECT user_name, role, password_hash FROM users WHERE user_name = ?')
      .get(userName) as UserRow | undefined;
    if (row === undefined) return undefined;
    return { userName: row.user_name, role: row.role, passwordHash: row.password_hash };
  }

  /** なければ作り、あれば role とハッシュを置き換える。 */
  save(user: UserRecord): void {
    this.#db.prepare(UPSERT_SQL).run(user.userName, user.role, user.passwordHash);
  }

  count(): number {
    const row = this.#db.prepare('SELECT COUNT(*) AS n FROM users').get() as { n: number };
    return row.n;
  }
}
