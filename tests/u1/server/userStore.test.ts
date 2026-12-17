import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../../../src/server/db/database.ts';
import type { Db } from '../../../src/server/db/database.ts';
import { ensureSchema } from '../../../src/server/db/schema.ts';
import { ensureInitialUsers, generatePassword } from '../../../src/server/identity/initialUsers.ts';
import type { PasswordHasher } from '../../../src/server/identity/initialUsers.ts';
import { UserStore } from '../../../src/server/identity/userStore.ts';

// 検査用の差し替え。値をそのまま持たず、元の値が見えない形にする。
const fakeHasher: PasswordHasher = {
  hash: (password) =>
    Promise.resolve(`hashed:${password.length}:${password.split('').reverse().join('')}`),
};

let db: Db;
let store: UserStore;

beforeEach(() => {
  db = openDatabase(':memory:');
  ensureSchema(db);
  store = new UserStore(db);
});

afterEach(() => {
  db.close();
});

describe('UserStore', () => {
  it('保存した利用者を取得できる。いなければ undefined', () => {
    store.save({ userName: 'admin', role: 'administrator', passwordHash: 'h1' });
    expect(store.get('admin')).toEqual({
      userName: 'admin',
      role: 'administrator',
      passwordHash: 'h1',
    });
    expect(store.get('nobody')).toBeUndefined();
  });

  it('同じ利用者名の保存は、置き換える（行は増えない）', () => {
    store.save({ userName: 'user', role: 'general', passwordHash: 'a' });
    store.save({ userName: 'user', role: 'general', passwordHash: 'b' });
    expect(store.count()).toBe(1);
    expect(store.get('user')?.passwordHash).toBe('b');
  });
});

describe('ensureInitialUsers', () => {
  it('admin（administrator）と user（general）の 2 人にそろう', async () => {
    await ensureInitialUsers(store, fakeHasher, { adminPassword: 'aaa', userPassword: 'bbb' });
    expect(store.count()).toBe(2);
    expect(store.get('admin')?.role).toBe('administrator');
    expect(store.get('user')?.role).toBe('general');
  });

  it('2 回目の起動でも 2 人のまま。パスワードを変えると作り直される', async () => {
    await ensureInitialUsers(store, fakeHasher, { adminPassword: 'aaa', userPassword: 'bbb' });
    const before = store.get('admin')?.passwordHash;
    await ensureInitialUsers(store, fakeHasher, { adminPassword: 'aaa', userPassword: 'bbb' });
    expect(store.count()).toBe(2);
    expect(store.get('admin')?.passwordHash).toBe(before);
    await ensureInitialUsers(store, fakeHasher, { adminPassword: 'changed', userPassword: 'bbb' });
    expect(store.get('admin')?.passwordHash).not.toBe(before);
  });

  it('環境変数ありは使われ、乱数は作られない', async () => {
    const generated = await ensureInitialUsers(store, fakeHasher, {
      adminPassword: 'aaa',
      userPassword: 'bbb',
    });
    expect(generated).toEqual([]);
    expect(store.get('admin')?.passwordHash).toBe('hashed:3:aaa');
  });

  it('なし・空文字は乱数（16 文字以上）で作り、毎回違う', async () => {
    const first = await ensureInitialUsers(store, fakeHasher, {
      adminPassword: undefined,
      userPassword: '',
    });
    const second = await ensureInitialUsers(store, fakeHasher, {
      adminPassword: undefined,
      userPassword: '',
    });
    expect(first.map((g) => g.userName)).toEqual(['admin', 'user']);
    for (const g of first) expect(g.password.length).toBeGreaterThanOrEqual(16);
    expect(first[0]?.password).not.toBe(second[0]?.password);
    expect(first[0]?.password).not.toBe(first[1]?.password);
  });

  it('保存されるのはハッシュだけ。元のパスワードは保存されない', async () => {
    await ensureInitialUsers(store, fakeHasher, {
      adminPassword: 'secret-pw-1',
      userPassword: 'secret-pw-2',
    });
    const rows = JSON.stringify(db.prepare('SELECT * FROM users').all());
    expect(rows).not.toContain('secret-pw-1');
    expect(rows).not.toContain('secret-pw-2');
  });

  it('generatePassword は URL 安全な文字だけで作る', () => {
    expect(generatePassword()).toMatch(/^[A-Za-z0-9_-]{16,}$/);
  });
});
