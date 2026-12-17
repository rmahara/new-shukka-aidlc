import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type * as BatchChecks from '../../../src/web/batch/batchChecks.ts';
import { checkLine } from '../../../src/web/batch/batchChecks.ts';
import {
  BATCH_A,
  BATCH_B,
  BATCH_C,
  ME_ADMIN,
  ME_USER,
  batchFake,
  failBody,
  renderAt,
  resetFetch,
  stubWidth,
} from './support.tsx';

// 1 つの欄の入力で、行の検査が何回・どの行で呼ばれたかを数える（NFR9.19）。動作は元のまま。
vi.mock('../../../src/web/batch/batchChecks.ts', async (importOriginal) => {
  const original = await importOriginal<typeof BatchChecks>();
  return { ...original, checkLine: vi.fn(original.checkLine) };
});

// 画面の部品は、ルートごとの遅い読み込み。最初のテストで、読み込みの時間（計測付きの実行では長い）を待たせない。
beforeAll(async () => {
  await import('../../../src/web/batch/BatchesScreen.tsx');
}, 60000);

afterEach(resetFetch);

const PATH = '/batches';
const ROW_A = 'row-2026-12-01-1-1-1-1';
const ROW_B = 'row-2026-12-01-1-1-1-2';
type User = ReturnType<typeof userEvent.setup>;

async function fill(user: User, field: string, value: string) {
  const input = await screen.findByTestId(`input-${field}`);
  await user.clear(input);
  if (value !== '') await user.type(input, value);
}

async function fillNew(user: User) {
  await fill(user, 'weighTime', '10:15');
  await fill(user, 'batchVolume', '2.5');
  await fill(user, 'line-1-settingValue', '110');
  await fill(user, 'line-1-measuredValue', '109');
  await fill(user, 'line-3-settingValue', '310');
  await fill(user, 'line-3-measuredValue', '308');
  await fill(user, 'line-3-surfaceWaterRate', '4.2');
}

/** 開いたとき、その日の先頭のバッチが選ばれる。新規入力に戻してから使う（バッチがある日のテスト用）。 */
async function startNew(user: User) {
  await waitFor(() => expect(screen.getByTestId('input-slipId')).toBeDisabled());
  await user.click(screen.getByTestId('action-reset'));
}

async function submitAndConfirm(user: User) {
  await user.click(screen.getByTestId('action-submit'));
  await user.click(await screen.findByTestId('confirm-yes'));
}

