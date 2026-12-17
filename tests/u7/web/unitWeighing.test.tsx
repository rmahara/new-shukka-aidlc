import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  CRITERIA,
  ME_ADMIN,
  ME_USER,
  UNIT_URL,
  failBody,
  fakeServer,
  okBody,
  renderAt,
  resetFetch,
  sampleReport,
} from './support.tsx';
import type { Routes } from './support.tsx';

// 画面の部品は、ルートごとの遅い読み込み。最初のテストで、読み込みの時間（計測付きの実行では長い）を待たせない。
beforeAll(async () => {
  await import('../../../src/web/report/UnitWeighingScreen.tsx');
}, 60000);

afterEach(() => {
  cleanup();
  resetFetch();
  vi.restoreAllMocks();
});

const PATH = '/reports/unit-weighing';

function routes(extra: Routes = {}): Routes {
  return {
    'GET /api/slips/dates': okBody(['2026-12-05', '2026-12-01']),
    'GET /api/settings/report-criteria': okBody(CRITERIA),
    'PUT /api/settings/report-criteria': okBody(CRITERIA),
    [`GET ${UNIT_URL}`]: okBody(sampleReport()),
    ...extra,
  };
}

async function open(me = ME_USER, extra: Routes = {}) {
  const server = fakeServer(me, routes(extra));
  renderAt(PATH);
  await screen.findByTestId('input-shipDateFrom');
  await waitFor(() => expect(screen.getByTestId('input-shipDateFrom')).toHaveValue('2026-12-01'));
  return { server, user: userEvent.setup() };
}

describe('S-5 初期値（BR61.4）', () => {
  it('出荷日は実績がある日の最小〜最大、基準は保存済みの値、印字は ON、出荷No は空', async () => {
    await open();
    expect(screen.getByTestId('input-shipDateTo')).toHaveValue('2026-12-05');
    expect(screen.getByTestId('input-cementThreshold')).toHaveValue('1.5');
    expect(screen.getByTestId('input-differenceDigits')).toHaveValue('1');
    expect(screen.getByTestId('input-printCriteria')).toBeChecked();
    expect(screen.getByTestId('input-shipNoFrom')).toHaveValue('');
  });

  it('一般の利用者は、基準・差の桁が見るだけ（readOnly）。管理者は入力できる', async () => {
    await open(ME_USER);
    expect(screen.getByTestId('input-cementThreshold')).toHaveAttribute('readonly');
    expect(screen.getByTestId('input-differenceDigits')).toHaveAttribute('readonly');
    cleanup();
    resetFetch();
    await open(ME_ADMIN);
    expect(screen.getByTestId('input-cementThreshold')).not.toHaveAttribute('readonly');
  });

  it('どちらの読み込みの失敗も、別々に知らせ、既定値で隠さない。再読み込みで読み直す', async () => {
    const server = fakeServer(
      ME_USER,
      routes({ 'GET /api/slips/dates': failBody(500, 'unexpected', 'x') }),
    );
    renderAt(PATH);
    const error = await screen.findByTestId('load-error');
    expect(error).toHaveTextContent('出荷日の初期値を読み込めませんでした');
    expect(error).not.toHaveTextContent('合否判定基準を読み込めませんでした');
    expect(screen.getByTestId('input-cementThreshold')).toHaveValue('1.5');
    expect(screen.getByTestId('input-shipDateFrom')).toHaveValue('');
    expect(server.callsTo('GET', '/api/settings/report-criteria')).toHaveLength(1);
    await userEvent.setup().click(screen.getByTestId('list-reload'));
    await waitFor(() =>
      expect(server.callsTo('GET', '/api/settings/report-criteria')).toHaveLength(2),
    );
  });
});

