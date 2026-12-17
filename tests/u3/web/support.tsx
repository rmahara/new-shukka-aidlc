import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { vi } from 'vitest';
import { App } from '../../../src/web/App.tsx';
import { ME_ADMIN, ME_USER, failBody, mockFetch, okBody } from '../../u1/web/fetchMock.ts';
import type { MockReply } from '../../u1/web/fetchMock.ts';

export { ME_ADMIN, ME_USER, failBody, okBody };

export interface Call {
  readonly method: string;
  readonly url: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、送った本文を自由に読む
  readonly body: any;
}

export type RouteReply = MockReply | ((body: unknown) => MockReply | Promise<MockReply>);

/** 「メソッド URL」をキーにした応答の表。表にないものは、404 の not_found。 */
export type Routes = Record<string, RouteReply>;

export interface FakeServer {
  readonly calls: Call[];
  /** 指定したメソッドと URL の呼び出し。 */
  callsTo(method: string, url: string): Call[];
}

/** fetch を差し替え、API の呼び出しを記録する。me は、ログイン済みの利用者。 */
export function fakeServer(me: unknown, routes: Routes): FakeServer {
  const calls: Call[] = [];
  mockFetch((url, init) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    if (url === '/api/auth/me') return okBody(me);
    calls.push({ method, url, body });
    const reply = routes[`${method} ${url}`];
    if (reply === undefined) return failBody(404, 'not_found', '見つかりません');
    return typeof reply === 'function' ? reply(body) : reply;
  });
  return {
    calls,
    callsTo: (method, url) => calls.filter((c) => c.method === method && c.url === url),
  };
}

export function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

export function resetFetch(): void {
  vi.unstubAllGlobals();
}

// --- 架空のデータ ---

export const CONTRACT_A = {
  contractCode: 'C0001',
  contractorName: 'テスト施工',
  siteName: 'テスト現場',
  siteAddress: '',
  phone: '03-0000-0000',
  remarks: '',
};
export const CONTRACT_B = { ...CONTRACT_A, contractCode: 'C0002', siteName: 'テスト現場2' };

export const BIN_S1 = {
  binNumber: 1,
  category: 4,
  materialName: 'テスト細骨材A',
  binSymbol: 'S1',
  decimalPlaces: 0,
  isInUse: true,
};
export const BIN_S2 = { ...BIN_S1, binNumber: 2, materialName: 'テスト細骨材B', binSymbol: 'S2' };
export const BIN_G1 = {
  binNumber: 3,
  category: 5,
  materialName: 'テスト粗骨材',
  binSymbol: 'G1',
  decimalPlaces: 2,
  isInUse: true,
};
export const BIN_OFF = {
  binNumber: 4,
  category: 6,
  materialName: 'テスト混和剤',
  binSymbol: 'A1',
  decimalPlaces: 1,
  isInUse: false,
};

export const MIX_A = {
  mix: {
    mixNumber: 'M001',
    mixName: 'テスト配合',
    designStrength: 24,
    slump: 18,
    maxAggregateSize: 20,
    cementType: 'N',
    volumeSurcharge: '1.015',
    fineAggregateRatio: null,
    remarks: '',
  },
  lines: [
    { mixNumber: 'M001', binNumber: 1, ratio: '60', unitQuantity: '500', tableUnitQuantity: '500' },
    { mixNumber: 'M001', binNumber: 2, ratio: '40', unitQuantity: null, tableUnitQuantity: '333' },
  ],
};
