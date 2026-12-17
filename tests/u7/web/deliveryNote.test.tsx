import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, useNavigate } from 'react-router';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { App } from '../../../src/web/App.tsx';
import {
  NOTE_PATH,
  NOTE_URL,
  ME_USER,
  failBody,
  fakeServer,
  okBody,
  renderAt,
  resetFetch,
  sampleNote,
} from './support.tsx';

// 画面の部品は、ルートごとの遅い読み込み。最初のテストで、読み込みの時間（計測付きの実行では長い）を待たせない。
beforeAll(async () => {
  await import('../../../src/web/report/DeliveryNoteScreen.tsx');
}, 60000);

afterEach(() => {
  cleanup();
  resetFetch();
  vi.restoreAllMocks();
});

describe('S-5a 納入書（BR65・BR66.2）', () => {
  it('伝票のキーを検査して読み、A5 横・1 ページで表示する（ページ送りなし）', async () => {
    const server = fakeServer(ME_USER, { [`GET ${NOTE_URL}`]: okBody(sampleNote()) });
    renderAt(NOTE_PATH);
    expect(await screen.findByTestId('dn-sheet')).toBeInTheDocument();
    expect(server.callsTo('GET', NOTE_URL)).toHaveLength(1);
    expect(screen.getByTestId('dn-no')).toHaveTextContent('2');
    expect(screen.getByTestId('dn-date')).toHaveTextContent('2026年12月1日');
    expect(screen.getByTestId('dn-addressee')).toHaveTextContent('テスト施工 殿');
    expect(screen.getByTestId('dn-cumulative')).toHaveTextContent('7.50');
    expect(screen.getByTestId('dn-wc')).toHaveTextContent('53.3');
    expect(screen.getByTestId('dn-remarks')).toHaveTextContent('配合の種別: 標準配合');
    const paper = screen.getByTestId('paper');
    // 紙面の縦横の比（A5 横 209.5 : 147.5）。jsdom は mm を px に換えるので、比で確かめる。
    expect(paper.style.width.length).toBeGreaterThan(0);
    expect(parseFloat(paper.style.width) / parseFloat(paper.style.height)).toBeCloseTo(
      209.5 / 147.5,
      3,
    );
    expect(screen.queryByTestId('page-next')).toBeNull();
    expect(screen.getByTestId('action-print')).toBeEnabled();
  });

  it('用紙の指定（A5 横）は、この画面を開いているあいだだけ入る', async () => {
    fakeServer(ME_USER, { [`GET ${NOTE_URL}`]: okBody(sampleNote()) });
    renderAt(NOTE_PATH);
    await screen.findByTestId('dn-sheet');
    const rule = '@page { size: A5 landscape; margin: 0 }';
    const has = () =>
      Array.from(document.querySelectorAll('style')).some((s) => s.textContent === rule);
    expect(has()).toBe(true);
    cleanup();
    expect(has()).toBe(false);
  });

  it.each([
    ['4 つがそろわない', '/reports/delivery-note?shipDate=2026-12-01&shipNo=1&branchNo=1'],
    ['形が正しくない', '/reports/delivery-note?shipDate=2026-02-30&shipNo=1&branchNo=1&slipNo=2'],
    ['範囲外', '/reports/delivery-note?shipDate=2026-12-01&shipNo=0&branchNo=1&slipNo=2'],
    ['クエリがない', '/reports/delivery-note'],
  ])(
    '伝票が指定されていない（%s）: 案内と「出荷実績へ戻る」。サーバーは呼ばない。印刷は押せない',
    async (_n, path) => {
      const server = fakeServer(ME_USER, {});
      renderAt(path);
      expect(await screen.findByTestId('note-no-target')).toHaveTextContent(
        '納入書を出す伝票が指定されていません。出荷実績の画面で伝票を選んで「納入書」を押してください。',
      );
      expect(server.calls).toHaveLength(0);
      expect(screen.getByTestId('action-print')).toBeDisabled();
      expect(screen.getByTestId('action-back')).toBeInTheDocument();
    },
  );

  it('伝票がなければ、サーバーの文を出す（not_found）', async () => {
    const message =
      '出荷日 2026-12-01 の出荷No 001-01 の伝票No 2 がありません（ほかの利用者が削除したかもしれません）。';
    fakeServer(ME_USER, { [`GET ${NOTE_URL}`]: failBody(404, 'not_found', message) });
    renderAt(NOTE_PATH);
    expect(await screen.findByTestId('note-not-found')).toHaveTextContent(message);
    expect(screen.getByTestId('action-print')).toBeDisabled();
  });

  it('失敗は「納入書を作れませんでした」と再試行（もう一度読む）', async () => {
    let calls = 0;
    fakeServer(ME_USER, {
      [`GET ${NOTE_URL}`]: () => {
        calls += 1;
        return calls === 1 ? failBody(500, 'unexpected', '固定の文') : okBody(sampleNote());
      },
    });
    renderAt(NOTE_PATH);
    expect(await screen.findByTestId('note-failed')).toHaveTextContent('納入書を作れませんでした');
    await userEvent.setup().click(screen.getByTestId('note-retry'));
    expect(await screen.findByTestId('dn-sheet')).toBeInTheDocument();
    expect(calls).toBe(2);
  });

  it('伝票のキーが変わったら、前の納入書を出さず「作成中」に戻る', async () => {
    const OTHER_PATH = '/reports/delivery-note?shipDate=2026-12-01&shipNo=1&branchNo=1&slipNo=3';
    const OTHER_URL = '/api/reports/delivery-note/2026-12-01/1/1/3';
    let release: () => void = () => undefined;
    fakeServer(ME_USER, {
      [`GET ${NOTE_URL}`]: okBody(sampleNote()),
      // 2 つ目のキーの応答は、止めておく。
      [`GET ${OTHER_URL}`]: () =>
        new Promise((resolve) => {
          release = () => resolve(okBody(sampleNote()));
        }),
    });
    function Jump() {
      const navigate = useNavigate();
      return (
        <button type="button" data-testid="jump" onClick={() => void navigate(OTHER_PATH)}>
          jump
        </button>
      );
    }
    render(
      <MemoryRouter initialEntries={[NOTE_PATH]}>
        <App />
        <Jump />
      </MemoryRouter>,
    );
    expect(await screen.findByTestId('dn-sheet')).toBeInTheDocument();
    await userEvent.setup().click(screen.getByTestId('jump'));
    expect(await screen.findByTestId('note-creating')).toBeInTheDocument();
    expect(screen.queryByTestId('dn-sheet')).toBeNull();
    expect(screen.getByTestId('action-print')).toBeDisabled();
    release();
    expect(await screen.findByTestId('dn-sheet')).toBeInTheDocument();
  });

  it('「出荷実績へ戻る」で出荷実績（S-3）へ戻る', async () => {
    fakeServer(ME_USER, { [`GET ${NOTE_URL}`]: okBody(sampleNote()) });
    renderAt(NOTE_PATH);
    await screen.findByTestId('dn-sheet');
    await userEvent.setup().click(screen.getByTestId('action-back'));
    await waitFor(() => expect(screen.getByTestId('screen-title')).toHaveTextContent('出荷実績'));
  });

  it('印刷は、ブラウザの印刷を開く', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    fakeServer(ME_USER, { [`GET ${NOTE_URL}`]: okBody(sampleNote()) });
    renderAt(NOTE_PATH);
    await screen.findByTestId('dn-sheet');
    await userEvent.setup().click(screen.getByTestId('action-print'));
    expect(print).toHaveBeenCalledTimes(1);
  });
});
