import { randomBytes } from 'node:crypto';
import type { Role } from '../../shared/auth.ts';
import type { UserStore } from './userStore.ts';

/** 乱数のパスワードの長さ（文字数）。18 バイトの base64url で 24 文字。要件は 16 文字以上。 */
const GENERATED_PASSWORD_BYTES = 18;

export interface PasswordHasher {
  hash(password: string): Promise<string>;
}

export interface InitialPasswordSettings {
  readonly adminPassword: string | undefined;
  readonly userPassword: string | undefined;
}

/** 起動のとき乱数で作ったパスワード。起動の通知（stderr）のためだけに保持する。 */
export interface GeneratedPassword {
  readonly userName: string;
  readonly password: string;
}

const INITIAL_USERS: readonly { userName: string; role: Role }[] = [
  { userName: 'admin', role: 'administrator' },
  { userName: 'user', role: 'general' },
];

export function generatePassword(): string {
  return randomBytes(GENERATED_PASSWORD_BYTES).toString('base64url');
}

/**
 * 起動のたびに、admin と user の 2 人にそろえる（BR1.1）。
 * パスワードは設定の値を使い、空・未設定なら乱数を作る（BR1.2）。
 * ハッシュだけを保存し、乱数のパスワードは戻り値で返す（出すのは呼び出し側の通知だけ。BR1.3）。
 */
export async function ensureInitialUsers(
  store: UserStore,
  hasher: PasswordHasher,
  settings: InitialPasswordSettings,
): Promise<readonly GeneratedPassword[]> {
  const generated: GeneratedPassword[] = [];
  const planned = INITIAL_USERS.map(({ userName, role }) => {
    const configured = userName === 'admin' ? settings.adminPassword : settings.userPassword;
    let password = configured;
    if (password === undefined || password === '') {
      password = generatePassword();
      generated.push({ userName, password });
    }
    return { userName, role, password };
  });
  // 2 人分のハッシュ（scrypt）は、独立の計算なので、並べて走らせる（起動を短くする）。
  const hashes = await Promise.all(planned.map((p) => hasher.hash(p.password)));
  planned.forEach((p, i) => {
    store.save({ userName: p.userName, role: p.role, passwordHash: hashes[i] as string });
  });
  return generated;
}