describe('S-5 プレビュー（BR61.3・BR66.1）', () => {
  it('管理者は、先に基準を保存してから、帳票を読む', async () => {
    const { server, user } = await open(ME_ADMIN);
    await user.click(screen.getByTestId('action-preview'));
    await screen.findByTestId('report-preview');
    const order = server.calls.map((c) => `${c.method} ${c.url.split('?')[0]}`);
    expect(order.slice(-2)).toEqual([
      'PUT /api/settings/report-criteria',
      'GET /api/reports/unit-weighing',
    ]);
    expect(server.callsTo('PUT', '/api/settings/report-criteria')[0]?.body).toEqual(CRITERIA);
  });

  it('管理者の保存が失敗したら、欄ごとに知らせ、帳票を読まない', async () => {
    const { server, user } = await open(ME_ADMIN, {
      'PUT /api/settings/report-criteria': {
        status: 400,
        body: {
          ok: false,
          value: null,
          errors: [
            {
              kind: 'invalid_input',
              field: 'waterThreshold',
              message: '水の基準が誤りです',
              details: {},
            },
          ],
          warnings: [],
        },
      },
    });
    await user.click(screen.getByTestId('action-preview'));
    expect(await screen.findByTestId('field-error-waterThreshold')).toHaveTextContent(
      '水の基準が誤りです',
    );
    expect(server.calls.some((c) => c.url.startsWith('/api/reports'))).toBe(false);
  });

  it('一般の利用者は、基準を保存しない。「印字する」を外すと printCriteria=false で読む（保存しない）', async () => {
    const url =
      '/api/reports/unit-weighing?shipDateFrom=2026-12-01&shipDateTo=2026-12-05&printCriteria=false';
    const { server, user } = await open(ME_USER, { [`GET ${url}`]: okBody(sampleReport()) });
    await user.click(screen.getByTestId('input-printCriteria'));
    await user.click(screen.getByTestId('action-preview'));
    await screen.findByTestId('report-preview');
    expect(server.callsTo('PUT', '/api/settings/report-criteria')).toHaveLength(0);
    expect(server.callsTo('GET', url)).toHaveLength(1);
  });

  it('欄の誤りは、サーバーを呼ばず、欄の下に出す（入力した内容は消さない）', async () => {
    const { server, user } = await open();
    const from = screen.getByTestId('input-shipDateFrom');
    await user.clear(from);
    await user.type(from, '2026-02-30');
    await user.click(screen.getByTestId('action-preview'));
    expect(await screen.findByTestId('field-error-shipDateFrom')).toHaveTextContent(
      '出荷日（開始）は yyyy-MM-dd の形（2000〜2099 年）で入力してください',
    );
    expect(from).toHaveValue('2026-02-30');
    expect(server.calls.some((c) => c.url.startsWith('/api/reports'))).toBe(false);
  });

  it('件数の上限の誤りは、出荷日の開始の欄の誤りとして出す', async () => {
    const message =
      '条件に合う出荷実績が 500 件を超えています。出荷日・出荷No の範囲を狭めてください。';
    const { user } = await open(ME_USER, {
      [`GET ${UNIT_URL}`]: {
        status: 400,
        body: {
          ok: false,
          value: null,
          errors: [{ kind: 'invalid_input', field: 'shipDateFrom', message, details: {} }],
          warnings: [],
        },
      },
    });
    await user.click(screen.getByTestId('action-preview'));
    expect(await screen.findByTestId('field-error-shipDateFrom')).toHaveTextContent(message);
  });

  it('0 件は、案内を出し、前のプレビューを閉じる。入力済みの内容は消さない', async () => {
    const { server, user } = await open();
    await user.click(screen.getByTestId('action-preview'));
    await screen.findByTestId('report-preview');
    const empty = sampleReport({ slips: [], slipCount: 0, pageCount: 0 });
    server.calls.length = 0;
    // 2 回目の応答を 0 件にする。
    resetFetch();
    fakeServer(ME_USER, routes({ [`GET ${UNIT_URL}`]: okBody(empty) }));
    await user.click(screen.getByTestId('action-preview'));
    expect(await screen.findByTestId('preview-empty')).toHaveTextContent(
      '条件に合う出荷実績がありません。',
    );
    expect(screen.queryByTestId('report-preview')).toBeNull();
    expect(screen.getByTestId('input-shipDateFrom')).toHaveValue('2026-12-01');
    expect(screen.getByTestId('action-print')).toBeDisabled();
  });

  it('失敗は、「帳票を作れませんでした」と原因と再試行。部分的な帳票は出さない', async () => {
    const { user } = await open(ME_USER, {
      [`GET ${UNIT_URL}`]: {
        status: 400,
        body: {
          ok: false,
          value: null,
          errors: [
            {
              kind: 'invalid_input',
              field: '',
              message: '出荷日 2026-12-01 の出荷No 001-01 の伝票No 1 の帳票を作れませんでした。',
              details: {},
            },
          ],
          warnings: [],
        },
      },
    });
    await user.click(screen.getByTestId('action-preview'));
    const failed = await screen.findByTestId('preview-failed');
    expect(failed).toHaveTextContent('帳票を作れませんでした');
    expect(failed).toHaveTextContent('出荷日 2026-12-01 の出荷No 001-01 の伝票No 1');
    expect(screen.queryByTestId('report-preview')).toBeNull();
    expect(screen.getByTestId('preview-retry')).toBeInTheDocument();
  });

  it('最後の入力欄の Enter は、「プレビュー」へ移る（送らない）', async () => {
    const { server, user } = await open(ME_USER);
    const last = screen.getByTestId('input-differenceDigits');
    // 一般の利用者は、基準・差の桁が readOnly なので、移るのは最後に入力できる欄（出荷No（終了））から。
    expect(last).toHaveAttribute('readonly');
    const noTo = screen.getByTestId('input-shipNoTo');
    noTo.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('input-printCriteria')).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('action-preview')).toHaveFocus();
    expect(server.calls.some((c) => c.url.startsWith('/api/reports'))).toBe(false);
  });
});

