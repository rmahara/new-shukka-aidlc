import { useCallback, useEffect, useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import type { MeResponse } from '../../shared/auth.ts';
import type { Result } from '../../shared/result.ts';
import { fetchMe, logout as apiLogout } from '../api/client.ts';
import { StatusMessage } from '../frame/StatusMessage.tsx';
import { AuthContext } from './AuthContext.ts';
import type { AuthContextValue, LoginLocationState } from './AuthContext.ts';

type GateState =
  | { readonly status: 'checking' }
  | { readonly status: 'ready'; readonly me: MeResponse }
  | { readonly status: 'failed'; readonly message: string };

function isUnauthenticated(result: Result<unknown>): boolean {
  return result.errors.some((e) => e.kind === 'unauthenticated');
}

function isExpired(result: Result<unknown>): boolean {
  return result.errors.some(
    (e) => e.kind === 'unauthenticated' && e.details['reason'] === 'expired',
  );
}

/**
 * 入口（画面側。BR1.10）。ログインしていなければ、ログイン画面へ移り、開こうとした場所を戻り先として覚える。
 * 守りの本体はサーバー（API の 401）。ここは、画面の移動のための確認。
 */
export function AuthGate() {
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState<GateState>({ status: 'checking' });
  const here = `${location.pathname}${location.search}`;

  const goToLogin = useCallback(
    (expired: boolean) => {
      const next: LoginLocationState = expired
        ? { returnTo: here, reason: 'expired' }
        : { returnTo: here };
      void navigate('/login', { replace: true, state: next });
    },
    [navigate, here],
  );

  useEffect(() => {
    let cancelled = false;
    void fetchMe().then((result) => {
      if (cancelled) return;
      if (result.ok && result.value !== null) {
        setState({ status: 'ready', me: result.value });
      } else if (isUnauthenticated(result)) {
        goToLogin(isExpired(result));
      } else {
        setState({ status: 'failed', message: result.errors[0]?.message ?? '確認に失敗しました' });
      }
    });
    return () => {
      cancelled = true;
    };
    // 入口の確認は、最初に開いたときだけ行う。移動のたびに呼ばない。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const value = useMemo<AuthContextValue | undefined>(() => {
    if (state.status !== 'ready') return undefined;
    return {
      me: state.me,
      logout: async () => {
        await apiLogout();
        void navigate('/login', { replace: true });
      },
      reportResult: (result) => {
        if (!isUnauthenticated(result)) return false;
        goToLogin(isExpired(result));
        return true;
      },
    };
  }, [state, navigate, goToLogin]);

  if (state.status === 'failed') {
    return (
      <div className="login-panel" data-testid="gate-failed">
        <StatusMessage kind="error">{state.message}</StatusMessage>
        <button
          type="button"
          className="btn"
          data-testid="gate-reload"
          onClick={() => window.location.reload()}
        >
          再読み込み
        </button>
      </div>
    );
  }
  if (value === undefined) {
    return (
      <p className="list-state" role="status" data-testid="gate-checking">
        確認中です…
      </p>
    );
  }
  return (
    <AuthContext.Provider value={value}>
      <Outlet />
    </AuthContext.Provider>
  );
}
