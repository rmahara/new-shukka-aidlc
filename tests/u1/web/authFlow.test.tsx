import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router';
import type { InitialEntry } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/web/App.tsx';
import { NETWORK_ERROR_MESSAGE, toResult } from '../../../src/web/api/client.ts';
import { AuthGate } from '../../../src/web/auth/AuthGate.tsx';
import { useAuth } from '../../../src/web/auth/AuthContext.ts';
import { sanitizeReturnTo } from '../../../src/web/auth/returnTo.ts';
import { EXPIRED_NOTICE } from '../../../src/web/screens/LoginScreen.tsx';
import { MENU_GROUPS } from '../../../src/web/screens/menuItems.ts';
import { ME_ADMIN, ME_USER, failBody, mockFetch, okBody } from './fetchMock.ts';
import type { MockReply } from './fetchMock.ts';

afterEach(() => {
  vi.unstubAllGlobals();
});

function renderApp(entry: InitialEntry = '/') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
    </MemoryRouter>,
  );
}

const UNAUTHENTICATED = failBody(401, 'unauthenticated', 'ログインしてください');
const EXPIRED = failBody(401, 'unauthenticated', 'ログインしてください', { reason: 'expired' });
const LOGIN_FAILED = failBody(400, 'invalid_input', '利用者名またはパスワードが違います');

/** me が最初は 401、ログインのあとは成功、という典型の流れ。 */
function sessionMock(first: MockReply, afterLogin: unknown = ME_ADMIN) {
  let loggedIn = false;
  return mockFetch((url, init) => {
    if (url === '/api/auth/login' && init?.method === 'POST') {
      loggedIn = true;
      return okBody(afterLogin);
    }
    if (url === '/api/auth/logout') {
      loggedIn = false;
      return okBody(null);
    }
    return loggedIn ? okBody(afterLogin) : first;
  });
}

async function fillAndLogin(user: ReturnType<typeof userEvent.setup>, name: string, pw: string) {
  await user.type(await screen.findByTestId('login-user-name'), name);
  await user.type(screen.getByTestId('login-password'), pw);
  await user.click(screen.getByTestId('login-submit'));
}

