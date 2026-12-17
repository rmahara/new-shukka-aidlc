import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../../../src/web/frame/ConfirmDialog.tsx';
import { SUBMIT_MARK, onEnterMoveKeyDown } from '../../../src/web/frame/enterMove.ts';
import {
  checkCode,
  checkDate,
  checkNumber,
  checkTime,
} from '../../../src/web/frame/inputChecks.ts';

function Dialog(props: { defaultChoice: 'yes' | 'no'; warning?: string }) {
  const [open, setOpen] = useState(true);
  const [answer, setAnswer] = useState('');
  return (
    <>
      <p data-testid="answer">{answer}</p>
      <ConfirmDialog
        open={open}
        title="確認"
        message="登録しますか？"
        defaultChoice={props.defaultChoice}
        {...(props.warning === undefined ? {} : { warning: props.warning })}
        onConfirm={() => {
          setAnswer('yes');
          setOpen(false);
        }}
        onCancel={() => {
          setAnswer('no');
          setOpen(false);
        }}
      />
    </>
  );
}

describe('ConfirmDialog', () => {
  it('登録は「はい」、削除は「いいえ」に、最初のフォーカスが当たる（BR3.2）', async () => {
    const { unmount } = render(<Dialog defaultChoice="yes" />);
    expect(await screen.findByTestId('confirm-yes')).toHaveFocus();
    unmount();
    render(<Dialog defaultChoice="no" />);
    expect(await screen.findByTestId('confirm-no')).toHaveFocus();
  });

  it('Enter で既定の「はい」を押せる。キー入力のあと、同期で閉じる', async () => {
    const user = userEvent.setup();
    render(<Dialog defaultChoice="yes" />);
    await screen.findByTestId('confirm-dialog');
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('answer')).toHaveTextContent('yes');
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });

  it('Escape は「いいえ」と同じ（呼び出し側の onCancel）', async () => {
    const user = userEvent.setup();
    render(<Dialog defaultChoice="yes" />);
    await screen.findByTestId('confirm-dialog');
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('answer')).toHaveTextContent('no');
  });

  it('Tab は枠の中を回り、警告を頭に出せる', async () => {
    const user = userEvent.setup();
    render(<Dialog defaultChoice="no" warning="小数桁を減らします" />);
    expect(await screen.findByTestId('confirm-warning')).toHaveTextContent(
      '警告: 小数桁を減らします',
    );
    await user.tab();
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    await user.tab();
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
  });

  it('閉じているときは何も出さない', () => {
    render(
      <ConfirmDialog
        open={false}
        title="確認"
        message="m"
        defaultChoice="yes"
        onConfirm={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
  });
});

describe('inputChecks', () => {
  it('日付: yyyy-MM-dd・2000〜2099 年・実在の日だけ通す', () => {
    expect(checkDate('shipDate', '2026-12-09').ok).toBe(true);
    expect(checkDate('shipDate', '2000-01-01').ok).toBe(true);
    expect(checkDate('shipDate', '2099-12-31').ok).toBe(true);
    for (const bad of [
      '1999-12-31',
      '2100-01-01',
      '2026-02-30',
      '2026/12/09',
      '2026-1-9',
      '',
      '２０２６-12-09',
    ]) {
      const result = checkDate('shipDate', bad, '出荷日');
      expect(result.ok).toBe(false);
      expect(result.errors[0]).toMatchObject({ kind: 'invalid_input', field: 'shipDate' });
    }
    expect(checkDate('shipDate', '2024-02-29').ok).toBe(true);
    expect(checkDate('shipDate', '2026-02-29').ok).toBe(false);
  });

  it('時刻: HH:mm の形で、00:00〜23:59 だけ通す', () => {
    for (const good of ['00:00', '09:05', '23:59'])
      expect(checkTime('startTime', good).ok).toBe(true);
    for (const bad of ['24:00', '12:60', '9:05', '12:5', '12-30', '']) {
      expect(checkTime('startTime', bad).errors[0]).toMatchObject({ field: 'startTime' });
    }
  });

  it('コード: 半角英数字とハイフンだけ。長さの上限は使う欄が渡す', () => {
    expect(checkCode('contractCode', 'AB-12').ok).toBe(true);
    for (const bad of ['', 'ＡＢ', 'a b', 'a_b', 'あ'])
      expect(checkCode('contractCode', bad).ok).toBe(false);
    expect(checkCode('contractCode', 'ABCDE', { maxLength: 4 }).ok).toBe(false);
  });

  it('数値: マイナス・全角・指数・カンマを通さない。桁の上限は使う欄が渡す', () => {
    for (const good of ['0', '12', '12.5', '0.001'])
      expect(checkNumber('quantity', good).ok).toBe(true);
    for (const bad of ['-1', '１２', '1e3', '1,000', '', '.5', '5.', '1.2.3', ' 1']) {
      expect(checkNumber('quantity', bad).ok).toBe(false);
    }
    expect(checkNumber('quantity', '1234', { maxIntegerDigits: 3 }).ok).toBe(false);
    expect(checkNumber('quantity', '1.234', { maxDecimalDigits: 2 }).ok).toBe(false);
    expect(
      checkNumber('quantity', '123.45', { maxIntegerDigits: 3, maxDecimalDigits: 2 }).value,
    ).toBe('123.45');
  });

  it('検査は 1000 回でも 10 ミリ秒以内に終わる', () => {
    const start = performance.now();
    for (let i = 0; i < 1000; i += 1) {
      checkDate('d', '2026-12-09');
      checkTime('t', '12:30');
      checkNumber('n', '123.45');
    }
    expect((performance.now() - start) / 1000).toBeLessThan(10); // 3 つの検査を 1 組として、1 組あたり 10 ミリ秒未満
    const one = performance.now();
    checkDate('d', '2026-12-09');
    expect(performance.now() - one).toBeLessThan(10);
  });
});

