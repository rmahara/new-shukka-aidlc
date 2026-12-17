import { useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { Result } from '../../shared/result.ts';
import { login } from '../api/client.ts';
import { sanitizeReturnTo } from '../auth/returnTo.ts';
import { FieldError } from '../frame/FieldError.tsx';
import { onEnterMoveKeyDown, SUBMIT_MARK } from '../frame/enterMove.ts';
import { StatusMessage } from '../frame/StatusMessage.tsx';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';

export const EXPIRED_NOTICE =
  'しばらく操作がなかったためログアウトしました。入力の途中の内容は保存されていません。';

function stateOf(value: unknown): { returnTo: unknown; reason: unknown } {
  const s = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  return { returnTo: s['returnTo'], reason: s['reason'] };
}

/** S-0 ログイン。ログインはボタンで行う（Enter では送信しない）。 */
export function LoginScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { returnTo, reason } = stateOf(location.state);
  const [userName, setUserName] = useState('');
  const [password, setPassword] = useState('');
  const [failure, setFailure] = useState<Result<unknown> | undefined>(undefined);
  const guard = useSubmitGuard();
  const passwordRef = useRef<HTMLInputElement>(null);

  const submit = (): Promise<void | undefined> =>
    guard.run(async () => {
      const result = await login(userName, password);
      if (result.ok) {
        void navigate(sanitizeReturnTo(returnTo) ?? '/', { replace: true });
        return;
      }
      // 利用者名は残し、パスワードは消す（BR1.5）。
      setFailure(result);
      setPassword('');
      passwordRef.current?.focus();
    });

  return (
    <div className="login-panel" onKeyDown={onEnterMoveKeyDown} data-testid="login-screen">
      <h1>生コン出荷管理</h1>
      <h2>ログイン</h2>
      <div className="message-area" aria-live="polite">
        {reason === 'expired' && failure === undefined ? (
          <StatusMessage kind="warning" testId="login-expired">
            {EXPIRED_NOTICE}
          </StatusMessage>
        ) : null}
        {failure?.errors.map((e, index) => (
          <StatusMessage key={`${e.kind}-${index}`} kind="error" testId="login-error">
            {e.message}
          </StatusMessage>
        ))}
      </div>
      <div className="form-row">
        <label htmlFor="userName">利用者名 *</label>
        <input
          id="userName"
          name="userName"
          type="text"
          autoComplete="username"
          value={userName}
          onChange={(e) => setUserName(e.target.value)}
          data-testid="login-user-name"
        />
        <FieldError field="userName" errors={failure?.errors ?? []} />
      </div>
      <div className="form-row">
        <label htmlFor="password">パスワード *</label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          ref={passwordRef}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-testid="login-password"
        />
      </div>
      <button
        type="button"
        className="btn btn-primary"
        {...{ [SUBMIT_MARK]: '' }}
        disabled={guard.pending}
        onClick={() => void submit()}
        data-testid="login-submit"
      >
        ログイン
      </button>
    </div>
  );
}
