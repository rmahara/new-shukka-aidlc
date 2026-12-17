import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useLeaveWarning } from '../../../src/web/frame/useLeaveWarning.tsx';
import { useRowSelection } from '../../../src/web/frame/useRowSelection.ts';

interface Row {
  readonly code: string;
  readonly name: string;
}
const ROWS: readonly Row[] = [
  { code: 'A1', name: 'あ' },
  { code: 'B2', name: 'い' },
  { code: 'C3', name: 'う' },
];

function List(props: { rows?: readonly Row[]; onPick?: (r: Row, i: number) => void }) {
  const [code, setCode] = useState('');
  const rows = props.rows ?? ROWS;
  const selection = useRowSelection(rows, (row, index) => {
    setCode(row.code);
    props.onPick?.(row, index);
  });
  return (
    <div>
      <input
        data-testid="code-input"
        aria-label="code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
      />
      <div data-testid="list" tabIndex={0} onKeyDown={selection.onKeyDown}>
        {rows.map((r, i) => (
          <div key={r.code} data-testid={`row-${i}`} {...selection.getRowProps(i)}>
            {r.name}
          </div>
        ))}
      </div>
      <p data-testid="selected">{selection.selectedRow?.code ?? '-'}</p>
    </div>
  );
}

describe('useRowSelection（矢印キーで行を選ぶと、入力欄に出る）', () => {
  it('↓ で先頭から順に選び、選んだ行の内容が入力欄に出る', async () => {
    const user = userEvent.setup();
    render(<List />);
    await user.click(screen.getByTestId('list'));
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('code-input')).toHaveValue('A1');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('code-input')).toHaveValue('B2');
    expect(screen.getByTestId('row-1')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('row-0')).toHaveAttribute('aria-selected', 'false');
  });

  it('未選択での ↑ は最後の行。端では止まる（回り込まない）', async () => {
    const user = userEvent.setup();
    render(<List />);
    await user.click(screen.getByTestId('list'));
    await user.keyboard('{ArrowUp}');
    expect(screen.getByTestId('selected')).toHaveTextContent('C3');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByTestId('selected')).toHaveTextContent('C3');
    await user.keyboard('{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}');
    expect(screen.getByTestId('selected')).toHaveTextContent('A1');
  });

  it('Home・End で先頭・末尾。そのほかのキーは何もしない', async () => {
    const user = userEvent.setup();
    render(<List />);
    await user.click(screen.getByTestId('list'));
    await user.keyboard('{End}');
    expect(screen.getByTestId('selected')).toHaveTextContent('C3');
    await user.keyboard('{Home}');
    expect(screen.getByTestId('selected')).toHaveTextContent('A1');
    await user.keyboard('x');
    expect(screen.getByTestId('selected')).toHaveTextContent('A1');
  });

  it('クリックでも選べる。選んでいる行をもう一度選んでも、onSelect は重ねて呼ばない', async () => {
    const onPick = vi.fn();
    const user = userEvent.setup();
    render(<List onPick={onPick} />);
    await user.click(screen.getByTestId('row-2'));
    await user.click(screen.getByTestId('row-2'));
    expect(screen.getByTestId('code-input')).toHaveValue('C3');
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick).toHaveBeenCalledWith(ROWS[2], 2);
  });

  it('入力欄の中の矢印キーでは、行の選択を動かさない', () => {
    render(<List />);
    const input = screen.getByTestId('code-input');
    input.focus();
    const notPrevented = fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(notPrevented).toBe(true);
    expect(screen.getByTestId('selected')).toHaveTextContent('-');
  });

  it('一覧が空・短くなったときは、選んでいないのと同じ', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<List />);
    await user.click(screen.getByTestId('row-2'));
    rerender(<List rows={ROWS.slice(0, 1)} />);
    expect(screen.getByTestId('selected')).toHaveTextContent('-');
    rerender(<List rows={[]} />);
    fireEvent.keyDown(screen.getByTestId('list'), { key: 'ArrowDown' });
    expect(screen.getByTestId('selected')).toHaveTextContent('-');
  });

  it('キー入力から入力欄の更新までが同期で終わる（100 ミリ秒以内）', () => {
    render(<List />);
    const start = performance.now();
    fireEvent.keyDown(screen.getByTestId('list'), { key: 'ArrowDown' });
    expect(screen.getByTestId('code-input')).toHaveValue('A1');
    expect(performance.now() - start).toBeLessThan(100);
  });
});

function Screen(props: { onLeave: () => void; startDirty?: boolean }) {
  const [text, setText] = useState(props.startDirty === true ? 'x' : '');
  const leave = useLeaveWarning(text !== '');
  return (
    <div>
      <input
        data-testid="field"
        aria-label="f"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <button type="button" data-testid="go" onClick={() => leave.requestLeave(props.onLeave)}>
        メニューへ
      </button>
      {leave.dialog}
    </div>
  );
}

describe('useLeaveWarning（入力の途中で別の画面へ移るときの確認）', () => {
  it('入力の途中でなければ、確認なしですぐ移る', async () => {
    const onLeave = vi.fn();
    render(<Screen onLeave={onLeave} />);
    await userEvent.setup().click(screen.getByTestId('go'));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('入力の途中なら確認を出し、既定は「いいえ」。「はい」のときだけ移る', async () => {
    const onLeave = vi.fn();
    const user = userEvent.setup();
    render(<Screen onLeave={onLeave} />);
    await user.type(screen.getByTestId('field'), 'abc');
    await user.click(screen.getByTestId('go'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '入力した内容が失われます',
    );
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
    expect(onLeave).not.toHaveBeenCalled();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(onLeave).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('「いいえ」・Escape では移らず、入力は残る', async () => {
    const onLeave = vi.fn();
    const user = userEvent.setup();
    render(<Screen onLeave={onLeave} startDirty />);
    await user.click(screen.getByTestId('go'));
    await user.click(await screen.findByTestId('confirm-no'));
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.getByTestId('field')).toHaveValue('x');
    await user.click(screen.getByTestId('go'));
    await screen.findByTestId('confirm-dialog');
    await user.keyboard('{Escape}');
    expect(onLeave).not.toHaveBeenCalled();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('入力の途中のあいだだけ、タブを閉じる・再読み込みの確認（beforeunload）を有効にする', async () => {
    const user = userEvent.setup();
    render(<Screen onLeave={vi.fn()} />);
    const fire = (): boolean =>
      window.dispatchEvent(new Event('beforeunload', { cancelable: true }));
    expect(fire()).toBe(true);
    await user.type(screen.getByTestId('field'), 'a');
    expect(fire()).toBe(false);
    await user.clear(screen.getByTestId('field'));
    expect(fire()).toBe(true);
  });

  it('画面を閉じたあとは、beforeunload の確認を残さない', async () => {
    const { unmount } = render(<Screen onLeave={vi.fn()} startDirty />);
    unmount();
    expect(window.dispatchEvent(new Event('beforeunload', { cancelable: true }))).toBe(true);
  });
});
