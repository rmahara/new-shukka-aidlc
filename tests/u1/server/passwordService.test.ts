import { describe, expect, it } from 'vitest';
import {
  PasswordService,
  SCRYPT_KEY_BYTES,
  SCRYPT_N,
  SCRYPT_SALT_BYTES,
} from '../../../src/server/identity/passwordService.ts';
import type { ScryptFn } from '../../../src/server/identity/passwordService.ts';
import { scrypt } from 'node:crypto';

function countingScrypt(): { fn: ScryptFn; calls: () => number } {
  let n = 0;
  const fn: ScryptFn = (password, salt, keyLength, params) => {
    n += 1;
    return new Promise((resolve, reject) => {
      scrypt(password, salt, keyLength, params, (e, k) => (e === null ? resolve(k) : reject(e)));
    });
  };
  return { fn, calls: () => n };
}

describe('PasswordService', () => {
  it('正しいパスワードは一致し、誤りは一致しない', async () => {
    const service = await PasswordService.create();
    const hash = await service.hash('test-pass-1');
    expect(await service.verifyAgainst(hash, 'test-pass-1')).toBe(true);
    expect(await service.verifyAgainst(hash, 'test-pass-2')).toBe(false);
  });

  it('保存の形はパラメータ・塩・鍵で、元の値を含まない。コストは下げていない', async () => {
    const service = await PasswordService.create();
    const hash = await service.hash('plain-secret-x');
    const [prefix, n, r, p, salt, key] = hash.split('$');
    expect(prefix).toBe('scrypt');
    expect(Number(n)).toBe(SCRYPT_N);
    expect(SCRYPT_N).toBeGreaterThanOrEqual(2 ** 15);
    expect([r, p]).toEqual(['8', '1']);
    expect(Buffer.from(salt ?? '', 'base64url').length).toBeGreaterThanOrEqual(SCRYPT_SALT_BYTES);
    expect(Buffer.from(key ?? '', 'base64url').length).toBe(SCRYPT_KEY_BYTES);
    expect(hash).not.toContain('plain-secret-x');
  });

  it('同じパスワードでも、塩が毎回違うのでハッシュが違う', async () => {
    const service = await PasswordService.create();
    const [a, b] = await Promise.all([service.hash('same-pass'), service.hash('same-pass')]);
    expect(a).not.toBe(b);
  });

  it('保存したハッシュがない（存在しない利用者）でも scrypt を 1 回呼び、必ず false', async () => {
    const counter = countingScrypt();
    const service = await PasswordService.create(counter.fn);
    const hash = await service.hash('some-pass');
    const base = counter.calls();
    expect(await service.verifyAgainst(hash, 'some-pass')).toBe(true);
    expect(counter.calls() - base).toBe(1);
    expect(await service.verifyAgainst(undefined, 'some-pass')).toBe(false);
    expect(counter.calls() - base).toBe(2);
    expect(await service.verifyAgainst(undefined, '')).toBe(false);
    expect(counter.calls() - base).toBe(3);
  });

  it('壊れた保存値は、ダミーに対して照合し、false になる', async () => {
    const counter = countingScrypt();
    const service = await PasswordService.create(counter.fn);
    const base = counter.calls();
    expect(await service.verifyAgainst('not-a-hash', 'x')).toBe(false);
    expect(await service.verifyAgainst('scrypt$a$b$c$d$e', 'x')).toBe(false);
    expect(counter.calls() - base).toBe(2);
  });
});
