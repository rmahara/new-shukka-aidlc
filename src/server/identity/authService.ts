import type { MeResponse } from '../../shared/auth.ts';
import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { PasswordService } from './passwordService.ts';
import type { Session, SessionStore } from './sessionStore.ts';
import type { UserStore } from './userStore.ts';

export const LOGIN_FAILED_MESSAGE = '利用者名またはパスワードが違います';
export const UNAUTHENTICATED_MESSAGE = 'ログインしてください';
export const FORBIDDEN_MESSAGE = 'この操作は管理者だけができます';

/** 記録の窓口。イベント名と項目だけを渡す（パスワード・Session の識別子は渡さない）。 */
export type EventSink = (
  level: 'info' | 'warn',
  event: string,
  fields: Readonly<Record<string, unknown>>,
) => void;

export interface LoginOutcome {
  readonly result: Result<MeResponse>;
  /** 成功のときだけ。Cookie に載せるのは呼び出し側。 */
  readonly session?: Session;
}

export type AuthenticateOutcome =
  | { readonly kind: 'ok'; readonly session: Session }
  | { readonly kind: 'denied'; readonly result: Result<never> };

export function loginFailure(): Result<never> {
  return fail('invalid_input', LOGIN_FAILED_MESSAGE);
}

export function unauthenticated(expired: boolean): Result<never> {
  return fail('unauthenticated', UNAUTHENTICATED_MESSAGE, {
    details: expired ? { reason: 'expired' } : {},
  });
}

export interface AuthServiceDeps {
  readonly users: UserStore;
  readonly sessions: SessionStore;
  readonly passwords: PasswordService;
  readonly events?: EventSink;
}

/** login・logout・me・requireAdmin の判断（BR1.x・BR2.x）。 */
export class AuthService {
  readonly #deps: AuthServiceDeps;

  constructor(deps: AuthServiceDeps) {
    this.#deps = deps;
  }

  #emit(level: 'info' | 'warn', event: string, fields: Record<string, unknown> = {}): void {
    this.#deps.events?.(level, event, fields);
  }

  /**
   * 空・空白・存在しない利用者名・誤パスワードは、すべて同じ失敗にする。
   * どの場合も、scrypt をちょうど 1 回実行する（BR1.5・NFR8.3）。
   */
  async login(userName: string, password: string): Promise<LoginOutcome> {
    const blank = userName.trim() === '' || password.trim() === '';
    const user = blank ? undefined : this.#deps.users.get(userName);
    const matched = await this.#deps.passwords.verifyAgainst(user?.passwordHash, password);
    if (user === undefined || !matched || blank) {
      this.#emit('warn', 'auth.login.failure');
      return { result: loginFailure() };
    }
    const session = this.#deps.sessions.create(user.userName, user.role);
    this.#emit('info', 'auth.login.success', { userName: user.userName });
    return { result: ok({ userName: user.userName, role: user.role }), session };
  }

  /**
   * ログインの入力の形が壊れているときの失敗。ダミーの照合を 1 回行ってから、同じ失敗を返す
   * （形の違いで、応答の時間が変わらないように。NFR8.3）。
   */
  async rejectLogin(): Promise<Result<never>> {
    await this.#deps.passwords.verifyAgainst(undefined, '');
    this.#emit('warn', 'auth.login.failure');
    return loginFailure();
  }

  logout(session: Session): Result<null> {
    this.#deps.sessions.remove(session.sessionId);
    this.#emit('info', 'auth.logout', { userName: session.userName });
    return ok(null);
  }

  me(session: Session): Result<MeResponse> {
    return ok({ userName: session.userName, role: session.role });
  }

  /**
   * 入口の Session の確認（BR1.8・BR1.10）。touch が true のときだけ lastActivityAt を更新する。
   * 期限切れは reason = expired つきの unauthenticated。
   */
  authenticate(sessionId: string | undefined, touch: boolean): AuthenticateOutcome {
    const lookup = this.#deps.sessions.resolve(sessionId, touch);
    if (lookup.kind === 'active') return { kind: 'ok', session: lookup.session };
    if (lookup.kind === 'expired') {
      this.#emit('info', 'auth.session.expired', { userName: lookup.userName });
      return { kind: 'denied', result: unauthenticated(true) };
    }
    return { kind: 'denied', result: unauthenticated(false) };
  }

  /** C1: 管理者だけの操作の前に呼ぶ（BR2.1）。 */
  requireAdmin(session: Session | undefined): Result<null> {
    if (session === undefined) return unauthenticated(false);
    if (session.role !== 'administrator') return fail('forbidden', FORBIDDEN_MESSAGE);
    return ok(null);
  }
}
