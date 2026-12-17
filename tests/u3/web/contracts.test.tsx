import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  CONTRACT_A,
  CONTRACT_B,
  ME_ADMIN,
  ME_USER,
  failBody,
  fakeServer,
  okBody,
  renderAt,
  resetFetch,
} from './support.tsx';

afterEach(resetFetch);

const LIST = okBody([CONTRACT_A, CONTRACT_B]);
const PATH = '/masters/contracts';

async function fill(user: ReturnType<typeof userEvent.setup>, field: string, value: string) {
  const input = await screen.findByTestId(`input-${field}`);
  await user.clear(input);
  if (value !== '') await user.type(input, value);
}

describe('S-6a 契約マスタ: 一覧の 3 つの状態（BR3.4）', () => {
  it('読み込み中を出し、読めたら行を出す', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    fakeServer(ME_ADMIN, {
      'GET /api/contracts': async () => {
        await gate;
        return LIST;
      },
    });
    renderAt(PATH);
    // 最初の 1 回は、画面の塊の読み込み（lazy）に時間がかかることがある。
    expect(await screen.findByTestId('list-loading', {}, { timeout: 15000 })).toHaveTextContent(
      '読み込み中です',
    );
    release();
    expect(await screen.findByTestId('row-C0001')).toHaveTextContent('テスト施工');
    expect(screen.getByTestId('row-C0002')).toBeInTheDocument();
  });

  it('0 件のときは、「データがありません」を出す', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/contracts': okBody([]) });
    renderAt(PATH);
    expect(await screen.findByTestId('list-empty')).toHaveTextContent('データがありません');
  });

  it('失敗のときは、理由と再読み込みを出し、再読み込みで読み直す', async () => {
    let fail = true;
    fakeServer(ME_ADMIN, {
      'GET /api/contracts': () =>
        fail ? failBody(500, 'unexpected', '読み込めませんでした') : LIST,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    expect(await screen.findByTestId('list-error')).toHaveTextContent('読み込めませんでした');
    fail = false;
    await user.click(screen.getByTestId('list-reload'));
    expect(await screen.findByTestId('row-C0001')).toBeInTheDocument();
  });
});

describe('S-6a 契約マスタ: 行の選択と新規入力（BR10.4）', () => {
  it('行を選ぶと入力欄に出て、契約コードは変更できない。「新規入力に戻す」で戻る', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-C0002'));
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0002');
    expect(screen.getByTestId('input-contractCode')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-siteName')).toHaveValue('テスト現場2');
    expect(screen.getByTestId('row-C0002')).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByTestId('action-reset'));
    expect(screen.getByTestId('input-contractCode')).toHaveValue('');
    expect(screen.getByTestId('input-contractCode')).not.toHaveAttribute('readonly');
    expect(screen.getByTestId('row-C0002')).toHaveAttribute('aria-selected', 'false');
  });

  it('同じ行を、戻したあとにもう一度選べる', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-C0001'));
    await user.click(screen.getByTestId('action-reset'));
    await user.click(screen.getByTestId('row-C0001'));
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0001');
  });

  it('矢印キーで行を選べる（↓ で先頭、もう一度 ↓ で次）', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-C0001');
    screen.getByTestId('master-list').focus();
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0001');
    await user.keyboard('{ArrowDown}');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0002');
  });
});

