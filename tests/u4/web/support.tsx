import { vi } from 'vitest';
import { ME_ADMIN, ME_USER, failBody, mockFetch, okBody } from '../../u1/web/fetchMock.ts';
import type { MockReply } from '../../u1/web/fetchMock.ts';
import { CONTRACT_A, CONTRACT_B, MIX_A, renderAt, resetFetch } from '../../u3/web/support.tsx';

export { CONTRACT_A, CONTRACT_B, MIX_A, ME_ADMIN, ME_USER, failBody, okBody, renderAt, resetFetch };

// テストの値は、架空のものだけ（NFR5.4）。

export interface Row {
  shipDate: string;
  shipNo: number;
  branchNo: number;
  contractCode: string;
  mixNumber: string;
  plannedQuantity: string;
  startTime: string;
  remarks: string;
  contractorName: string;
  siteName: string;
  mixName: string;
}

export const ROW_A: Row = {
  shipDate: '2026-12-01',
  shipNo: 1,
  branchNo: 1,
  contractCode: 'C0001',
  mixNumber: 'M001',
  plannedQuantity: '12.50',
  startTime: '08:30',
  remarks: 'テスト備考',
  contractorName: 'テスト施工',
  siteName: 'テスト現場',
  mixName: 'テスト配合',
};
export const ROW_B: Row = {
  ...ROW_A,
  shipNo: 2,
  contractCode: 'C0002',
  plannedQuantity: '8.00',
  startTime: '10:00',
  remarks: '',
  siteName: 'テスト現場2',
};
export const ROW_C: Row = { ...ROW_A, shipDate: '2026-12-05', plannedQuantity: '3.25' };

export interface Call {
  readonly method: string;
  readonly url: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、送った本文を自由に読む
  readonly body: any;
}

export type Override = (call: Call) => MockReply | undefined;

export interface PlanFake {
  /** サーバー側の予定（テストが直接変える）。 */
  rows: Row[];
  readonly calls: Call[];
  callsTo(method: string, url: string | RegExp): Call[];
}

/**
 * 出荷予定の API の、状態を持つ偽のサーバー。fetch を差し替える。
 * override が値を返した呼び出しは、その応答を使う（失敗の応答など）。
 */
export function planFake(
  me: unknown,
  rows: Row[],
  options: { today?: string; override?: Override } = {},
): PlanFake {
  const fake: PlanFake = {
    rows,
    calls: [],
    callsTo: (method, url) =>
      fake.calls.filter(
        (c) => c.method === method && (typeof url === 'string' ? c.url === url : url.test(c.url)),
      ),
  };
  const sorted = () =>
    [...fake.rows].sort((a, b) => a.shipNo - b.shipNo || a.branchNo - b.branchNo);
  const datesOf = () => [...new Set(fake.rows.map((r) => r.shipDate))].sort().reverse();
  mockFetch((url, init) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    if (url === '/api/auth/me') return okBody(me);
    const call = { method, url, body };
    fake.calls.push(call);
    const forced = options.override?.(call);
    if (forced !== undefined) return forced;
    if (method === 'GET' && url === '/api/contracts') return okBody([CONTRACT_A, CONTRACT_B]);
    if (method === 'GET' && url === '/api/mixes') return okBody([MIX_A]);
    if (method === 'GET' && url === '/api/plans/dates') return okBody(datesOf());
    if (method === 'GET' && url.startsWith('/api/plans')) {
      const asked = url.includes('?shipDate=') ? url.split('?shipDate=')[1] : undefined;
      const dates = datesOf();
      const day = asked ?? (dates.includes(options.today ?? '') ? options.today : dates[0]) ?? null;
      return okBody({ shipDate: day, plans: sorted().filter((r) => r.shipDate === day) });
    }
    if (method === 'POST' && url === '/api/plans') {
      const key = { shipDate: body.shipDate, shipNo: 7, branchNo: 1 };
      fake.rows.push({
        ...ROW_A,
        ...body,
        ...key,
        plannedQuantity: body.plannedQuantity.includes('.')
          ? body.plannedQuantity
          : `${body.plannedQuantity}.00`,
      });
      return okBody(key);
    }
    const target = /^\/api\/plans\/([^/]+)\/(\d+)\/(\d+)$/.exec(url);
    if (target !== null) {
      const index = fake.rows.findIndex(
        (r) =>
          r.shipDate === target[1] &&
          String(r.shipNo) === target[2] &&
          String(r.branchNo) === target[3],
      );
      if (index < 0) return failBody(404, 'not_found', '予定がありません。');
      if (method === 'DELETE') {
        fake.rows.splice(index, 1);
        return okBody(null);
      }
      const updated = { ...fake.rows[index]!, ...body } as Row;
      fake.rows[index] = updated;
      return okBody(updated);
    }
    return failBody(404, 'not_found', '見つかりません');
  });
  return fake;
}

/** 画面の幅を差し替える（1024px 以上なら表、未満ならカード）。 */
export function stubWidth(wide: boolean): void {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: wide,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}