describe('S-5 表示（BR64.2）', () => {
  async function shown(extra: Parameters<typeof sampleReport>[0] = {}) {
    const ctx = await open(ME_USER, { [`GET ${UNIT_URL}`]: okBody(sampleReport(extra)) });
    await ctx.user.click(screen.getByTestId('action-preview'));
    await screen.findByTestId('report-preview');
    return ctx;
  }

  it('先頭の 1 ページだけを描く。「1 / 3」・先頭で「前へ」は押せない。会社名・P. n・計算式・タイトル', async () => {
    await shown();
    expect(screen.getAllByTestId('paper')).toHaveLength(1);
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('1 / 3');
    expect(screen.getByTestId('page-prev')).toBeDisabled();
    expect(screen.getByTestId('uw-title')).toHaveTextContent(/^単位量計量印字記録$/);
    expect(screen.getByTestId('uw-page-no')).toHaveTextContent('P. 1');
    expect(screen.getByText('テスト株式会社')).toBeInTheDocument();
    expect(screen.getByTestId('uw-formula')).toBeInTheDocument();
    expect(screen.getByTestId('uw-header')).toHaveTextContent('出荷日付');
    expect(screen.getByText('ﾊﾞｯﾁ')).toBeInTheDocument();
  });

  it('次へ・前へ。伝票の 2 ページ目は「（つづき）」。末尾で「次へ」は押せない', async () => {
    const { user } = await shown();
    await user.click(screen.getByTestId('page-next'));
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('2 / 3');
    expect(screen.getByTestId('uw-title')).toHaveTextContent('単位量計量印字記録（つづき）');
    expect(screen.getByTestId('uw-page-no')).toHaveTextContent('P. 2');
    expect(screen.queryByTestId('uw-formula')).toBeNull();
    await user.click(screen.getByTestId('page-next'));
    expect(screen.getByTestId('page-next')).toBeDisabled();
    await user.click(screen.getByTestId('page-prev'));
    expect(screen.getByTestId('page-indicator')).toHaveTextContent('2 / 3');
  });

  it('不合格は、文字（「不合格」）と太字の目印で示す', async () => {
    const { user } = await shown();
    await user.click(screen.getByTestId('page-next')); // 合否判定の行は、1 伝票目の 2 ページ目
    const cell = screen.getByText('不合格').closest('td');
    expect(cell).toHaveClass('uw-failed');
  });

  it('拡大率は、全体表示・50〜200%。紙面の縦横の比は変えない', async () => {
    const { user } = await shown();
    const options = within(screen.getByTestId('zoom-select')).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      '全体表示',
      '50%',
      '75%',
      '100%',
      '150%',
      '200%',
    ]);
    await user.selectOptions(screen.getByTestId('zoom-select'), '200');
    const paper = screen.getByTestId('paper');
    // A4 縦（209.5 : 296.5）の比は、拡大率で変わらない。jsdom は mm を px に換えるので、比で確かめる。
    expect(parseFloat(paper.style.width) / parseFloat(paper.style.height)).toBeCloseTo(
      209.5 / 296.5,
      3,
    );
    expect(paper.style.transform).toBe('scale(2)');
  });

  it('警告があれば、表示のあとに先頭の説明文と一緒に出す', async () => {
    await shown({
      warnings: [
        '出荷日 2026-12-01 の出荷No 001-01 の伝票No 1: ビン 8（細骨材）は細骨材の列（3 列）に入りきらないため、帳票に出していません。',
      ],
    });
    const box = screen.getByTestId('report-warnings');
    expect(box).toHaveTextContent('動荷重に値があるのに帳票に出していないビンがあります。');
    expect(box).toHaveTextContent('ビン 8（細骨材）');
  });

  it('300 ページを超えたら、印刷の準備に時間がかかる注記を出す', async () => {
    const big = sampleReport();
    const page = (n: number) => ({
      pageNo: n,
      pageInSlip: n === 1 ? 1 : 2,
      rowFrom: 0,
      rowTo: 0,
      rowScale: 1,
      showFormula: false,
    });
    const sheet = { ...big.slips[0]!, pages: Array.from({ length: 301 }, (_, i) => page(i + 1)) };
    await shown({ slips: [sheet], pageCount: 301 });
    expect(
      screen.getByText('ページ数が多いため、印刷の準備に時間がかかります。'),
    ).toBeInTheDocument();
  });

  it('印刷は、全ページを描いてから window.print を呼び、afterprint で 1 ページに戻す', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    const { user } = await shown();
    await user.click(screen.getByTestId('action-print'));
    await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
    expect(screen.getAllByTestId('paper')).toHaveLength(3);
    fireEvent(window, new Event('afterprint'));
    await waitFor(() => expect(screen.getAllByTestId('paper')).toHaveLength(1));
  });

  it('用紙の指定（A4 縦）は、この画面を開いているあいだだけ入る', async () => {
    const rule = '@page { size: A4 portrait; margin: 0 }';
    const has = () =>
      Array.from(document.querySelectorAll('style')).some((s) => s.textContent === rule);
    await open();
    expect(has()).toBe(true);
    cleanup();
    expect(has()).toBe(false);
  });
});
