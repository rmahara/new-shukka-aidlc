import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

// T7: 塩 16 バイト以上・鍵 64 バイト・N=2^15（下げない）・r=8・p=1・maxmem 64MB 以上。
export const SCRYPT_SALT_BYTES = 16;
export const SCRYPT_KEY_BYTES = 64;
export const SCRYPT_N = 2 ** 15;
export const SCRYPT_R = 8;
export const SCRYPT_P = 1;
export const SCRYPT_MAXMEM = 64 * 1024 * 1024;

interface ScryptParams {
  readonly N: number;
  readonly r: number;
  readonly p: number;
  readonly maxmem: number;
}

/** テストで呼び出しの回数を数えるために、差し替えられる。 */
export type ScryptFn = (
  password: string,
  salt: Buffer,
  keyLength: number,
  params: ScryptParams,
) => Promise<Buffer>;

const nodeScrypt: ScryptFn = (password, salt, keyLength, params) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, params, (error, key) => {
      if (error !== null) reject(error);
      else resolve(key);
    });
  });

interface ParsedHash {
  readonly N: number;
  readonly r: number;
  readonly p: number;
  readonly salt: Buffer;
  readonly key: Buffer;
}

const PREFIX = 'scrypt';

function encode(params: { N: number; r: number; p: number }, salt: Buffer, key: Buffer): string {
  return [
    PREFIX,
    params.N,
    params.r,
    params.p,
    salt.toString('base64url'),
    key.toString('base64url'),
  ].join('$');
}

function parse(stored: string): ParsedHash | undefined {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== PREFIX) return undefined;
  const [, n, r, p, salt, key] = parts as [string, string, string, string, string, string];
  const N = Number(n);
  const rr = Number(r);
  const pp = Number(p);
  if (![N, rr, pp].every((v) => Number.isInteger(v) && v > 0)) return undefined;
  const saltBuf = Buffer.from(salt, 'base64url');
  const keyBuf = Buffer.from(key, 'base64url');
  if (saltBuf.length === 0 || keyBuf.length === 0) return undefined;
  return { N, r: rr, p: pp, salt: saltBuf, key: keyBuf };
}

/**
 * scrypt によるハッシュ化と照合（NFR8.1・NFR8.3）。
 * 照合は 1 つの関数（verifyAgainst）にまとめ、利用者名の有無で処理の形を変えない。
 */
export class PasswordService {
  readonly #scrypt: ScryptFn;
  readonly #dummyHash: string;

  private constructor(scryptFn: ScryptFn, dummyHash: string) {
    this.#scrypt = scryptFn;
    this.#dummyHash = dummyHash;
  }

  /** ダミーのハッシュを、本物と同じ条件で 1 回だけ作り、使い回す。 */
  static async create(scryptFn: ScryptFn = nodeScrypt): Promise<PasswordService> {
    const dummy = await hashWith(scryptFn, randomBytes(24).toString('base64url'));
    return new PasswordService(scryptFn, dummy);
  }

  hash(password: string): Promise<string> {
    return hashWith(this.#scrypt, password);
  }

  /**
   * 保存したハッシュ（なければダミー）に対して、scrypt を必ず 1 回実行して照合する。
   * 保存したハッシュがない・壊れているときは、ダミーに対して照合し、必ず false を返す。
   */
  async verifyAgainst(stored: string | undefined, password: string): Promise<boolean> {
    const parsedStored = stored === undefined ? undefined : parse(stored);
    const target = parsedStored ?? (parse(this.#dummyHash) as ParsedHash);
    const key = await this.#scrypt(password, target.salt, target.key.length, {
      N: target.N,
      r: target.r,
      p: target.p,
      maxmem: SCRYPT_MAXMEM,
    });
    const same = key.length === target.key.length && timingSafeEqual(key, target.key);
    return parsedStored !== undefined && same;
  }
}

async function hashWith(scryptFn: ScryptFn, password: string): Promise<string> {
  const salt = randomBytes(SCRYPT_SALT_BYTES);
  const params = { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM };
  const key = await scryptFn(password, salt, SCRYPT_KEY_BYTES, params);
  return encode(params, salt, key);
}
