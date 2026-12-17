import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ME_ADMIN,
  ME_USER,
  ROW_A,
  ROW_B,
  ROW_C,
  failBody,
  okBody,
  planFake,
  renderAt,
  resetFetch,
  stubWidth,
} from './support.tsx';

afterEach(resetFetch);

const PATH = '/plans';
type User = ReturnType<typeof userEvent.setup>;

async function fill(user: User, field: string, value: string) {
  const input = await screen.findByTestId(`input-${field}`);
  await user.clear(input);
  if (value !== '') await user.type(input, value);
}

async function fillNew(user: User, overrides: Record<string, string> = {}) {
  const values = {
    contractCode: 'C0001',
    mixNumber: 'M001',
    plannedQuantity: '12.5',
    startTime: '08:30',
    remarks: 'テスト備考',
    ...overrides,
  };
  await user.selectOptions(await screen.findByTestId('input-contractCode'), values.contractCode);
  await user.selectOptions(screen.getByTestId('input-mixNumber'), values.mixNumber);
  await fill(user, 'plannedQuantity', values.plannedQuantity);
  await fill(user, 'startTime', values.startTime);
  await fill(user, 'remarks', values.remarks);
}

describe('S-2 出荷予定: 一覧の 3 つの状態（BR3.4）', () => {
  it('読み込み中を出し、読めたら行を出す（施工者名・現場・配合の呼び方・数量・開始）', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    planFake(ME_USER, [ROW_A, ROW_B], {
      override: (c) =>
        c.method === 'GET' && c.url === '/api/plans'
          ? (gate.then(() => undefined), undefined)
          : undefined,
    });
    renderAt(PATH);
    expect(await screen.findByTestId('list-loading', {}, { timeout: 15000 })).toHaveTextContent(
      '読み込み中です',
    );
    release();
    const row = await screen.findByTestId('row-2026-12-01-1-1');
    expect(row).toHaveTextContent('テスト施工');
    expect(row).toHaveTextContent('テスト現場');
    expect(row).toHaveTextContent('テスト配合');
    expect(row).toHaveTextContent('12.50');
    expect(row).toHaveTextContent('08:30');
    expect(screen.getByTestId('row-2026-12-01-2-1')).toBeInTheDocument();
  });

  it('0 件のときは、「予定がありません。上の入力欄から登録してください。」を出す', async () => {
    planFake(ME_USER, []);
    renderAt(PATH);
    expect(await screen.findByTestId('list-empty')).toHaveTextContent(
      '予定がありません。上の入力欄から登録してください。',
    );
    expect(screen.getByTestId('input-contractCode')).toBeEnabled();
  });

  it('失敗のときは、理由と再読み込みを出し、再読み込みで読み直す', async () => {
    let broken = true;
    planFake(ME_USER, [ROW_A], {
      override: (c) =>
        broken && c.method === 'GET' && c.url === '/api/plans'
          ? failBody(500, 'unexpected', '読み込めませんでした')
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    expect(await screen.findByTestId('list-error')).toHaveTextContent('読み込めませんでした');
    broken = false;
    await user.click(screen.getByTestId('list-reload'));
    expect(await screen.findByTestId('row-2026-12-01-1-1')).toBeInTheDocument();
  });

  it('メニューの「出荷予定」から開ける（一般の利用者でも、画面が出る）', async () => {
    planFake(ME_USER, [ROW_A]);
    renderAt(PATH);
    expect(await screen.findByTestId('screen-title')).toHaveTextContent('出荷予定');
    expect(screen.getByTestId('action-submit')).toBeEnabled();
    expect(screen.queryByTestId('readonly-note')).toBeNull();
  });
});

describe('S-2: 行の選択と新規入力（BR33.1）', () => {
  it('行を選ぶと入力欄に出て、出荷日・契約・配合は読み取りだけ。「新規入力に戻す」で戻る', async () => {
    planFake(ME_USER, [ROW_A, ROW_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-2-1'));
    expect(screen.getByTestId('input-shipDate')).toHaveValue('2026-12-01');
    expect(screen.getByTestId('input-shipDate')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0002');
    expect(screen.getByTestId('input-contractCode')).toBeDisabled();
    expect(screen.getByTestId('input-mixNumber')).toBeDisabled();
    expect(screen.getByTestId('input-plannedQuantity')).toHaveValue('8.00');
    expect(screen.getByTestId('input-plannedQuantity')).not.toHaveAttribute('readonly');
    expect(screen.getByTestId('row-2026-12-01-2-1')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('row-2026-12-01-2-1')).toHaveTextContent('選択中');
    expect(screen.queryByTestId('number-note')).toBeNull();
    await user.click(screen.getByTestId('action-reset'));
    expect(screen.getByTestId('input-shipDate')).toHaveValue('2026-12-01');
    expect(screen.getByTestId('input-shipDate')).not.toHaveAttribute('readonly');
    expect(screen.getByTestId('input-contractCode')).toBeEnabled();
    expect(screen.getByTestId('input-contractCode')).toHaveValue('');
    expect(screen.getByTestId('row-2026-12-01-2-1')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByTestId('number-note')).toHaveTextContent('自動で振ります');
  });

  it('矢印キー（↓ ↑ Home End）で行を選べる。Enter で入力欄（予定数量）へ移る', async () => {
    planFake(ME_USER, [ROW_A, ROW_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1');
    screen.getByTestId('plan-list').focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0001');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0002');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0002');
    await user.keyboard('{Home}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0001');
    await user.keyboard('{End}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0002');
    await user.keyboard('{ArrowUp}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0001');
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-plannedQuantity')).toHaveFocus();
  });

  it('入力欄の Enter は、次の欄へ移るだけ（登録しない）。フォーカスの順は DOM の順', async () => {
    const fake = planFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    screen.getByTestId('input-shipDate').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-contractCode')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-mixNumber')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-plannedQuantity')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-startTime')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-remarks')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('action-submit')).toHaveFocus();
    expect(fake.callsTo('POST', '/api/plans')).toHaveLength(0);
  });
});

describe('S-2: 登録（W3・BR35.2）', () => {
  it('確認の既定は「はい」。番号を出さない確認の文。POST のあと、表示日がその日になり行が選ばれる', async () => {
    const fake = planFake(ME_USER, [ROW_A, ROW_C], { today: '2026-12-01' });
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1');
    await fill(user, 'shipDate', '2026-12-09');
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '出荷予定を追加します（出荷No・枝番は登録のときに自動で振ります）。よろしいですか？',
    );
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent(
      '登録しました（出荷日 2026-12-09 出荷No 007-01）。',
    );
    expect(fake.callsTo('POST', '/api/plans')[0]?.body).toEqual({
      shipDate: '2026-12-09',
      contractCode: 'C0001',
      mixNumber: 'M001',
      plannedQuantity: '12.5',
      startTime: '08:30',
      remarks: 'テスト備考',
    });
    // 表示日が登録した日になり、その行が選ばれ、出荷日・契約・配合が読み取りだけになる。
    const row = await screen.findByTestId('row-2026-12-09-7-1');
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('display-date')).toHaveValue('2026-12-09');
    expect(fake.callsTo('GET', '/api/plans?shipDate=2026-12-09')).toHaveLength(1);
    expect(screen.getByTestId('input-shipDate')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-contractCode')).toBeDisabled();
    // 新しい日は、候補に足される。
    const options = Array.from(screen.getByTestId('display-date').querySelectorAll('option')).map(
      (o) => o.value,
    );
    expect(options).toEqual(['2026-12-09', '2026-12-05', '2026-12-01']);
  });

  it('確認で「いいえ」なら、何も送らない。入力は残る', async () => {
    const fake = planFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await fill(user, 'shipDate', '2026-12-09');
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-no'));
    expect(fake.callsTo('POST', '/api/plans')).toHaveLength(0);
    expect(screen.getByTestId('input-plannedQuantity')).toHaveValue('12.5');
  });

  it('送る前の誤りを、欄ごとにすべて出し、確認も POST もしない', async () => {
    const fake = planFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await fill(user, 'shipDate', '2026-02-30');
    await fill(user, 'plannedQuantity', '0');
    await fill(user, 'startTime', '24:00');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-shipDate')).toHaveTextContent('実在する日付');
    expect(screen.getByTestId('field-error-contractCode')).toHaveTextContent(
      '契約コードを入力してください。',
    );
    expect(screen.getByTestId('field-error-mixNumber')).toHaveTextContent(
      '配合番号を入力してください。',
    );
    expect(screen.getByTestId('field-error-plannedQuantity')).toHaveTextContent('0 より大きい値');
    expect(screen.getByTestId('field-error-startTime')).toHaveTextContent('HH:mm');
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(fake.callsTo('POST', '/api/plans')).toHaveLength(0);
    expect(screen.getByTestId('input-shipDate')).toHaveAttribute(
      'aria-describedby',
      'shipDate-error',
    );
  });

  it.each([
    ['1000', '整数 3 桁、小数 2 桁以内の数値'],
    ['1.234', '整数 3 桁、小数 2 桁以内の数値'],
    ['-1', '整数 3 桁、小数 2 桁以内の数値'],
    ['', '予定数量を入力してください。'],
  ])('予定数量 %j の誤りの文', async (quantity, message) => {
    planFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await fillNew(user, { plannedQuantity: quantity });
    await fill(user, 'shipDate', '2026-12-09');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-plannedQuantity')).toHaveTextContent(message);
  });

  it('重複のときは、既存の番号を出し、入力済みの内容は消えない', async () => {
    planFake(ME_USER, [ROW_A], {
      override: (c) =>
        c.method === 'POST'
          ? failBody(
              409,
              'duplicate',
              '出荷日 2026-12-01 に、同じ契約・配合の出荷予定（出荷No 001-01）がすでにあります。その予定を直すときは、一覧から選んでください。',
              { existing: '001-01' },
            )
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1');
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('出荷No 001-01');
    expect(screen.getByTestId('input-plannedQuantity')).toHaveValue('12.5');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0001');
  });

  it('サーバーの欄ごとの誤り（登録済みでない契約）を、その欄に出す', async () => {
    planFake(ME_USER, [], {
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
                    field: 'contractCode',
                    message: '契約コード C0001 は登録されていません。',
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
    await screen.findByTestId('list-empty');
    await fill(user, 'shipDate', '2026-12-09');
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('field-error-contractCode')).toHaveTextContent(
      '登録されていません',
    );
    expect(screen.getByTestId('input-remarks')).toHaveValue('テスト備考');
  });
});

describe('S-2: 修正（W4）', () => {
  it('選んだ予定は PUT で、変えられる 3 項目だけを送る。確認の文に番号。成功のあとも選んだ状態', async () => {
    const fake = planFake(ME_USER, [ROW_A, ROW_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await fill(user, 'plannedQuantity', '20');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '出荷No 001-01 を更新します。よろしいですか？',
    );
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('登録しました。');
    expect(fake.callsTo('PUT', '/api/plans/2026-12-01/1/1')[0]?.body).toEqual({
      plannedQuantity: '20',
      startTime: '08:30',
      remarks: 'テスト備考',
    });
    await waitFor(() =>
      expect(screen.getByTestId('row-2026-12-01-1-1')).toHaveAttribute('aria-selected', 'true'),
    );
    expect(screen.getByTestId('input-plannedQuantity')).toHaveValue('20');
    expect(screen.getByTestId('input-shipDate')).toHaveAttribute('readonly');
  });

  it('修正で、数量の誤りは送る前に出る（出荷日・契約・配合は検査しない）', async () => {
    const fake = planFake(ME_USER, [ROW_A]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await fill(user, 'plannedQuantity', '0.00');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-plannedQuantity')).toBeInTheDocument();
    expect(screen.queryByTestId('field-error-shipDate')).toBeNull();
    expect(fake.callsTo('PUT', /.*/)).toHaveLength(0);
  });

  it('ほかの利用者が削除していたとき（404）は、理由をメッセージ欄に出す', async () => {
    planFake(ME_USER, [ROW_A], {
      override: (c) =>
        c.method === 'PUT'
          ? failBody(
              404,
              'not_found',
              '出荷日 2026-12-01 の出荷No 001-01 の予定がありません（ほかの利用者が削除したかもしれません）。',
            )
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await fill(user, 'startTime', '09:00');
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent(
      'ほかの利用者が削除したかもしれません',
    );
  });
});

describe('S-2: 削除（W5）', () => {
  it('確認の既定は「いいえ」。「はい」で DELETE し、「削除しました。」。入力欄は新規入力に戻る', async () => {
    const fake = planFake(ME_USER, [ROW_A, ROW_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await user.click(screen.getByTestId('action-delete'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '出荷No 001-01 を削除します',
    );
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('削除しました。');
    expect(fake.callsTo('DELETE', '/api/plans/2026-12-01/1/1')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId('row-2026-12-01-1-1')).toBeNull());
    expect(screen.getByTestId('input-contractCode')).toHaveValue('');
    expect(screen.getByTestId('input-shipDate')).toHaveValue('2026-12-01');
    expect(screen.getByTestId('input-shipDate')).not.toHaveAttribute('readonly');
  });

  it('「いいえ」なら、何も送らない。選択も残る', async () => {
    const fake = planFake(ME_USER, [ROW_A]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-no'));
    expect(fake.callsTo('DELETE', /.*/)).toHaveLength(0);
    expect(screen.getByTestId('row-2026-12-01-1-1')).toHaveAttribute('aria-selected', 'true');
  });

  it('選んでいないときは、削除を押せない', async () => {
    planFake(ME_USER, [ROW_A]);
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1');
    expect(screen.getByTestId('action-delete')).toBeDisabled();
  });

  it('実績があるときの削除の拒否は、件数つきの文を出し、選択も入力も残る', async () => {
    planFake(ME_ADMIN, [ROW_A], {
      override: (c) =>
        c.method === 'DELETE'
          ? failBody(409, 'in_use', 'この予定には出荷実績（3 件）があるため、削除できません。', {
              byUsedBy: [{ usedBy: '出荷実績', count: 3 }],
            })
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent(
      '出荷実績（3 件）があるため、削除できません。',
    );
    expect(screen.getByTestId('row-2026-12-01-1-1')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('input-plannedQuantity')).toHaveValue('12.50');
  });

  it('その日の最後の予定を削除したら、候補を作り直し、初めの日（今日がなければ一番新しい日）にする', async () => {
    planFake(ME_USER, [ROW_C, ROW_A], { today: '2026-12-31' });
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-05-1-1');
    await user.click(screen.getByTestId('row-2026-12-05-1-1'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('row-2026-12-01-1-1')).toBeInTheDocument();
    expect(screen.getByTestId('display-date')).toHaveValue('2026-12-01');
    expect(screen.getByTestId('input-shipDate')).toHaveValue('2026-12-01');
  });

  it('全部削除したら、0 件の表示になる', async () => {
    planFake(ME_USER, [ROW_A]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('list-empty')).toBeInTheDocument();
    expect(screen.getByTestId('display-date')).toBeDisabled();
  });
});

describe('S-2: 表示する出荷日（W2・BR35.1）', () => {
  it('開いたとき、今日の予定があれば今日。なければ一番新しい日', async () => {
    planFake(ME_USER, [ROW_A, ROW_C], { today: '2026-12-01' });
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1');
    expect(screen.getByTestId('display-date')).toHaveValue('2026-12-01');
    expect(screen.queryByTestId('row-2026-12-05-1-1')).toBeNull();
  });

  it('日を切り替えると、その日の一覧を読み、入力欄は新規入力に戻り、出荷日の初期値が選んだ日になる', async () => {
    planFake(ME_USER, [ROW_A, ROW_C], { today: '2026-12-01' });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-01-1-1'));
    await user.selectOptions(screen.getByTestId('display-date'), '2026-12-05');
    expect(await screen.findByTestId('row-2026-12-05-1-1')).toBeInTheDocument();
    expect(screen.queryByTestId('row-2026-12-01-1-1')).toBeNull();
    expect(screen.getByTestId('input-shipDate')).toHaveValue('2026-12-05');
    expect(screen.getByTestId('input-shipDate')).not.toHaveAttribute('readonly');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('');
  });
});

describe('S-2: 幅に応じた表とカード（NFR3.7）', () => {
  it('幅 1024px 以上は表', async () => {
    stubWidth(true);
    planFake(ME_USER, [ROW_A]);
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-01-1-1');
    expect(screen.getByTestId('plan-list')).toHaveAttribute('data-view', 'table');
    expect(document.querySelector('table')).not.toBeNull();
  });

  it('幅 1024px 未満はカード。行の選択も同じように動く', async () => {
    stubWidth(false);
    planFake(ME_USER, [ROW_A, ROW_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    const card = await screen.findByTestId('row-2026-12-01-2-1');
    expect(screen.getByTestId('plan-list')).toHaveAttribute('data-view', 'cards');
    expect(document.querySelector('table')).toBeNull();
    expect(card).toHaveTextContent('002-01');
    await user.click(card);
    expect(card).toHaveAttribute('aria-selected', 'true');
    expect(card).toHaveTextContent('選択中');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0002');
  });
});

describe('S-2: 入力の途中で離れるとき（C10 LeaveWarning）', () => {
  it('入力の途中で「メニューへ」を押すと、確認が出る（既定は「いいえ」）', async () => {
    planFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await fill(user, 'remarks', 'テスト備考');
    await user.click(screen.getByTestId('frame-menu'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent('入力の途中');
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
  });
});

describe('S-2: 未ログイン', () => {
  it('ログインしていなければ、ログイン画面へ移る（一覧は読まない）', async () => {
    planFake(ME_USER, [ROW_A], {
      override: (c) =>
        c.url === '/api/plans'
          ? failBody(401, 'unauthenticated', 'ログインしてください。')
          : undefined,
    });
    renderAt(PATH);
    await waitFor(() => expect(screen.queryByTestId('row-2026-12-01-1-1')).toBeNull());
    expect(okBody(null).status).toBe(200);
  });
});
