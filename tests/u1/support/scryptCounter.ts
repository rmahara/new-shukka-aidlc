import { scrypt } from 'node:crypto';
import type { ScryptFn } from '../../../src/server/identity/passwordService.ts';

/** 本物の scrypt を呼びながら、呼び出しの回数を数える差し替え（コストは下げない）。 */
export function countingScrypt(): { fn: ScryptFn; calls: () => number } {
  let n = 0;
  const fn: ScryptFn = (password, salt, keyLength, params) => {
    n += 1;
    return new Promise((resolve, reject) => {
      scrypt(password, salt, keyLength, params, (e, k) => (e === null ? resolve(k) : reject(e)));
    });
  };
  return { fn, calls: () => n };
}