describe('AuthGate（401 でログイン画面へ。戻り先）', () => {
  it('ログイン済みなら、そのまま画面（メニュー）を出す。確認は 1 回', async () => {
    const fetchMock = mockFetch(() => okBody(ME_ADMIN));
    renderApp('/');
    expect(await screen.findByTestId('screen-user')).toHaveTextContent('admin（管理者）');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('未ログインなら、ログイン画面へ移り、ログイン後に開こうとした場所へ戻る', async () => {
    sessionMock(UNAUTHENTICATED);
    const user = userEvent.setup();
    renderApp('/unknown-screen?shipDate=2026-12-09');
    expect(await screen.findByTestId('login-screen')).toBeInTheDocument();
    expect(screen.queryByTestId('login-expired')).toBeNull();
    await fillAndLogin(user, 'admin', 'pw-fixture');
    expect(await screen.findByTestId('not-found-body')).toBeInTheDocument();
  });

  it('期限切れ（reason = expired）のときは、その旨をログイン画面で知らせる', async () => {
    mockFetch(() => EXPIRED);
    renderApp('/');
    expect(await screen.findByTestId('login-expired')).toHaveTextContent(EXPIRED_NOTICE);
  });

  it('確認に失敗（通信など）したときは、ログイン画面へ移らず、失敗を知らせる', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    renderApp('/');
    expect(await screen.findByTestId('gate-failed')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
    expect(screen.queryByTestId('login-screen')).toBeNull();
  });

  it('画面の操作の結果が unauthenticated のとき、reportResult でログイン画面へ移る', async () => {
    mockFetch(() => okBody(ME_USER));
    function Probe() {
      const { reportResult } = useAuth();
      return (
        <button
          data-testid="probe"
          onClick={() => {
            const handled = reportResult(toResult(EXPIRED.body));
            const other = reportResult(toResult(failBody(409, 'duplicate', 'x').body));
            document.title = `${handled}-${other}`;
          }}
        >
          probe
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={['/x']}>
        <Routes>
          <Route path="/login" element={<p data-testid="at-login" />} />
          <Route element={<AuthGate />}>
            <Route path="/x" element={<Probe />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    await userEvent.setup().click(await screen.findByTestId('probe'));
    expect(await screen.findByTestId('at-login')).toBeInTheDocument();
    expect(document.title).toBe('true-false');
  });

  it('useAuth は、入口の外で使うと失敗する', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Bad() {
      useAuth();
      return null;
    }
    expect(() => render(<Bad />)).toThrow('AuthGate');
    spy.mockRestore();
  });
});

describe('LoginScreen（S-0）', () => {
  it('戻り先がなければメニューへ。外のアドレスの戻り先は捨てて、メニューへ', async () => {
    sessionMock(UNAUTHENTICATED);
    const user = userEvent.setup();
    renderApp({ pathname: '/login', state: { returnTo: '//evil.example/x' } });
    await fillAndLogin(user, 'admin', 'pw-fixture');
    expect(await screen.findByTestId('menu-item-plans')).toBeInTheDocument();
  });

  it('失敗すると、同じ文だけを出し、利用者名は残し、パスワードは消す', async () => {
    mockFetch(() => LOGIN_FAILED);
    const user = userEvent.setup();
    renderApp('/login');
    await fillAndLogin(user, 'admin', 'wrong-pw');
    expect(await screen.findByTestId('login-error')).toHaveTextContent(
      'エラー: 利用者名またはパスワードが違います',
    );
    expect(screen.getByTestId('login-user-name')).toHaveValue('admin');
    expect(screen.getByTestId('login-password')).toHaveValue('');
    expect(screen.getByTestId('login-password')).toHaveFocus();
    expect(screen.getByTestId('login-submit')).toBeEnabled();
  });

  it('Enter では送信しない。利用者名からパスワード、パスワードからボタンへ移る', async () => {
    const fetchMock = mockFetch(() => LOGIN_FAILED);
    const user = userEvent.setup();
    renderApp('/login');
    await user.click(await screen.findByTestId('login-user-name'));
    await user.keyboard('admin{Enter}');
    expect(screen.getByTestId('login-password')).toHaveFocus();
    await user.keyboard('pw{Enter}');
    expect(screen.getByTestId('login-submit')).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('処理中はボタンを押せず、続けて押しても 1 回しか送らない', async () => {
    let release: (r: MockReply) => void = () => undefined;
    const fetchMock = mockFetch(
      () =>
        new Promise<MockReply>((resolve) => {
          release = resolve;
        }),
    );
    const user = userEvent.setup();
    renderApp('/login');
    await user.type(await screen.findByTestId('login-user-name'), 'admin');
    await user.type(screen.getByTestId('login-password'), 'pw');
    await user.click(screen.getByTestId('login-submit'));
    await waitFor(() => expect(screen.getByTestId('login-submit')).toBeDisabled());
    await user.click(screen.getByTestId('login-submit'));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    release(LOGIN_FAILED);
    await waitFor(() => expect(screen.getByTestId('login-submit')).toBeEnabled());
  });

  it('通信に失敗したときは、エラーを知らせる', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    const user = userEvent.setup();
    renderApp('/login');
    await fillAndLogin(user, 'admin', 'pw');
    expect(await screen.findByTestId('login-error')).toHaveTextContent(NETWORK_ERROR_MESSAGE);
  });
});

describe('MenuScreen（S-1）', () => {
  const allLabels = MENU_GROUPS.flatMap((g) => g.items.map((i) => i.label));

  it.each([
    ['管理者', ME_ADMIN],
    ['一般', ME_USER],
  ])(
    '%s にも、マスタ・出荷・帳票の項目を、旧アプリの用語で出す（権限で出し分けない）',
    async (_n, me) => {
      mockFetch(() => okBody(me));
      renderApp('/');
      await screen.findByTestId('menu-item-plans');
      for (const label of allLabels) {
        expect(screen.getByRole('button', { name: label })).toBeInTheDocument();
      }
      expect(allLabels).toContain('動荷重（表面水含む）');
      expect(allLabels).toContain('単位量計量印字記録');
      expect(screen.queryByText('納入書')).toBeNull();
      expect(screen.queryByTestId('frame-menu')).toBeNull();
      expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual([
        'マスタ',
        '出荷',
        '帳票',
      ]);
    },
  );

  it('ログアウトを押すと、API を呼んで、ログイン画面へ移る', async () => {
    const fetchMock = sessionMock(UNAUTHENTICATED);
    const user = userEvent.setup();
    renderApp({ pathname: '/login', state: {} });
    await fillAndLogin(user, 'admin', 'pw');
    await user.click(await screen.findByTestId('frame-logout'));
    expect(await screen.findByTestId('login-screen')).toBeInTheDocument();
    const calls = fetchMock.mock.calls.map(
      (c) => `${(c[1] as RequestInit | undefined)?.method} ${String(c[0])}`,
    );
    expect(calls).toContain('POST /api/auth/logout');
  });

  it('キーボードだけで、項目を選んで開ける（Tab と Enter）。メニューへ戻れる', async () => {
    // 先頭の項目（契約マスタ）は、u3 で画面ができた。その一覧の読み出しには、空の一覧を返す。
    mockFetch((url) => (url === '/api/contracts' ? okBody([]) : okBody(ME_USER)));
    const user = userEvent.setup();
    renderApp('/');
    await screen.findByTestId('menu-item-contracts');
    await user.tab(); // ログアウト
    expect(screen.getByTestId('frame-logout')).toHaveFocus();
    await user.tab(); // 先頭の項目
    expect(screen.getByTestId('menu-item-contracts')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByTestId('screen-title', {}, { timeout: 15000 })).toHaveTextContent(
      '契約マスタ',
    );
    await user.click(screen.getByTestId('frame-menu'));
    expect(await screen.findByTestId('menu-item-contracts')).toBeInTheDocument();
  });
});

describe('API クライアント（Result への正規化）', () => {
  it('知らない kind は unexpected と同じに扱う', () => {
    const r = toResult({
      ok: false,
      value: null,
      errors: [{ kind: 'weird', message: 'm' }],
      warnings: [],
    });
    expect(r.errors[0]).toMatchObject({ kind: 'unexpected', message: 'm', field: '' });
  });

  it('壊れた本文・errors のない失敗は unexpected。成功の中身はそのまま', () => {
    expect(toResult('nope').errors[0]?.kind).toBe('unexpected');
    expect(toResult({ ok: false }).errors[0]?.kind).toBe('unexpected');
    const ok = toResult<{ a: number }>({
      ok: true,
      value: { a: 1 },
      errors: [],
      warnings: [{ kind: 'w', message: 'x' }],
    });
    expect(ok.value).toEqual({ a: 1 });
    expect(ok.warnings[0]).toMatchObject({ kind: 'w', message: 'x' });
  });

  it('戻り先の検査は、サーバーと同じ決まり', () => {
    expect(sanitizeReturnTo('/plans')).toBe('/plans');
    expect(sanitizeReturnTo('https://evil.example')).toBeUndefined();
    expect(sanitizeReturnTo('//evil.example')).toBeUndefined();
  });
});