describe('S-4 動荷重: 一覧の 3 つの状態', () => {
  it('行を出す（計量時刻・累計・出荷No・伝票No・バッチ数・車番・配合・現場・練量）。日の候補と初期値も出る', async () => {
    batchFake(ME_USER, [BATCH_A, BATCH_B]);
    renderAt(PATH);
    const row = await screen.findByTestId(ROW_A);
    expect(row).toHaveTextContent('08:30');
    expect(row).toHaveTextContent('001-01');
    expect(row).toHaveTextContent('テスト車1');
    expect(row).toHaveTextContent('2.00');
    expect(screen.getByTestId('screen-title')).toHaveTextContent('動荷重');
    expect(screen.getByTestId('display-date')).toHaveValue('2026-12-01');
    // 開いたとき、その日の先頭のバッチ（計量時刻の一番早いもの）が表示される。
    await waitFor(() => expect(screen.getByTestId('input-weighTime')).toHaveValue('08:30'));
    expect(row).toHaveAttribute('aria-selected', 'true');
    await userEvent.setup().click(screen.getByTestId('action-reset'));
    expect(screen.getByTestId('input-batchNo')).toHaveValue('3');
    expect(screen.getByTestId('input-dailyBatchCount')).toHaveValue('3');
  });

  it('バッチが 1 件もない日は、入力欄は空で見るだけ（登録できない）。「新規入力に戻す」で、初期値入りの新規入力になる（AC5.2.4）', async () => {
    batchFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    expect(await screen.findByTestId('list-empty')).toHaveTextContent(
      '動荷重がありません。伝票を選んで登録してください。',
    );
    expect(screen.queryByTestId('no-slip-note')).toBeNull();
    expect(screen.getByTestId('action-submit')).toBeDisabled();
    expect(screen.getByTestId('action-delete')).toBeDisabled();
    expect(screen.getByTestId('input-slipId')).toBeDisabled();
    for (const field of [
      'batchNo',
      'dailyBatchCount',
      'weighTime',
      'batchVolume',
      'line-1-settingValue',
    ]) {
      expect(screen.getByTestId(`input-${field}`)).toHaveAttribute('readonly');
      expect(screen.getByTestId(`input-${field}`)).toHaveValue('');
    }
    await user.click(screen.getByTestId('action-reset'));
    expect(screen.getByTestId('action-submit')).toBeEnabled();
    expect(screen.getByTestId('input-slipId')).toBeEnabled();
    expect(screen.getByTestId('input-batchNo')).toHaveValue('1');
    expect(screen.getByTestId('input-dailyBatchCount')).toHaveValue('1');
    expect(screen.getByTestId('input-weighTime')).not.toHaveAttribute('readonly');
  });

  it('伝票がない日は、見るだけ。「新規入力に戻す」を押したときだけ、案内の文を出し（リンクはない）、見るだけのまま（AC5.2.2）', async () => {
    batchFake(ME_USER, [], []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    expect(screen.queryByText(/先に「出荷実績」の画面/)).toBeNull();
    expect(screen.getByTestId('action-submit')).toBeDisabled();
    await user.click(screen.getByTestId('action-reset'));
    const note = await screen.findByTestId('status-info');
    expect(note).toHaveTextContent('先に「出荷実績」の画面');
    expect(within(note).queryAllByRole('link')).toHaveLength(0);
    expect(screen.queryAllByRole('link', { name: /出荷実績/ })).toHaveLength(0);
    expect(screen.getByTestId('action-submit')).toBeDisabled();
    expect(screen.getByTestId('input-weighTime')).toHaveAttribute('readonly');
  });

  it('失敗のときは、理由と再読み込みを出す', async () => {
    let broken = true;
    batchFake(ME_USER, [BATCH_A], undefined, {
      override: (c) =>
        broken && c.method === 'GET' && c.url === '/api/batches'
          ? failBody(500, 'unexpected', '読み込めませんでした')
          : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    expect(await screen.findByTestId('list-error')).toHaveTextContent('読み込めませんでした');
    broken = false;
    await user.click(screen.getByTestId('list-reload'));
    expect(await screen.findByTestId(ROW_A)).toBeInTheDocument();
  });

  it('幅 1024px 未満はカード、以上は表', async () => {
    stubWidth(false);
    batchFake(ME_USER, [BATCH_A]);
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    expect(screen.getByTestId('batch-list')).toHaveAttribute('data-view', 'cards');
  });
});

describe('S-4: 明細の表と選択（BR54.x）', () => {
  it('表面水率の入力は骨材のビンだけ。値の欄には名前（aria-label）が付く', async () => {
    batchFake(ME_USER, [BATCH_A]);
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    expect(screen.getByTestId('input-line-3-surfaceWaterRate')).toBeInTheDocument();
    expect(screen.queryByTestId('input-line-1-surfaceWaterRate')).toBeNull();
    expect(screen.queryByTestId('input-line-2-surfaceWaterRate')).toBeNull();
    expect(screen.getByLabelText('テスト材料2の設定値')).toBeInTheDocument();
    expect(screen.getByTestId('batch-lines')).toBeInTheDocument();
  });

  it('伝票を変えると、バッチ数の初期値がその伝票の次の番号になる（変えられる）', async () => {
    batchFake(ME_USER, [BATCH_A, BATCH_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    await startNew(user);
    await user.selectOptions(screen.getByTestId('input-slipId'), '2-1-1');
    expect(screen.getByTestId('input-batchNo')).toHaveValue('1');
    await fill(user, 'batchNo', '9');
    expect(screen.getByTestId('input-batchNo')).toHaveValue('9');
  });

  it('行を選ぶと入力欄と明細に出る。伝票の欄は disabled、バッチ数は読み取りだけ。「新規入力に戻す」で戻る', async () => {
    batchFake(ME_USER, [BATCH_A, BATCH_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId(ROW_B));
    await waitFor(() => expect(screen.getByTestId('input-weighTime')).toHaveValue('09:00'));
    expect(screen.getByTestId('input-batchVolume')).toHaveValue('3.50');
    expect(screen.getByTestId('input-line-3-surfaceWaterRate')).toHaveValue('3.5');
    expect(screen.getByTestId('input-line-2-settingValue')).toHaveValue('');
    expect(screen.getByTestId('input-slipId')).toBeDisabled();
    expect(screen.getByTestId('input-batchNo')).toHaveAttribute('readonly');
    expect(screen.getByTestId(ROW_B)).toHaveTextContent('選択中');
    await user.click(screen.getByTestId('action-reset'));
    expect(screen.getByTestId('input-weighTime')).toHaveValue('');
    expect(screen.getByTestId('input-slipId')).toBeEnabled();
    expect(screen.getByTestId('input-line-3-settingValue')).toHaveValue('');
  });

  it('矢印キーで行を選べる。Enter で入力欄（当日累計バッチ数）へ移る', async () => {
    batchFake(ME_USER, [BATCH_A, BATCH_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    screen.getByTestId('batch-list').focus();
    await waitFor(() => expect(screen.getByTestId('input-weighTime')).toHaveValue('08:30'));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(screen.getByTestId('input-weighTime')).toHaveValue('09:00'));
    await user.keyboard('{ArrowUp}');
    await waitFor(() => expect(screen.getByTestId('input-weighTime')).toHaveValue('08:30'));
    await user.keyboard('{ArrowDown}');
    await waitFor(() => expect(screen.getByTestId('input-weighTime')).toHaveValue('09:00'));
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-dailyBatchCount')).toHaveFocus();
  });

  it('入力欄の Enter は、次の欄へ移るだけ（登録しない）。明細の欄にも続く', async () => {
    const fake = batchFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await user.click(screen.getByTestId('action-reset'));
    screen.getByTestId('input-batchVolume').focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-line-1-settingValue')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-line-1-measuredValue')).toHaveFocus();
    expect(fake.callsTo('POST', '/api/batches')).toHaveLength(0);
  });

  it('フォーカスが外れたとき、小数桁にそろえる（水は小数 1 桁: 5 は 5.0）', async () => {
    batchFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await user.click(screen.getByTestId('action-reset'));
    await fill(user, 'line-2-settingValue', '5');
    await user.tab();
    expect(screen.getByTestId('input-line-2-settingValue')).toHaveValue('5.0');
  });
});

describe('S-4: 日付の切り替え（日の候補と、日付の自由入力）', () => {
  it('表示日を変えると、その日の一覧になり、その日の先頭のバッチが表示される', async () => {
    batchFake(ME_USER, [BATCH_A, BATCH_C]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId('row-2026-12-05-1-1-1-1'));
    await waitFor(() => expect(screen.getByTestId('input-slipId')).toBeDisabled());
    await user.selectOptions(screen.getByTestId('display-date'), '2026-12-01');
    expect(await screen.findByTestId(ROW_A)).toBeInTheDocument();
    expect(screen.queryByTestId('row-2026-12-05-1-1-1-1')).toBeNull();
    await waitFor(() => expect(screen.getByTestId(ROW_A)).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('input-slipId')).toBeDisabled();
    expect(screen.getByTestId('input-weighTime')).toHaveValue('08:30');
  });

  it('自由入力は、実在する日付（2000〜2099）だけ読む。途中の文字・範囲外は読まず、誤りを欄に出す', async () => {
    const fake = batchFake(ME_USER, [BATCH_A, BATCH_C]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('row-2026-12-05-1-1-1-1');
    const reads = () => fake.callsTo('GET', /\?shipDate=/).length;
    expect(reads()).toBe(0);
    for (const text of ['2026-1', '2026-02-30', '2100-01-01', '1999-12-31', 'abc']) {
      await user.clear(screen.getByTestId('input-displayDateInput'));
      await user.type(screen.getByTestId('input-displayDateInput'), text);
      await user.click(screen.getByTestId('action-show-date'));
      expect(await screen.findByTestId('field-error-displayDateInput')).toBeInTheDocument();
    }
    expect(reads()).toBe(0);
    await user.clear(screen.getByTestId('input-displayDateInput'));
    await user.type(screen.getByTestId('input-displayDateInput'), '2026-12-05');
    await user.click(screen.getByTestId('action-show-date'));
    expect(await screen.findByTestId('row-2026-12-05-1-1-1-1')).toBeInTheDocument();
    expect(fake.callsTo('GET', '/api/batches?shipDate=2026-12-05')).toHaveLength(1);
  });
});

describe('S-4: 登録（BR50・BR54）', () => {
  it('確認は既定「はい」。全ビンを順に送り、成功の知らせに番号が出て、その行が選ばれる', async () => {
    const fake = batchFake(ME_USER, [BATCH_A]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    await startNew(user);
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '出荷No 001-01 の伝票No 1 にバッチ数 2（当日累計 2）を追加します。よろしいですか？',
    );
    expect(screen.getByTestId('confirm-yes')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent(
      '登録しました（出荷日 2026-12-01 出荷No 001-01 伝票No 1 バッチ数 2）。',
    );
    expect(fake.callsTo('POST', '/api/batches')[0]?.body).toEqual({
      shipDate: '2026-12-01',
      shipNo: 1,
      branchNo: 1,
      slipNo: 1,
      batchNo: 2,
      dailyBatchCount: 2,
      weighTime: '10:15',
      batchVolume: '2.5',
      lines: [
        { binNumber: 1, settingValue: '110', measuredValue: '109', surfaceWaterRate: '' },
        { binNumber: 2, settingValue: '', measuredValue: '', surfaceWaterRate: '' },
        { binNumber: 3, settingValue: '310', measuredValue: '308', surfaceWaterRate: '4.2' },
      ],
    });
    const row = await screen.findByTestId('row-2026-12-01-1-1-1-2');
    await waitFor(() => expect(row).toHaveAttribute('aria-selected', 'true'));
  });

  it('確認で「いいえ」なら何も送らない', async () => {
    const fake = batchFake(ME_USER, [BATCH_A]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    await startNew(user);
    await fillNew(user);
    await user.click(screen.getByTestId('action-submit'));
    await user.click(await screen.findByTestId('confirm-no'));
    expect(fake.callsTo('POST', '/api/batches')).toHaveLength(0);
    expect(screen.getByTestId('input-weighTime')).toHaveValue('10:15');
  });

  it('送る前の誤りを、欄ごとにすべて出し、入力の値を文に入れない。確認も POST もしない', async () => {
    const fake = batchFake(ME_USER, [BATCH_A]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    await fill(user, 'weighTime', '24:00');
    await fill(user, 'batchVolume', '0');
    await fill(user, 'line-1-settingValue', '123456');
    await fill(user, 'line-1-measuredValue', '1');
    await fill(user, 'line-2-settingValue', '2.55');
    await fill(user, 'line-2-measuredValue', '');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-weighTime')).toHaveTextContent('HH:mm');
    expect(screen.getByTestId('field-error-batchVolume')).toHaveTextContent('0 より大きい値');
    const bad = screen.getByTestId('field-error-line-1-settingValue');
    expect(bad).toHaveTextContent('整数 5 桁');
    expect(bad.textContent).not.toContain('123456');
    expect(screen.getByTestId('input-line-1-settingValue')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByTestId('input-line-1-measuredValue')).toHaveAttribute(
      'aria-invalid',
      'false',
    );
    expect(screen.getByTestId('field-error-line-2-measuredValue')).toHaveTextContent(
      '計量値を入力',
    );
    expect(screen.getByTestId('field-error-line-2-settingValue')).toHaveTextContent(
      '小数 1 桁以内',
    );
    expect(screen.queryByTestId('confirm-dialog')).toBeNull();
    expect(fake.callsTo('POST', '/api/batches')).toHaveLength(0);
  });

  it('入力のある行が 1 つもなければ、メッセージ欄に案内を出す', async () => {
    batchFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await user.click(screen.getByTestId('action-reset'));
    await fill(user, 'weighTime', '08:00');
    await fill(user, 'batchVolume', '1');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent(
      '設定値と計量値を 1 ビン以上入力してください。',
    );
  });

  it('サーバーの欄ごとの誤り（lines[i].x）を、そのビンの欄に出す。ほかの誤りはメッセージ欄', async () => {
    batchFake(ME_USER, [BATCH_A], undefined, {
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
                    field: 'lines[2].measuredValue',
                    message: 'X',
                    details: {},
                  },
                  {
                    kind: 'invalid_input',
                    field: 'lines',
                    message: '明細の誤りです。',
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
    await screen.findByTestId(ROW_A);
    await startNew(user);
    await fillNew(user);
    await submitAndConfirm(user);
    expect(await screen.findByTestId('field-error-line-3-measuredValue')).toHaveTextContent('X');
    expect(screen.getByTestId('status-error')).toHaveTextContent('明細の誤りです。');
    expect(screen.getByTestId('input-weighTime')).toHaveValue('10:15');
  });

  it('番号の重複（duplicate・field つき）を、その欄に出す', async () => {
    batchFake(ME_USER, [BATCH_A], undefined, {
      override: (c) =>
        c.method === 'POST'
          ? {
              status: 409,
              body: {
                ok: false,
                value: null,
                errors: [
                  {
                    kind: 'duplicate',
                    field: 'batchNo',
                    message: 'バッチ数 2 は、すでに使っています。',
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
    await screen.findByTestId(ROW_A);
    await startNew(user);
    await fillNew(user);
    await submitAndConfirm(user);
    expect(await screen.findByTestId('field-error-batchNo')).toHaveTextContent(
      'すでに使っています',
    );
  });
});

describe('S-4: 修正・削除', () => {
  it('選んだバッチは PUT で、変えられる項目と明細だけを送る。成功のあとも選んだ状態', async () => {
    const fake = batchFake(ME_ADMIN, [BATCH_A, BATCH_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId(ROW_B));
    await waitFor(() => expect(screen.getByTestId('input-weighTime')).toHaveValue('09:00'));
    await fill(user, 'batchVolume', '4');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '出荷No 001-01 の伝票No 1 のバッチ数 2（当日累計 2）を更新します',
    );
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('登録しました。');
    const body = fake.callsTo('PUT', '/api/batches/2026-12-01/1/1/1/2')[0]?.body;
    expect(Object.keys(body).sort()).toEqual([
      'batchVolume',
      'dailyBatchCount',
      'lines',
      'weighTime',
    ]);
    expect(body.batchVolume).toBe('4');
    expect(body.lines).toHaveLength(3);
    await waitFor(() => expect(screen.getByTestId(ROW_B)).toHaveAttribute('aria-selected', 'true'));
  });

  it('削除の確認は既定「いいえ」。「はい」で DELETE し、新規入力に戻る', async () => {
    const fake = batchFake(ME_USER, [BATCH_A, BATCH_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId(ROW_B));
    await waitFor(() => expect(screen.getByTestId('input-slipId')).toBeDisabled());
    await user.click(screen.getByTestId('action-delete'));
    expect(await screen.findByTestId('confirm-dialog')).toHaveTextContent(
      '出荷No 001-01 の伝票No 1 のバッチ数 2 のバッチを削除します',
    );
    expect(screen.getByTestId('confirm-no')).toHaveFocus();
    await user.click(screen.getByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-success')).toHaveTextContent('削除しました。');
    expect(fake.callsTo('DELETE', '/api/batches/2026-12-01/1/1/1/2')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByTestId(ROW_B)).toBeNull());
    // 削除のあとは、その日の先頭のバッチを表示する。
    await waitFor(() => expect(screen.getByTestId(ROW_A)).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('input-weighTime')).toHaveValue('08:30');
  });

  it('その日の最後のバッチを削除すると、入力欄は空で見るだけになる', async () => {
    batchFake(ME_USER, [BATCH_A]);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId(ROW_A);
    await waitFor(() => expect(screen.getByTestId('input-slipId')).toBeDisabled());
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('list-empty')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('action-submit')).toBeDisabled());
    expect(screen.getByTestId('input-weighTime')).toHaveValue('');
    expect(screen.getByTestId('input-weighTime')).toHaveAttribute('readonly');
  });

  it('ほかの利用者が先に削除した（not_found）とき、一覧を読み直し、その日の先頭のバッチを表示する（古い行に結びつかない）', async () => {
    const fake = batchFake(ME_USER, [BATCH_A, BATCH_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId(ROW_B));
    await waitFor(() => expect(screen.getByTestId('input-slipId')).toBeDisabled());
    fake.batches.splice(1, 1);
    await fill(user, 'batchVolume', '5');
    await submitAndConfirm(user);
    expect(await screen.findByTestId('status-error')).toHaveTextContent('バッチがありません');
    await waitFor(() => expect(screen.queryByTestId(ROW_B)).toBeNull());
    await waitFor(() => expect(screen.getByTestId(ROW_A)).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('input-weighTime')).toHaveValue('08:30');
    expect(screen.getByTestId('input-batchVolume')).toHaveValue('2.00');
  });

  it('読み直しで選んだ行がなくなったときも、その日の先頭のバッチを表示する（表示日の選び直し）', async () => {
    const fake = batchFake(ME_USER, [BATCH_A, BATCH_B]);
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId(ROW_B));
    await waitFor(() => expect(screen.getByTestId('input-slipId')).toBeDisabled());
    fake.batches.splice(1, 1);
    await user.selectOptions(screen.getByTestId('display-date'), '2026-12-01');
    await waitFor(() => expect(screen.queryByTestId(ROW_B)).toBeNull());
    await waitFor(() => expect(screen.getByTestId(ROW_A)).toHaveAttribute('aria-selected', 'true'));
    expect(screen.getByTestId('input-weighTime')).toHaveValue('08:30');
  });

  it('削除できない失敗（in_use など）は、理由を出し、選択は残る', async () => {
    batchFake(ME_USER, [BATCH_A], undefined, {
      override: (c) =>
        c.method === 'DELETE' ? failBody(409, 'conflict', '削除できません。') : undefined,
    });
    const user = userEvent.setup();
    renderAt(PATH);
    await user.click(await screen.findByTestId(ROW_A));
    await waitFor(() => expect(screen.getByTestId('input-slipId')).toBeDisabled());
    await user.click(screen.getByTestId('action-delete'));
    await user.click(await screen.findByTestId('confirm-yes'));
    expect(await screen.findByTestId('status-error')).toHaveTextContent('削除できません。');
    expect(screen.getByTestId(ROW_A)).toHaveAttribute('aria-selected', 'true');
  });
});

describe('S-4: 1 つの欄の入力で、その行だけを調べ直す（NFR9.19）', () => {
  it('誤りを出している行の欄を 1 文字入力すると、行の検査が 1 回（その行だけ）。誤りのない行は調べ直さない', async () => {
    batchFake(ME_USER, []);
    const user = userEvent.setup();
    renderAt(PATH);
    await screen.findByTestId('list-empty');
    await user.click(screen.getByTestId('action-reset'));
    await fill(user, 'weighTime', '08:00');
    await fill(user, 'batchVolume', '1');
    await fill(user, 'line-1-settingValue', '123456');
    await fill(user, 'line-1-measuredValue', '1');
    await fill(user, 'line-3-settingValue', '5');
    await fill(user, 'line-3-measuredValue', '4');
    await user.click(screen.getByTestId('action-submit'));
    expect(await screen.findByTestId('field-error-line-1-settingValue')).toBeInTheDocument();
    const spy = vi.mocked(checkLine);
    spy.mockClear();
    await user.type(screen.getByTestId('input-line-3-settingValue'), '7');
    expect(spy).toHaveBeenCalledTimes(0);
    await user.type(screen.getByTestId('input-line-1-settingValue'), '8');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]?.[0].binNumber).toBe(1);
    expect(screen.getByTestId('field-error-line-1-settingValue')).toBeInTheDocument();
    await fill(user, 'line-1-settingValue', '12');
    await waitFor(() => expect(screen.queryByTestId('field-error-line-1-settingValue')).toBeNull());
  });
});
