import type { SessionClock } from '../../../src/server/identity/sessionStore.ts';

/** 時刻を進められる時計（テスト用）。 */
export class FakeClock implements SessionClock {
  #time: number;

  constructor(start = 1_700_000_000_000) {
    this.#time = start;
  }

  now(): number {
    return this.#time;
  }

  advance(ms: number): void {
    this.#time += ms;
  }
}

export const MINUTE = 60 * 1000;
export const SECOND = 1000;
