import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  BIN_G1,
  BIN_OFF,
  BIN_S1,
  BIN_S2,
  MIX_A,
  ME_ADMIN,
  ME_USER,
  failBody,
  fakeServer,
  okBody,
  renderAt,
  resetFetch,
} from './support.tsx';
import type { Routes } from './support.tsx';

afterEach(resetFetch);

const PATH = '/masters/mixes';
const BINS = okBody([BIN_S1, BIN_S2, BIN_G1, BIN_OFF]);
const BASE: Routes = { 'GET /api/mixes': okBody([MIX_A]), 'GET /api/bins': BINS };

type User = ReturnType<typeof userEvent.setup>;

async function type(user: User, testId: string, value: string) {
  const input = await screen.findByTestId(testId);
  await user.clear(input);
  if (value !== '') await user.type(input, value);
}

async function fillHeader(user: User) {
  await type(user, 'input-mixNumber', 'M002');
  await type(user, 'input-mixName', 'テスト配合2');
  await type(user, 'input-volumeSurcharge', '1.015');
}

describe('S-6b 配合情報: 使用中のビンの表と「未反映」の状態（W4）', () => {
  it('使用中のビンだけを、ビン番号順に出す。配合表単位量は、反映前は「—」', async () => {
    fakeServer(ME_ADMIN, BASE);
    renderAt(PATH);
    expect(await screen.findByTestId('mix-line-1', {}, { timeout: 15000 })).toHaveTextContent(
      '細骨材S1テスト細骨材A',
    );
    expect(screen.getByTestId('mix-line-2')).toBeInTheDocument();
    expect(screen.getByTestId('mix-line-3')).toHaveTextContent('粗骨材');
    expect(screen.queryByTestId('mix-line-4')).toBeNull();
    expect(screen.getByTestId('table-unit-1')).toHaveTextContent('—');
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('✔ 反映済み');
  });

  it('配合の行を選ぶと、見出しとビン別の値が出る。配合番号は変更できない。反映済み', async () => {
    fakeServer(ME_ADMIN, BASE);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-M001'));
    expect(screen.getByTestId('input-mixNumber')).toHaveValue('M001');
    expect(screen.getByTestId('input-mixNumber')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-volumeSurcharge')).toHaveValue('1.015');
    expect(screen.getByTestId('input-bins.1.ratio')).toHaveValue('60');
    expect(screen.getByTestId('table-unit-2')).toHaveTextContent('333');
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('反映済み');
  });

  it('比率を変えると「未反映」になり、反映なしの登録は、確認の前に止める（送らない）', async () => {
    const server = fakeServer(ME_ADMIN, { ...BASE, 'PUT /api/mixes/M001': okBody(MIX_A) });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-M001'));
    await type(user, 'input-bins.1.ratio', '55');
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('▲ 未反映');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent(
      '配合表単位量に反映してから登録してください。',
    );
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(server.callsTo('PUT', '/api/mixes/M001')).toHaveLength(0);
  });
});

describe('S-6b 配合情報: 配合表単位量への反映（BR13.1）', () => {
  it('反映すると、結果が欄に出て「反映済み」に戻る。変わる行は、確認してから反映する', async () => {
    const server = fakeServer(ME_ADMIN, {
      ...BASE,
      'POST /api/mixes/reflect': okBody({
        tableUnitQuantities: [
          { binNumber: 1, tableUnitQuantity: '337' },
          { binNumber: 2, tableUnitQuantity: '295' },
          { binNumber: 3, tableUnitQuantity: null },
        ],
      }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await type(user, 'input-bins.1.ratio', '60');
    await type(user, 'input-bins.1.unitQuantity', '843');
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('未反映');
    await user.click(screen.getByTestId('action-reflect'));
    const dialog = await screen.findByTestId('confirm-dialog');
    expect(dialog).toHaveTextContent('S1: 337、S2: 295');
    expect(dialog).not.toHaveTextContent('など');
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(screen.getByTestId('table-unit-1')).toHaveTextContent('337');
    expect(screen.getByTestId('table-unit-2')).toHaveTextContent('295');
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('反映済み');
    // 送るのは、ビン番号・比率・単位量だけ（配合表単位量・区分・小数桁は送らない。BR12.4・BR13.2）。
    const sent = server.callsTo('POST', '/api/mixes/reflect')[0]?.body;
    expect(sent.lines[0]).toEqual({ binNumber: 1, ratio: '60', unitQuantity: '843' });
    expect(sent.lines).toHaveLength(3);
  });

  it('確認で「いいえ」なら、反映しない（未反映のまま）', async () => {
    fakeServer(ME_ADMIN, {
      ...BASE,
      'POST /api/mixes/reflect': okBody({
        tableUnitQuantities: [{ binNumber: 1, tableUnitQuantity: '337' }],
      }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await type(user, 'input-bins.1.unitQuantity', '843');
    await user.click(screen.getByTestId('action-reflect'));
    await user.click(await screen.findByTestId('confirm-no'));
    expect(screen.getByTestId('table-unit-1')).toHaveTextContent('—');
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('未反映');
  });

  it('変わる行が 3 行を超えるときは、先頭 3 行と「など」を知らせる', async () => {
    const extra = { ...BIN_S1, binNumber: 5, binSymbol: 'S3' };
    fakeServer(ME_ADMIN, {
      ...BASE,
      'GET /api/bins': okBody([BIN_S1, BIN_S2, BIN_G1, extra]),
      'POST /api/mixes/reflect': okBody({
        tableUnitQuantities: [
          { binNumber: 1, tableUnitQuantity: '10' },
          { binNumber: 2, tableUnitQuantity: '20' },
          { binNumber: 3, tableUnitQuantity: '30.00' },
          { binNumber: 5, tableUnitQuantity: '40' },
        ],
      }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await type(user, 'input-bins.1.ratio', '50');
    await user.click(screen.getByTestId('action-reflect'));
    const dialog = await screen.findByTestId('confirm-dialog');
    expect(dialog).toHaveTextContent('S1: 10、S2: 20、G1: 30.00 など');
    expect(dialog).not.toHaveTextContent('S3');
  });

  it('結果が入力した単位量と同じ（後ろの 0 は無視）なら、確認せず反映する', async () => {
    fakeServer(ME_ADMIN, {
      ...BASE,
      'POST /api/mixes/reflect': okBody({
        tableUnitQuantities: [{ binNumber: 1, tableUnitQuantity: '337.0' }],
      }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await type(user, 'input-bins.1.unitQuantity', '337');
    await user.click(screen.getByTestId('action-reflect'));
    await waitFor(() => expect(screen.getByTestId('table-unit-1')).toHaveTextContent('337.0'));
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('反映済み');
  });

  it('比率の合計が 100 でないときは、その区分に出し、配合表単位量は更新しない', async () => {
    fakeServer(ME_ADMIN, {
      ...BASE,
      'POST /api/mixes/reflect': {
        status: 400,
        body: {
          ok: false,
          value: null,
          errors: [
            {
              kind: 'invalid_input',
              field: 'category 4',
              message:
                '細骨材の比率の合計が 100 になっていません（合計 90）。比率を直してください。',
              details: {},
            },
          ],
          warnings: [],
        },
      },
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await type(user, 'input-bins.1.ratio', '90');
    await type(user, 'input-bins.1.unitQuantity', '843');
    await user.click(screen.getByTestId('action-reflect'));
    expect(await screen.findByTestId('field-error-category-4')).toHaveTextContent(
      '比率の合計が 100 になっていません',
    );
    expect(screen.getByTestId('table-unit-1')).toHaveTextContent('—');
    expect(screen.getByTestId('reflect-status')).toHaveTextContent('未反映');
  });

  it('ビン別の欄の誤り（ビン番号つきの欄名）は、その欄に出す', async () => {
    fakeServer(ME_ADMIN, {
      ...BASE,
      'POST /api/mixes/reflect': {
        status: 400,
        body: {
          ok: false,
          value: null,
          errors: [
            {
              kind: 'invalid_input',
              field: 'bins.1.ratio',
              message: 'テスト細骨材Aの比率は 0 より大きく 100 以下の数値を入力してください。',
              details: {},
            },
          ],
          warnings: [],
        },
      },
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await type(user, 'input-bins.1.ratio', 'abc');
    await user.click(screen.getByTestId('action-reflect'));
    expect(await screen.findByTestId('field-error-bins.1.ratio')).toHaveTextContent(
      'テスト細骨材Aの比率',
    );
    expect(screen.getByTestId('input-bins.1.ratio')).toHaveValue('abc');
  });
});

describe('S-6b 配合情報: 登録・修正・削除', () => {
  it('反映したあとの登録: 確認の既定は「はい」。POST の本文にビン別の値（配合表単位量つき）', async () => {
    const server = fakeServer(ME_ADMIN, {
      ...BASE,
      'POST /api/mixes/reflect': okBody({
        tableUnitQuantities: [{ binNumber: 1, tableUnitQuantity: '337.0' }],
      }),
      'POST /api/mixes': okBody(MIX_A),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await fillHeader(user);
    await type(user, 'input-designStrength', '007');
    await type(user, 'input-bins.1.unitQuantity', '337');
    await user.click(screen.getByTestId('action-reflect'));
    await waitFor(() => expect(screen.getByTestId('table-unit-1')).toHaveTextContent('337.0'));
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '配合番号 M002 を追加します。',
    );
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('登録しました。');
    const body = server.callsTo('POST', '/api/mixes')[0]?.body;
    expect(body).toMatchObject({
      mixNumber: 'M002',
      mixName: 'テスト配合2',
      volumeSurcharge: '1.015',
      designStrength: 7,
      slump: null,
      fineAggregateRatio: null,
    });
    // 10 進の値は文字のまま。使用中のビン 3 行を、ビン番号つきで送る。
    expect(body.lines[0]).toEqual({
      binNumber: 1,
      ratio: null,
      unitQuantity: '337',
      tableUnitQuantity: '337.0',
    });
    expect(body.lines).toHaveLength(3);
    expect(screen.getByTestId('input-mixNumber')).toHaveValue('');
  });

  it('見出しの必須が空なら、欄ごとに出し、確認も出さない。呼び出しもしない', async () => {
    const server = fakeServer(ME_ADMIN, BASE);
    const user = userEvent.setup();
    renderAt(PATH);
    await type(user, 'input-mixNumber', 'M002');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-mixName')).toHaveTextContent(
      '呼び方を入力してください。',
    );
    expect(screen.getByTestId('field-error-volumeSurcharge')).toBeInTheDocument();
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(server.callsTo('POST', '/api/mixes')).toHaveLength(0);
  });

  it('整数の欄の形の誤りを、整数にする前に、その欄に出す', async () => {
    fakeServer(ME_ADMIN, BASE);
    const user = userEvent.setup();
    renderAt(PATH);
    await fillHeader(user);
    await type(user, 'input-slump', '1.5');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-slump')).toHaveTextContent('スランプ');
  });

  it('サーバーの conflict（BR12.4）は、メッセージ欄に出し、入力済みの内容は残る', async () => {
    fakeServer(ME_ADMIN, {
      ...BASE,
      'PUT /api/mixes/M001': failBody(
        409,
        'conflict',
        '配合表単位量に反映してから登録してください。',
      ),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-M001'));
    await type(user, 'input-mixName', '変更後の呼び方');
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('反映してから登録');
    expect(screen.getByTestId('input-mixName')).toHaveValue('変更後の呼び方');
  });

  it('削除: ビン別の値の件数を知らせ、既定は「いいえ」。「はい」で DELETE', async () => {
    const server = fakeServer(ME_ADMIN, { ...BASE, 'DELETE /api/mixes/M001': okBody(null) });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-M001'));
    await user.click(screen.getByTestId('action-delete'));
    const dialog = await screen.findByTestId('confirm-dialog');
    expect(dialog).toHaveTextContent('ビン別の値（2 件）');
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('削除しました。');
    expect(server.callsTo('DELETE', '/api/mixes/M001')).toHaveLength(1);
  });

  it('使用中の配合の削除は、件数つきの理由を出す', async () => {
    fakeServer(ME_ADMIN, {
      ...BASE,
      'DELETE /api/mixes/M001': failBody(
        409,
        'in_use',
        'この配合は出荷実績（2 件）で使われているため、削除できません。',
      ),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-M001'));
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('出荷実績（2 件）');
  });
});

describe('S-6b 配合情報: 一般の利用者と状態', () => {
  it('一般の利用者は、反映・登録・削除を押せず、入力欄も変えられない', async () => {
    fakeServer(ME_USER, BASE);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-M001'));
    expect(screen.getByTestId('action-reflect')).toBeDisabled();
    expect(screen.getByTestId('action-submit')).toBeDisabled();
    expect(screen.getByTestId('action-delete')).toBeDisabled();
    expect(screen.getByTestId('input-bins.1.ratio')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-mixName')).toHaveAttribute('readonly');
  });

  it('配合の一覧が 0 件でも、入力欄は使える。ビンの読み込みの失敗は再読み込みできる', async () => {
    let binsFail = true;
    fakeServer(ME_ADMIN, {
      'GET /api/mixes': okBody([]),
      'GET /api/bins': () =>
        binsFail ? failBody(500, 'unexpected', 'ビンを読めませんでした') : BINS,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    expect(await screen.findByTestId('list-empty')).toBeInTheDocument();
    expect(screen.getByTestId('input-mixNumber')).toBeEnabled();
    expect(await screen.findByTestId('list-error')).toHaveTextContent('ビンを読めませんでした');
    binsFail = false;
    await user.click(screen.getByTestId('list-reload'));
    expect(await screen.findByTestId('mix-line-1')).toBeInTheDocument();
  });

  it('使用中のビンが 1 つもないときは、先にビンを登録するよう知らせる', async () => {
    fakeServer(ME_ADMIN, { ...BASE, 'GET /api/bins': okBody([BIN_OFF]) });
    renderAt(PATH);
    expect(await screen.findAllByTestId('list-empty')).not.toHaveLength(0);
    expect(screen.getByText(/使用中のビンがありません/)).toBeInTheDocument();
  });
});
