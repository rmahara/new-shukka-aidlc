import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { checkBin, decreaseWarning } from '../../../src/web/master/BinsScreen.tsx';
import {
  BIN_G1,
  BIN_OFF,
  BIN_S1,
  ME_ADMIN,
  ME_USER,
  failBody,
  fakeServer,
  okBody,
  renderAt,
  resetFetch,
} from './support.tsx';

afterEach(resetFetch);

const PATH = '/masters/bins';
const LIST = okBody([BIN_S1, BIN_G1, BIN_OFF]);
type User = ReturnType<typeof userEvent.setup>;

async function fillNew(user: User) {
  await user.selectOptions(await screen.findByTestId('input-binNumber'), '7');
  await user.selectOptions(screen.getByTestId('input-category'), '4');
  await user.type(screen.getByTestId('input-materialName'), 'テスト材料');
  await user.type(screen.getByTestId('input-binSymbol'), 'S7');
}

describe('S-6c 計量ビンマスタ: 一覧・選択（W1）', () => {
  it('一覧に、区分の名前と、使用の有無を、文字とアイコンで出す', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/bins': LIST });
    renderAt(PATH);
    const row = await screen.findByTestId('row-1', {}, { timeout: 15000 });
    expect(row).toHaveTextContent('細骨材');
    expect(row).toHaveTextContent('✔ 使用');
    expect(screen.getByTestId('row-4')).toHaveTextContent('— 未使用');
  });

  it('0 件・失敗の表示。失敗は再読み込みできる', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/bins': okBody([]) });
    renderAt(PATH);
    expect(await screen.findByTestId('list-empty')).toBeInTheDocument();
    resetFetch();
    fakeServer(ME_ADMIN, { 'GET /api/bins': failBody(500, 'unexpected', '読み込めませんでした') });
    renderAt(PATH);
    expect(await screen.findByTestId('list-error')).toHaveTextContent('読み込めませんでした');
  });

  it('行を選ぶと入力欄に出て、ビン番号は変更できない。戻すと入力できる', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/bins': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-3'));
    expect(screen.getByTestId('input-binNumber')).toHaveValue('3');
    expect(screen.getByTestId('input-binNumber')).toBeDisabled();
    expect(screen.getByTestId('input-binSymbol')).toHaveValue('G1');
    expect(screen.getByTestId('input-decimalPlaces')).toHaveValue('2');
    expect(screen.getByTestId('input-isInUse')).toBeChecked();
    await user.click(screen.getByTestId('action-reset'));
    expect(screen.getByTestId('input-binNumber')).toBeEnabled();
    expect(screen.getByTestId('input-binNumber')).toHaveValue('');
  });
});

