import { randomBytes } from 'node:crypto';
import type { Role } from '../../shared/auth.ts';

/** 無操作で期限切れになる時間（BR1.8）。ちょうどこの時間で期限切れ。 */
export const SESSION_IDLE_LIMIT_MS = 30 * 60 * 1000;
/** 同時の Session の上限（NFR7.1）。 */
export const MAX_SESSIONS = 100;
/** 期限切れを取り除く間隔（NFR7.11）。 */
export const SWEEP_INTERVAL_MS = 10 * 60 * 1000;
const SESSION_ID_BYTES = 32;

export interface Session {
  readonly sessionId: string;
  readonly userName: string;
  readonly role: Role;
  readonly startedAt: number;
  readonly lastActivityAt: number;
}

export type SessionLookup =
  | { readonly kind: 'active'; readonly session: Session }
  | { readonly kind: 'expired'; readonly userName: string }
  | { readonly kind: 'none' };

export interface SessionClock {
  now(): number;
}

const systemClock: SessionClock = { now: () => Date.now() };

/**
 * メモリ上の Session の窓口（T8）。作る・取る（resolve）・更新する・取り除く・掃除する。
 * Map は挿入の順を保つので、操作のたびに入れ直して「最後に使った順」にする（上限のときは先頭を追い出す）。
 */
export class SessionStore {
  readonly #sessions = new Map<string, Session>();
  readonly #clock: SessionClock;
  #timer: NodeJS.Timeout | undefined;

  constructor(clock: SessionClock = systemClock) {
    this.#clock = clock;
  }

  get size(): number {
    return this.#sessions.size;
  }

  create(userName: string, role: Role): Session {
    while (this.#sessions.size >= MAX_SESSIONS) {
      const oldest = this.#sessions.keys().next();
      if (oldest.done === true) break;
      this.#sessions.delete(oldest.value);
    }
    const now = this.#clock.now();
    const session: Session = {
      sessionId: randomBytes(SESSION_ID_BYTES).toString('base64url'),
      userName,
      role,
      startedAt: now,
      lastActivityAt: now,
    };
    this.#sessions.set(session.sessionId, session);
    return session;
  }

  /**
   * Session を引く。期限切れは取り除いて expired を返す。
   * touch が true で有効なら、lastActivityAt を現在にする（me は false。BR1.8）。
   */
  resolve(sessionId: string | undefined, touch: boolean): SessionLookup {
    if (sessionId === undefined) return { kind: 'none' };
    const found = this.#sessions.get(sessionId);
    if (found === undefined) return { kind: 'none' };
    const now = this.#clock.now();
    if (now - found.lastActivityAt >= SESSION_IDLE_LIMIT_MS) {
      this.#sessions.delete(sessionId);
      return { kind: 'expired', userName: found.userName };
    }
    if (!touch) return { kind: 'active', session: found };
    const updated: Session = { ...found, lastActivityAt: now };
    this.#sessions.delete(sessionId);
    this.#sessions.set(sessionId, updated);
    return { kind: 'active', session: updated };
  }

  remove(sessionId: string): boolean {
    return this.#sessions.delete(sessionId);
  }

  /** 期限切れを取り除き、取り除いた数を返す。 */
  sweep(): number {
    const now = this.#clock.now();
    let removed = 0;
    for (const [id, session] of this.#sessions) {
      if (now - session.lastActivityAt >= SESSION_IDLE_LIMIT_MS) {
        this.#sessions.delete(id);
        removed += 1;
      }
    }
    return removed;
  }

  /** 掃除のタイマーを始める。unref するので、プロセスの終了を妨げない。 */
  startSweeper(intervalMs: number = SWEEP_INTERVAL_MS): void {
    if (this.#timer !== undefined) return;
    this.#timer = setInterval(() => this.sweep(), intervalMs);
    this.#timer.unref();
  }

  stopSweeper(): void {
    if (this.#timer === undefined) return;
    clearInterval(this.#timer);
    this.#timer = undefined;
  }
}
