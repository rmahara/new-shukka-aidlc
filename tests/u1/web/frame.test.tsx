import { render, renderHook, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { fail, ok } from '../../../src/shared/result.ts';
import { FieldError, errorsForField } from '../../../src/web/frame/FieldError.tsx';
import { ListStates } from '../../../src/web/frame/ListStates.tsx';
import { ScreenFrame } from '../../../src/web/frame/ScreenFrame.tsx';
import { StatusMessage } from '../../../src/web/frame/StatusMessage.tsx';
import { messagesFromResult } from '../../../src/web/frame/messages.ts';
import { useSubmitGuard } from '../../../src/web/frame/useSubmitGuard.ts';

describe('ScreenFrame', () => {
  const base = { title: '出荷予定', userName: 'admin', onMenu: vi.fn(), onLogout: vi.fn() };

  it('画面名・利用者名・「メニューへ」・「ログアウト」とメッセージ欄を出す', () => {
    render(
      <ScreenFrame {...base} roleLabel="管理者">
        <p>本文</p>
      </ScreenFrame>,
    );
    expect(screen.getByTestId('screen-title')).toHaveTextContent('出荷予定');
    expect(screen.getByTestId('screen-user')).toHaveTextContent('admin（管理者）');
    expect(screen.getByTestId('frame-menu')).toHaveTextContent('メニューへ');
    expect(screen.getByTestId('frame-logout')).toHaveTextContent('ログアウト');
    expect(screen.getByTestId('message-area')).toBeInTheDocument();
    expect(screen.getByText('本文')).toBeInTheDocument();
  });

  it('ボタンを押すと、呼び出し側の処理が呼ばれる。メニューでは「メニューへ」を出さない', async () => {
    const onMenu = vi.fn();
    const onLogout = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <ScreenFrame {...base} onMenu={onMenu} onLogout={onLogout}>
        x
      </ScreenFrame>,
    );
    await user.click(screen.getByTestId('frame-menu'));
    await user.click(screen.getByTestId('frame-logout'));
    expect(onMenu).toHaveBeenCalledTimes(1);
    expect(onLogout).toHaveBeenCalledTimes(1);
    rerender(
      <ScreenFrame {...base} showMenuButton={false}>
        x
      </ScreenFrame>,
    );
    expect(screen.queryByTestId('frame-menu')).toBeNull();
  });

  it('メッセージ欄は、Result の errors・warnings をそのまま出す', () => {
    const result = {
      ...fail('invalid_input', '入力が違います', { field: 'shipDate' }),
      warnings: [{ kind: 'digits', field: '', message: '桁を減らします', details: {} }],
    };
    render(
      <ScreenFrame {...base} messages={messagesFromResult(result)}>
        x
      </ScreenFrame>,
    );
    const area = screen.getByTestId('message-area');
    expect(area).toHaveTextContent('エラー: 入力が違います');
    expect(area).toHaveTextContent('警告: 桁を減らします');
    expect(messagesFromResult(ok(1))).toEqual([]);
  });
});

describe('StatusMessage（色に頼らない表示）', () => {
  it.each([
    ['success', '成功', '✔'],
    ['error', 'エラー', '✖'],
    ['warning', '警告', '▲'],
  ] as const)('%s は、文字のラベルとアイコンを必ず付ける', (kind, label, icon) => {
    render(<StatusMessage kind={kind}>登録しました。</StatusMessage>);
    const el = screen.getByTestId(`status-${kind}`);
    expect(el).toHaveTextContent(`${label}: 登録しました。`);
    expect(el.querySelector('.status-icon')).toHaveTextContent(icon);
  });

  it('エラーは role=alert、成功は role=status', () => {
    render(
      <>
        <StatusMessage kind="error">e</StatusMessage>
        <StatusMessage kind="success">s</StatusMessage>
      </>,
    );
    expect(screen.getByTestId('status-error')).toHaveAttribute('role', 'alert');
    expect(screen.getByTestId('status-success')).toHaveAttribute('role', 'status');
  });
});

describe('FieldError', () => {
  const errors = [
    { kind: 'invalid_input' as const, field: 'shipDate', message: '日付が違います', details: {} },
    { kind: 'invalid_input' as const, field: 'quantity', message: '数量が違います', details: {} },
  ];

  it('指定した欄のエラーだけを、欄の名前に結びつけて出す', () => {
    render(<FieldError field="shipDate" errors={errors} />);
    expect(screen.getByTestId('field-error-shipDate')).toHaveTextContent('日付が違います');
    expect(screen.getByTestId('field-error-shipDate')).toHaveAttribute('id', 'shipDate-error');
    expect(screen.queryByText('数量が違います')).toBeNull();
    expect(errorsForField(errors, 'quantity')).toHaveLength(1);
  });

  it('その欄のエラーがなければ、何も出さない', () => {
    const { container } = render(<FieldError field="remark" errors={errors} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ListStates（3 つの状態は別の表示）', () => {
  it('読み込み中・0 件・失敗・一覧を、別の表示にする', () => {
    const { rerender } = render(<ListStates state="loading" />);
    expect(screen.getByTestId('list-loading')).toHaveTextContent('読み込み中');
    rerender(<ListStates state="empty" />);
    expect(screen.getByTestId('list-empty')).toHaveTextContent('データがありません');
    rerender(<ListStates state="error" errorMessage="サーバーに届きません" />);
    expect(screen.getByTestId('list-error')).toHaveTextContent('エラー: サーバーに届きません');
    rerender(
      <ListStates state="ready">
        <ul data-testid="rows">
          <li>1 行</li>
        </ul>
      </ListStates>,
    );
    expect(screen.getByTestId('rows')).toBeInTheDocument();
    expect(screen.queryByTestId('list-empty')).toBeNull();
  });

  it('失敗の表示には再読み込みのボタンがある', async () => {
    const onReload = vi.fn();
    render(<ListStates state="error" onReload={onReload} />);
    await userEvent.setup().click(screen.getByTestId('list-reload'));
    expect(onReload).toHaveBeenCalledTimes(1);
  });
});

describe('useSubmitGuard', () => {
  it('処理中だけ pending。続けて呼ばれた分は実行しない。終わると有効に戻る', async () => {
    const { result } = renderHook(() => useSubmitGuard());
    let release: () => void = () => undefined;
    const action = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = () => resolve('done');
        }),
    );
    let first: Promise<string | undefined> = Promise.resolve(undefined);
    act(() => {
      first = result.current.run(action);
    });
    expect(result.current.pending).toBe(true);
    await expect(result.current.run(action)).resolves.toBeUndefined();
    expect(action).toHaveBeenCalledTimes(1);
    await act(async () => {
      release();
      await first;
    });
    expect(result.current.pending).toBe(false);
    expect(await result.current.run(async () => 'again')).toBe('again');
  });

  it('失敗（例外）のときも、有効に戻る', async () => {
    const { result } = renderHook(() => useSubmitGuard());
    await act(async () => {
      await expect(result.current.run(() => Promise.reject(new Error('x')))).rejects.toThrow('x');
    });
    expect(result.current.pending).toBe(false);
  });
});
