import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ME_ADMIN,
  ME_USER,
  failBody,
  fakeServer,
  okBody,
  renderAt,
  resetFetch,
} from './support.tsx';

afterEach(resetFetch);

const PATH = '/settings/company';
const SAVED = { companyName: 'テスト生コン株式会社', factoryName: 'テスト工場' };

describe('S-6d 会社名・工場名（W6）', () => {
  it('現在の値を出す。保存済みがなければ空', async () => {
    fakeServer(ME_ADMIN, { 'GET /api/settings/company': okBody(SAVED) });
    renderAt(PATH);
    expect(await screen.findByTestId('input-companyName', {}, { timeout: 15000 })).toHaveValue(
      'テスト生コン株式会社',
    );
    expect(screen.getByTestId('input-factoryName')).toHaveValue('テスト工場');
  });

  it('保存済みがなければ、空で出す', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/settings/company': okBody({ companyName: '', factoryName: '' }),
    });
    renderAt(PATH);
    expect(await screen.findByTestId('input-companyName')).toHaveValue('');
    expect(screen.getByTestId('input-factoryName')).toHaveValue('');
  });

  it('読み込みの失敗は、理由と再読み込みを出す', async () => {
    let fail = true;
    fakeServer(ME_ADMIN, {
      'GET /api/settings/company': () =>
        fail ? failBody(500, 'unexpected', '読み込めませんでした') : okBody(SAVED),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    expect(await screen.findByTestId('list-error')).toHaveTextContent('読み込めませんでした');
    fail = false;
    await user.click(screen.getByTestId('list-reload'));
    expect(await screen.findByTestId('input-companyName')).toHaveValue('テスト生コン株式会社');
  });

  it('管理者: 変更して登録すると、確認（既定は「はい」）のあと PUT し、成功を知らせる', async () => {
    const server = fakeServer(ME_ADMIN, {
      'GET /api/settings/company': okBody(SAVED),
      'PUT /api/settings/company': okBody({ companyName: '変更後', factoryName: 'テスト工場' }),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    const input = await screen.findByTestId('input-companyName');
    await user.clear(input);
    await user.type(input, '変更後');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-yes')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('登録しました。');
    expect(server.callsTo('PUT', '/api/settings/company')[0]?.body).toEqual({
      companyName: '変更後',
      factoryName: 'テスト工場',
    });
    expect(screen.getByTestId('input-companyName')).toHaveValue('変更後');
  });

  it('文字数の超過は、送る前に、その欄に出す', async () => {
    const server = fakeServer(ME_ADMIN, { 'GET /api/settings/company': okBody(SAVED) });
    const user = userEvent.setup();
    renderAt(PATH);
    const input = await screen.findByTestId('input-factoryName');
    await user.clear(input);
    await user.click(input);
    await user.paste('あ'.repeat(51));
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-factoryName')).toHaveTextContent('50 文字以内');
    expect(server.callsTo('PUT', '/api/settings/company')).toHaveLength(0);
  });

  it('サーバーの誤りは、入力済みの内容を残して出す', async () => {
    fakeServer(ME_ADMIN, {
      'GET /api/settings/company': okBody(SAVED),
      'PUT /api/settings/company': failBody(403, 'forbidden', '管理者だけが変更できます。'),
    });
    const user = userEvent.setup();
    renderAt(PATH);
    const input = await screen.findByTestId('input-companyName');
    await user.type(input, 'X');
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('管理者だけ');
    expect(screen.getByTestId('input-companyName')).toHaveValue('テスト生コン株式会社X');
  });

  it('一般の利用者は、見るだけ。登録を押せない（AC2.4.3）', async () => {
    fakeServer(ME_USER, { 'GET /api/settings/company': okBody(SAVED) });
    renderAt(PATH);
    expect(await screen.findByTestId('input-companyName')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-factoryName')).toHaveAttribute('readonly');
    expect(screen.getByTestId('action-submit')).toBeDisabled();
  });
});
