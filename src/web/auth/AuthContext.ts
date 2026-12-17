import { createContext, useContext } from 'react';
import type { MeResponse } from '../../shared/auth.ts';
import type { Result } from '../../shared/result.ts';

export interface AuthContextValue {
  /** ログイン中の利用者名と権限（BR2.3）。 */
  readonly me: MeResponse;
  /** ログアウトして、ログイン画面へ移る（W3）。 */
  logout(): Promise<void>;
  /**
   * 操作の結果が unauthenticated のとき、ログイン画面へ移る（期限切れは知らせる。W4）。
   * unauthenticated でなければ false を返し、何もしない。
   */
  reportResult(result: Result<unknown>): boolean;
}

export const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (value === undefined) {
    throw new Error('useAuth は AuthGate の中で使います');
  }
  return value;
}

/** ログイン画面へ移るときに、location の state で渡す値。 */
export interface LoginLocationState {
  readonly returnTo?: string;
  readonly reason?: 'expired';
}