describe('S-6a 契約マスタ: 登録・修正・削除（W2・W3）', () => {
  it('登録: 確認の既定は「はい」。「はい」で POST し、成功を知らせ、一覧を読み直して欄を空に戻す', async () => {
    const server = fakeServer(ME_ADMIN, {
      'GET /api/contracts': LIST,
      'POST /api/contracts': okBody(CONTRACT_A),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await fill(user, 'contractCode', 'C0003');
    await fill(user, 'contractorName', 'テスト施工');
    await fill(user, 'siteName', 'テスト現場');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '契約コード C0003 を追加します。よろしいですか？',
    );
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('登録しました。');
    expect(server.callsTo('POST', '/api/contracts')[0]?.body).toMatchObject({
      contractCode: 'C0003',
      contractorName: 'テスト施工',
      siteName: 'テスト現場',
    });
    await waitFor(() => expect(server.callsTo('GET', '/api/contracts')).toHaveLength(2));
    expect(screen.getByTestId('input-contractCode')).toHaveValue('');
  });

  it('修正: 選んだ契約は PUT で送り、契約コードは宛先から。更新の確認の文', async () => {
    const server = fakeServer(ME_ADMIN, {
      'GET /api/contracts': LIST,
      'PUT /api/contracts/C0001': okBody({ ...CONTRACT_A, siteName: '変更後' }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-C0001'));
    await fill(user, 'siteName', '変更後');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '契約コード C0001 を更新します。',
    );
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toBeInTheDocument();
    expect(server.callsTo('PUT', '/api/contracts/C0001')[0]?.body.siteName).toBe('変更後');
    // 修正のあとも、選んだ状態のまま。
    expect(screen.getByTestId('input-siteName')).toHaveValue('変更後');
    expect(screen.getByTestId('input-contractCode')).toHaveAttribute('readonly');
  });

  it('削除: 確認の既定は「いいえ」。「はい」で DELETE し、「削除しました。」', async () => {
    const server = fakeServer(ME_ADMIN, {
      'GET /api/contracts': LIST,
      'DELETE /api/contracts/C0001': okBody(null),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-C0001'));
    await user.click(screen.getByTestId('action-delete'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent('削除します');
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('削除しました。');
    expect(server.callsTo('DELETE', '/api/contracts/C0001')).toHaveLength(1);
    expect(screen.getByTestId('input-contractCode')).toHaveValue('');
  });

  it('削除の確認で「いいえ」なら、何も送らない', async () => {
    const server = fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-C0001'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-no'));
    expect(server.callsTo('DELETE', '/api/contracts/C0001')).toHaveLength(0);
  });

  it('使用中の契約の削除は、件数つきの理由を出し、入力済みの内容は残る', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/contracts': LIST,
      'DELETE /api/contracts/C0001': failBody(
        409,
        'in_use',
        'この契約は出荷予定（3 件）で使われているため、削除できません。',
      ),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-C0001'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('出荷予定（3 件）');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('C0001');
  });
});

describe('S-6a 契約マスタ: 欄ごとの誤り（BR10.3）', () => {
  it('必須が空なら、送る前に欄ごとに出し、確認も出さない', async () => {
    const server = fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await fill(user, 'contractCode', 'C0003');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-contractorName')).toHaveTextContent(
      '施工者名を入力してください。',
    );
    expect(screen.getByTestId('field-error-siteName')).toBeInTheDocument();
    expect(screen.queryByTestId('field-error-contractCode')).toBeNull();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(server.callsTo('POST', '/api/contracts')).toHaveLength(0);
    expect(screen.getByTestId('input-contractCode')).not.toHaveAttribute('aria-describedby');
    expect(screen.getByTestId('input-contractorName')).toHaveAttribute(
      'aria-describedby',
      'contractorName-error',
    );
  });

  it('電話の形の誤りを、その欄に出す', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await fill(user, 'contractCode', 'C0003');
    await fill(user, 'contractorName', 'テスト施工');
    await fill(user, 'siteName', 'テスト現場');
    await fill(user, 'phone', '０３');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-phone')).toHaveTextContent(
      '電話は半角数字とハイフンで入力してください。',
    );
  });

  it('サーバーの重複の誤りを欄に出し、入力済みの内容は消えない', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/contracts': LIST,
      'POST /api/contracts': {
        status: 409,
        body: {
          ok: false,
          value: null,
          errors: [
            {
              kind: 'duplicate',
              field: 'contractCode',
              message: '契約コード C0001 は、すでに登録されています。',
              details: {},
            },
          ],
          warnings: [],
        },
      },
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await fill(user, 'contractCode', 'c0001');
    await fill(user, 'contractorName', 'テスト施工');
    await fill(user, 'siteName', 'テスト現場');
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('field-error-contractCode')).toHaveTextContent('すでに登録');
    expect(screen.getByTestId('input-contractorName')).toHaveValue('テスト施工');
    expect(screen.getByTestId('input-contractCode')).toHaveValue('c0001');
  });
});

describe('S-6a 契約マスタ: 一般の利用者と、キーボード・状態の表示', () => {
  it('一般の利用者は、登録・削除を押せない。一覧と内容は見られる（BR10.1）', async () => {
    fakeServer(ME_USER, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-C0001'));
    expect(screen.getByTestId('input-siteName')).toHaveValue('テスト現場');
    expect(screen.getByTestId('input-siteName')).toHaveAttribute('readonly');
    expect(screen.getByTestId('action-submit')).toBeDisabled();
    expect(screen.getByTestId('action-delete')).toBeDisabled();
    expect(screen.getByTestId('readonly-note')).toHaveTextContent('見るだけ');
  });

  it('入力欄で Enter を押すと、送信せず、次の欄へ移る。最後は登録ボタン（BR3.5）', async () => {
    const server = fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    const code = await screen.findByTestId('input-contractCode');
    await user.click(code);
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-contractorName')).toHaveFocus();
    await user.click(screen.getByTestId('input-remarks'));
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('action-submit')).toHaveFocus();
    expect(server.callsTo('POST', '/api/contracts')).toHaveLength(0);
  });

  it('入力の途中で「メニューへ」を押すと確認が出る。「はい」で移る', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await fill(user, 'contractCode', 'C0009');
    await user.click(screen.getByTestId('frame-menu'));
    const dialog = await screen.findByTestId('confirm-dialog');
    expect(dialog).toHaveTextContent('入力の途中の内容は保存されていません');
    await user.click(within(dialog).getByTestId('confirm-yes'));
    expect(await screen.findByTestId('menu-item-contracts')).toBeInTheDocument();
  });

  it('メニューの「契約マスタ」から開ける。権限の表示つき', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/contracts': LIST });
    const user = userEvent.setup();
    renderAt('/');
    await user.click(await screen.findByTestId('menu-item-contracts'));
    expect(await screen.findByTestId('screen-title')).toHaveTextContent('契約マスタ');
    expect(screen.getByTestId('screen-user')).toHaveTextContent('管理者');
  });
});