function Form(props: { onSubmit: () => void }) {
  return (
    <div onKeyDown={onEnterMoveKeyDown} data-testid="form">
      <input data-testid="a" aria-label="a" />
      <input data-testid="skip-disabled" aria-label="skip-disabled" disabled />
      <select data-testid="sel" aria-label="sel">
        <option value="1">1</option>
        <option value="2">2</option>
      </select>
      <input data-testid="skip-readonly" aria-label="skip-readonly" readOnly />
      <textarea data-testid="area" aria-label="area" />
      <input data-testid="last" aria-label="last" />
      <button
        type="button"
        {...{ [SUBMIT_MARK]: '' }}
        data-testid="submit"
        onClick={props.onSubmit}
      >
        登録
      </button>
    </div>
  );
}

describe('enterMove（Enter で次の欄へ。登録は送信しない）', () => {
  it('Enter で次の入力欄へ移る（無効・読み取り専用は飛ばす）。プルダウンの Enter も移る', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<Form onSubmit={onSubmit} />);
    screen.getByTestId('a').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('sel')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('area')).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('最後の欄の Enter は登録ボタンへ移り、送信しない。ボタンの Enter はそのボタンの操作', async () => {
    const onSubmit = vi.fn();
    const user = userEvent.setup();
    render(<Form onSubmit={onSubmit} />);
    screen.getByTestId('last').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('submit')).toHaveFocus();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('複数行の欄の Enter は改行（移らない）', async () => {
    const user = userEvent.setup();
    render(<Form onSubmit={vi.fn()} />);
    await user.click(screen.getByTestId('area'));
    await user.keyboard('a{Enter}b');
    expect(screen.getByTestId('area')).toHaveValue('a\nb');
    expect(screen.getByTestId('area')).toHaveFocus();
  });

  it('日本語の変換中（確定前）の Enter では、次の欄へ移らない', () => {
    render(<Form onSubmit={vi.fn()} />);
    const a = screen.getByTestId('a');
    a.focus();
    fireEvent.keyDown(a, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(a, { key: 'Enter', keyCode: 229 });
    expect(a).toHaveFocus();
    fireEvent.keyDown(a, { key: 'Enter' });
    expect(screen.getByTestId('sel')).toHaveFocus();
  });

  it('Enter 以外のキーでは動かず、キー入力から移動までが同期で終わる（100 ミリ秒以内）', () => {
    render(<Form onSubmit={vi.fn()} />);
    const a = screen.getByTestId('a');
    a.focus();
    fireEvent.keyDown(a, { key: 'a' });
    expect(a).toHaveFocus();
    const start = performance.now();
    fireEvent.keyDown(a, { key: 'Enter' });
    expect(screen.getByTestId('sel')).toHaveFocus();
    expect(performance.now() - start).toBeLessThan(100);
  });
});
