import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../../../src/web/App.tsx';
import { deliveryNoteTarget } from '../../../src/web/slip/deliveryNote.ts';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ME_USER,
  PLAN_1,
  PLAN_2,
  PLAN_9,
  SLIP_A,
  SLIP_B,
  SLIP_C,
  failBody,
  renderAt,
  resetFetch,
  slipFake,
  stubWidth,
} from './support.tsx';

afterEach(resetFetch);

const PATH = '/slips';
type User = ReturnType<typeof userEvent.setup>;

async function fill(user: User, field: string, value: string) {
  const input = await screen.findByTestId(`input-${field}`);
  await user.clear(input);
  if (value !== '') await user.type(input, value);
}

async function fillNew(user: User, overrides: Record<string, string> = {}) {
  const v = {
    planId: '1-1',
    vehicleNumber: 'TEST-09',
    quantity: '7.5',
    departureTime: '11:30',
    ...overrides,
  };
  await user.selectOptions(await screen.findByTestId('input-planId'), v.planId);
  await fill(user, 'vehicleNumber', v.vehicleNumber);
  await fill(user, 'quantity', v.quantity);
  await fill(user, 'departureTime', v.departureTime);
}

describe('S-3 出荷実績: 一覧の 3 つの状態（BR44.1）', () => {
  it('読み込み中のあと、行を出す（発時刻・出荷No・伝票No・車番・名称・製造量・累計台数）', async () => {
    slipFake(ME_USER, [SLIP_A, SLIP_B], [PLAN_1, PLAN_2]);
    renderAt(PATH);
    const row = await screen.findByTestId('row-2026-12-01-1-1-1');
    expect(row).toHaveTextContent('09:00');
    expect(row).toHaveTextContent('001-01');
    expect(row).toHaveTextContent('TEST-01');
    expect(row).toHaveTextContent('テスト施工');
    expect(row).toHaveTextContent('テスト配合');
    expect(row).toHaveTextContent('5.00');
    expect(screen.getByTestId('screen-title')).toHaveTextContent('出荷実績');
    expect(screen.getByTestId('display-date')).toHaveValue('2026-12-01');
  });

  it('0 件のときは、案内を出す。予定もなければ登録できず、案内を出す', async () => {
    slipFake(ME_USER, [], []);
    renderAt(PATH);
    expect(await screen.findByTestId('list-empty')).toHaveTextContent(
      '出荷実績がありません。予定を選んで登録してください。',
    );
    expect(await screen.findByTestId('no-plan-note')).toHaveTextContent('先に「出荷予定」の画面');
    expect(screen.getByTestId('action-submit')).toBeDisabled();
  });

  it('失敗のときは、理由と再読み込みを出す', async () => {
    let broken = true;
    slipFake(ME_USER, [SLIP_A], [PLAN_1], {
      override: (c) =>
        broken && c.method === 'GET' && c.url === '/api/slips'
          ? failBody(500, 'unexpected', '読み込めませんでした')
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    expect(await screen.findByTestId('list-error')).toHaveTextContent('読み込めませんでした');
    broken = false;
    await user.click(screen.getByTestId('list-reload'));
    expect(await screen.findByTestId('row-2026-12-01-1-1-1')).toBeInTheDocument();
  });
});

describe('S-3: 選択・キー操作・表とカード（BR44.2）', () => {
  it('行を選ぶと入力欄に出て、予定・番号は読み取りだけ。「新規入力に戻す」で戻る', async () => {
    slipFake(ME_USER, [SLIP_A, SLIP_B], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1-2'));
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('TEST-02');
    expect(screen.getByTestId('input-quantity')).toHaveValue('6.50');
    expect(screen.getByTestId('input-slipNo')).toHaveValue('2');
    expect(screen.getByTestId('input-slipNo')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-dailySlipCount')).toHaveValue('2');
    expect(screen.queryByTestId('input-planId')).toBeNull();
    expect(screen.getByTestId('row-2026-12-01-1-1-2')).toHaveTextContent('選択中');
    await user.click(screen.getByTestId('action-reset'));
    expect(screen.getByTestId('input-planId')).toHaveValue('');
    expect(screen.getByTestId('number-note')).toHaveTextContent('自動で振ります');
  });

  it('矢印キーで行を選べる。Enter で入力欄（車番）へ移る', async () => {
    slipFake(ME_USER, [SLIP_A, SLIP_B], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    screen.getByTestId('slip-list').focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('TEST-01');
    await user.keyboard('{ArrowDown}{ArrowDown}');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('TEST-02');
    await user.keyboard('{Home}');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('TEST-01');
    await user.keyboard('{End}');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('TEST-02');
    await user.keyboard('{ArrowUp}');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('TEST-01');
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveFocus();
  });

  it('入力欄の Enter は、次の欄へ移るだけ（登録しない）', async () => {
    const fake = slipFake(ME_USER, [], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await screen.findByRole('option', { name: /001-01/ });
    screen.getByTestId('input-planId').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-quantity')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-departureTime')).toHaveFocus();
    expect(fake.callsTo('POST', '/api/slips')).toHaveLength(0);
  });

  it('幅 1024px 未満はカード、以上は表で出す', async () => {
    stubWidth(false);
    slipFake(ME_USER, [SLIP_A], [PLAN_1]);
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    expect(screen.getByTestId('slip-list')).toHaveAttribute('data-view', 'cards');
    expect(screen.getByTestId('row-2026-12-01-1-1-1')).toHaveTextContent('TEST-01');
  });

  it('表示日を変えると、その日の一覧になり、入力欄は新規に戻る', async () => {
    const fake = slipFake(ME_USER, [SLIP_A, SLIP_C], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-05-1-1-1'));
    await user.selectOptions(screen.getByTestId('display-date'), '2026-12-01');
    expect(await screen.findByTestId('row-2026-12-01-1-1-1')).toBeInTheDocument();
    expect(screen.queryByTestId('row-2026-12-05-1-1-1')).toBeNull();
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('');
    expect(fake.callsTo('GET', '/api/plans?shipDate=2026-12-01').length).toBeGreaterThan(0);
  });
});

describe('S-3: 登録（BR40.2・BR41・BR45.1）', () => {
  it('確認は既定「はい」で番号を出さない。POST のあと、知らせに番号が出て、その行が選ばれる', async () => {
    const fake = slipFake(ME_USER, [SLIP_A], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '出荷実績を追加します（伝票No・当日伝票累計台数は登録のときに自動で振ります）。よろしいですか？',
    );
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent(
      '登録しました（出荷日 2026-12-01 出荷No 001-01 伝票No 7）。',
    );
    expect(fake.callsTo('POST', '/api/slips')[0]?.body).toEqual({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      vehicleNumber: 'TEST-09',
      quantity: '7.5',
      departureTime: '11:30',
    });
    const row = await screen.findByTestId('row-2026-12-01-1-1-7');
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('input-slipNo')).toHaveAttribute('readonly');
  });

  it('予定の選択肢は、表示日の予定。確認で「いいえ」なら何も送らない', async () => {
    const fake = slipFake(ME_USER, [SLIP_A], [PLAN_1, PLAN_2, PLAN_9]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    const options = Array.from(screen.getByTestId('input-planId').querySelectorAll('option'));
    expect(options.map((o) => o.value)).toEqual(['', '1-1', '2-1']);
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-no'));
    expect(fake.callsTo('POST', '/api/slips')).toHaveLength(0);
    expect(screen.getByTestId('input-quantity')).toHaveValue('7.5');
  });

  it('送る前の誤りを、欄ごとにすべて出し、確認も POST もしない', async () => {
    const fake = slipFake(ME_USER, [SLIP_A], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    await fill(user, 'quantity', '0');
    await fill(user, 'departureTime', '24:00');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-planId')).toHaveTextContent('出荷予定を選択');
    expect(screen.getByTestId('field-error-vehicleNumber')).toHaveTextContent('車番を入力');
    expect(screen.getByTestId('field-error-quantity')).toHaveTextContent('0 より大きい値');
    expect(screen.getByTestId('field-error-departureTime')).toHaveTextContent('HH:mm');
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(fake.callsTo('POST', '/api/slips')).toHaveLength(0);
  });

  it.each([
    ['100', '整数 2 桁、小数 2 桁以内の数値'],
    ['1.234', '整数 2 桁、小数 2 桁以内の数値'],
    ['', '製造量を入力してください。'],
  ])('製造量 %j の誤りの文', async (quantity, message) => {
    slipFake(ME_USER, [], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByRole('option', { name: /001-01/ });
    await fillNew(user, { quantity });
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-quantity')).toHaveTextContent(message);
  });

  it('サーバーの conflict（番号の上限・予定なし）は、メッセージ欄に出し、入力は残る', async () => {
    slipFake(ME_USER, [SLIP_A], [PLAN_1], {
      override: (c) =>
        c.method === 'POST'
          ? failBody(409, 'conflict', '伝票No を振れませんでした。もう一度登録してください。')
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('伝票No を振れません');
    expect(screen.getByTestId('input-vehicleNumber')).toHaveValue('TEST-09');
  });

  it('サーバーの欄ごとの誤りを、その欄に出す', async () => {
    slipFake(ME_USER, [SLIP_A], [PLAN_1], {
      override: (c) =>
        c.method === 'POST'
          ? {
              status: 400,
              body: {
                ok: false,
                value: null,
                errors: [
                  {
                    kind: 'invalid_input',
                    field: 'vehicleNumber',
                    message: '車番が長すぎます。',
                    details: {},
                  },
                ],
                warnings: [],
              },
            }
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('field-error-vehicleNumber')).toHaveTextContent('長すぎ');
  });
});

describe('S-3: 修正・削除（BR42.1・BR43.1）', () => {
  it('選んだ伝票は PUT で、変えられる 3 項目だけを送る。成功のあとも選んだ状態', async () => {
    const fake = slipFake(ME_USER, [SLIP_A, SLIP_B], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1-2'));
    await fill(user, 'quantity', '9');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent('伝票No 2 を更新します');
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('登録しました。');
    expect(fake.callsTo('PUT', '/api/slips/2026-12-01/1/1/2')[0]?.body).toEqual({
      vehicleNumber: 'TEST-02',
      quantity: '9',
      departureTime: '10:00',
    });
    await waitFor(() =>
      expect(screen.getByTestId('row-2026-12-01-1-1-2')).toHaveAttribute('aria-selected', 'true'),
    );
  });

  it('削除の確認は既定「いいえ」。「はい」で DELETE し、新規入力に戻る', async () => {
    const fake = slipFake(ME_USER, [SLIP_A, SLIP_B], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1-2'));
    await user.click(screen.getByTestId('action-delete'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent('伝票No 2 を削除します');
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('削除しました。');
    expect(fake.callsTo('DELETE', '/api/slips/2026-12-01/1/1/2')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId('row-2026-12-01-1-1-2')).toBeNull());
    expect(screen.getByTestId('input-planId')).toHaveValue('');
  });

  it('バッチがあって削除できないとき（in_use）は、理由を出し、選択は残る', async () => {
    slipFake(ME_USER, [SLIP_A], [PLAN_1], {
      override: (c) =>
        c.method === 'DELETE'
          ? failBody(
              409,
              'in_use',
              'この出荷実績には動荷重（2 バッチ）が登録されているため、削除できません。',
            )
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1-1'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('動荷重（2 バッチ）');
    expect(screen.getByTestId('row-2026-12-01-1-1-1')).toHaveAttribute('aria-selected', 'true');
  });

  it('伝票を選んでいないと、削除は押せない', async () => {
    slipFake(ME_USER, [SLIP_A], [PLAN_1]);
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    expect(screen.getByTestId('action-delete')).toBeDisabled();
  });
});

describe('S-3: 納入書ボタン（BR45.2）', () => {
  it('伝票を選んでいないときは、選ぶよう案内する', async () => {
    slipFake(ME_USER, [SLIP_A], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    await user.click(screen.getByTestId('action-delivery'));
    expect(await screen.findByTestId('status-info')).toHaveTextContent(
      '納入書を出す伝票を一覧から選んでください。',
    );
  });

  it('選んでいるときは、納入書の経路へ、伝票のキーをクエリで渡して移る（移り先は u7 の S-5a）', async () => {
    slipFake(ME_USER, [SLIP_A], [PLAN_1]);
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[PATH]}>
        <Where />
        <App />
      </MemoryRouter>,
    );
    await user.click(await screen.findByTestId('row-2026-12-01-1-1-1'));
    await user.click(screen.getByTestId('action-delivery'));
    expect(await screen.findByTestId('delivery-note-screen')).toBeInTheDocument();
    expect(screen.getByTestId('where')).toHaveTextContent(
      '/reports/delivery-note?shipDate=2026-12-01&shipNo=1&branchNo=1&slipNo=1',
    );
  });

  it('移り先の組み立て（経路とクエリ）', () => {
    expect(
      deliveryNoteTarget({ shipDate: '2026-12-01', shipNo: 12, branchNo: 3, slipNo: 45 }),
    ).toBe('/reports/delivery-note?shipDate=2026-12-01&shipNo=12&branchNo=3&slipNo=45');
  });
});

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

describe('S-3: 表示日の入力（BR44.1・BR45.1）', () => {
  it('伝票も 0 件の日（今日）を日付で入力して表示し、予定を選んで登録できる', async () => {
    const today = { ...PLAN_1, shipDate: '2026-12-11' };
    const fake = slipFake(ME_USER, [SLIP_A], [PLAN_1, today]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    await user.type(screen.getByTestId('input-displayDateInput'), '2026-12-11');
    await user.click(screen.getByTestId('action-show-date'));
    expect(await screen.findByTestId('list-empty')).toBeInTheDocument();
    expect(screen.getByTestId('display-date')).toHaveValue('2026-12-11');
    await screen.findByRole('option', { name: /001-01/ });
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('2026-12-11');
    expect(fake.callsTo('POST', '/api/slips')[0]?.body).toMatchObject({ shipDate: '2026-12-11' });
    expect(await screen.findByTestId('row-2026-12-11-1-1-7')).toBeInTheDocument();
  });

  it('その日の予定が 0 件なら、案内を出す', async () => {
    slipFake(ME_USER, [SLIP_A], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1-1');
    await user.type(screen.getByTestId('input-displayDateInput'), '2026-12-20');
    await user.click(screen.getByTestId('action-show-date'));
    expect(await screen.findByTestId('no-plan-note')).toHaveTextContent('先に「出荷予定」の画面');
  });

  it.each(['2026-02-30', '1999-12-31', '2100-01-01', 'abc', ''])(
    '日付 %j の誤りは、欄の誤りとして出し、一覧を読み直さない',
    async (text) => {
      const fake = slipFake(ME_USER, [SLIP_A], [PLAN_1]);
      const user = userEvent.setup();
      renderAt(PATH);
      await screen.findByTestId('row-2026-12-01-1-1-1');
      const before = fake.calls.length;
      if (text !== '') await user.type(screen.getByTestId('input-displayDateInput'), text);
      await user.click(screen.getByTestId('action-show-date'));
      expect(await screen.findByTestId('field-error-displayDateInput')).toHaveTextContent(
        'yyyy-MM-dd',
      );
      expect(fake.calls.length).toBe(before);
    },
  );

  it('日を切り替えると、選んでいた伝票は外れ、読み取りの欄が消え、修正・削除はできなくなる', async () => {
    slipFake(ME_USER, [SLIP_A, SLIP_C], [PLAN_1]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-05-1-1-1'));
    expect(screen.getByTestId('action-delete')).toBeEnabled();
    await user.type(screen.getByTestId('input-displayDateInput'), '2026-12-01');
    await user.click(screen.getByTestId('action-show-date'));
    expect(await screen.findByTestId('row-2026-12-01-1-1-1')).toBeInTheDocument();
    expect(screen.queryByTestId('input-slipNo')).toBeNull();
    expect(screen.getByTestId('input-planId')).toBeInTheDocument();
    expect(screen.getByTestId('action-delete')).toBeDisabled();
  });
});