describe('S-6c 計量ビンマスタ: 登録・削除（W5）', () => {
  it('登録: 整数の項目は整数で、文字は文字のまま送る。確認の既定は「はい」', async () => {
    const server = fakeServer(ME_ADMIN, {
      'GET /api/bins': LIST,
      'POST /api/bins': okBody({ ...BIN_S1, binNumber: 7 }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      'ビン番号 7 を追加します。',
    );
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    expect(screen.queryByTestId('confirm-warning')).toBeNull();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('登録しました。');
    expect(server.callsTo('POST', '/api/bins')[0]?.body).toEqual({
      binNumber: 7,
      category: 4,
      materialName: 'テスト材料',
      binSymbol: 'S7',
      decimalPlaces: 0,
      isInUse: true,
    });
  });

  it('必須が空・ビン記号が全角なら、欄ごとに出し、呼び出さない', async () => {
    const server = fakeServer(ME_ADMIN, { 'GET /api/bins': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.type(await screen.findByTestId('input-binSymbol'), 'Ｓ１');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-binNumber')).toBeInTheDocument();
    expect(screen.getByTestId('field-error-category')).toBeInTheDocument();
    expect(screen.getByTestId('field-error-materialName')).toHaveTextContent('材料名を入力');
    expect(screen.getByTestId('field-error-binSymbol')).toHaveTextContent('半角英数字');
    expect(server.callsTo('POST', '/api/bins')).toHaveLength(0);
  });

  it('サーバーの重複（ビン記号）を欄に出し、入力済みの内容は消えない', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/bins': LIST,
      'POST /api/bins': {
        status: 409,
        body: {
          ok: false,
          value: null,
          errors: [
            {
              kind: 'duplicate',
              field: 'binSymbol',
              message: 'ビン記号 S7 は使用済みです。',
              details: {},
            },
          ],
          warnings: [],
        },
      },
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('field-error-binSymbol')).toHaveTextContent('使用済み');
    expect(screen.getByTestId('input-materialName')).toHaveValue('テスト材料');
  });

  it('削除: 確認の既定は「いいえ」。使用中は、理由を出す', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/bins': LIST,
      'DELETE /api/bins/1': failBody(
        409,
        'in_use',
        'このビンは配合表（2 件）で使われているため、削除できません。',
      ),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-1'));
    await user.click(screen.getByTestId('action-delete'));
    expect(await screen.findByTestId('confirm-no')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('配合表（2 件）');
    expect(screen.getByTestId('input-binSymbol')).toHaveValue('S1');
  });
});

describe('S-6c 計量ビンマスタ: 小数桁を減らすときの警告（BR14.5・AC2.3.5）', () => {
  async function decrease(user: User) {
    await user.click(await screen.findByTestId('row-3'));
    await user.selectOptions(screen.getByTestId('input-decimalPlaces'), '1');
    await user.click(screen.getByTestId('action-submit'));
  }

  it('配合表単位量で使われていれば、確認の頭に警告を足し、既定は「いいえ」', async () => {
    const server = fakeServer(ME_ADMIN, {
      'GET /api/bins': LIST,
      'GET /api/bins/3/usage': okBody({ total: 2, byUsedBy: [{ usedBy: '配合表', count: 2 }] }),
      'PUT /api/bins/3': okBody({ ...BIN_G1, decimalPlaces: 1 }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await decrease(user);
    expect(await screen.findByTestId('confirm-warning')).toHaveTextContent('配合表 2 件');
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-no'));
    expect(server.callsTo('PUT', '/api/bins/3')).toHaveLength(0);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toBeInTheDocument();
    expect(server.callsTo('PUT', '/api/bins/3')[0]?.body.decimalPlaces).toBe(1);
  });

  it('出荷予定だけで使われているときは、警告しない（既定は「はい」）', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/bins': LIST,
      'GET /api/bins/3/usage': okBody({ total: 1, byUsedBy: [{ usedBy: '出荷予定', count: 1 }] }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await decrease(user);
    expect(await screen.findByTestId('confirm-yes')).toHaveFocus();
    expect(screen.queryByTestId('confirm-warning')).toBeNull();
  });

  it('桁を減らさない修正では、使用状況を読まない', async () => {
    const server = fakeServer(ME_ADMIN, { 'GET /api/bins': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-3'));
    await user.selectOptions(screen.getByTestId('input-decimalPlaces'), '3');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toBeInTheDocument();
    expect(server.callsTo('GET', '/api/bins/3/usage')).toHaveLength(0);
  });

  it('成功に付いた警告（サーバー）を、メッセージ欄に出す', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/bins': LIST,
      'GET /api/bins/3/usage': okBody({ total: 0, byUsedBy: [] }),
      'PUT /api/bins/3': {
        status: 200,
        body: {
          ok: true,
          value: { ...BIN_G1, decimalPlaces: 1 },
          errors: [],
          warnings: [
            { kind: 'decimal_decrease', field: '', message: '小数桁を減らしました。', details: {} },
          ],
        },
      },
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await decrease(user);
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-warning')).toHaveTextContent('小数桁を減らしました。');
    expect(screen.getByTestId('status-success')).toBeInTheDocument();
  });

  it('decreaseWarning: 配合表・動荷重だけを数える。0 件・ほかの使われ方は警告しない', () => {
    expect(decreaseWarning({ total: 0, byUsedBy: [] })).toBeNull();
    expect(decreaseWarning({ total: 4, byUsedBy: [{ usedBy: '出荷実績', count: 4 }] })).toBeNull();
    expect(
      decreaseWarning({
        total: 5,
        byUsedBy: [
          { usedBy: '動荷重', count: 3 },
          { usedBy: '配合表', count: 2 },
        ],
      }),
    ).toContain('動荷重 3 件、配合表 2 件');
  });
});

describe('S-6c 計量ビンマスタ: 一般の利用者', () => {
  it('登録・削除を押せず、入力欄も変えられない', async () => {
    fakeServer(ME_USER, { 'GET /api/bins': LIST });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-1'));
    expect(screen.getByTestId('action-submit')).toBeDisabled();
    expect(screen.getByTestId('action-delete')).toBeDisabled();
    expect(screen.getByTestId('input-materialName')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-category')).toBeDisabled();
    expect(screen.getByTestId('input-isInUse')).toBeDisabled();
  });
});

describe('S-6c 計量ビンマスタ: 整数欄の検査', () => {
  const base = {
    binNumber: '1',
    category: '1',
    materialName: '砕石',
    binSymbol: 'A1',
    decimalPlaces: '0',
    isInUse: true,
  };

  it('数字だけの整数は誤りにしない', () => {
    expect(checkBin(base)).toEqual([]);
  });

  it('小数・数字以外が混ざった値は、切り捨てずに欄ごとの誤りにする', () => {
    const issues = checkBin({ ...base, binNumber: '2abc', category: '1.5', decimalPlaces: '0.5' });
    expect(issues.map((i) => i.field)).toEqual(['binNumber', 'category', 'decimalPlaces']);
  });

  it('空欄は必須の誤りにする（小数桁も含む）', () => {
    const issues = checkBin({ ...base, binNumber: '', decimalPlaces: '' });
    expect(issues.map((i) => i.field)).toEqual(['binNumber', 'decimalPlaces']);
  });
});
