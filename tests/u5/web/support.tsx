import { vi } from 'vitest';
import { ME_ADMIN, ME_USER, failBody, mockFetch, okBody } from '../../u1/web/fetchMock.ts';
import type { MockReply } from '../../u1/web/fetchMock.ts';
import { renderAt, resetFetch } from '../../u3/web/support.tsx';

export { ME_ADMIN, ME_USER, failBody, okBody, renderAt, resetFetch };

// テストの値は、架空のものだけ（NFR5.4）。

export interface Slip {
  shipDate: string;
  shipNo: number;
  branchNo: number;
  slipNo: number;
  contractCode: string;
  mixNumber: string;
  dailySlipCount: number;
  vehicleNumber: string;
  quantity: string;
  departureTime: string;
  contractorName: string;
  siteName: string;
  mixName: string;
}

export interface Plan {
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

export const PLAN_1: Plan = {
  shipDate: '2026-12-01',
  shipNo: 1,
  branchNo: 1,
  contractCode: 'C0001',
  mixNumber: 'M001',
  plannedQuantity: '12.50',
  startTime: '08:30',
  remarks: '',
  contractorName: 'テスト施工',
  siteName: 'テスト現場',
  mixName: 'テスト配合',
};
export const PLAN_2: Plan = {
  ...PLAN_1,
  shipNo: 2,
  contractCode: 'C0002',
  siteName: 'テスト現場2',
};
export const PLAN_9: Plan = { ...PLAN_1, shipDate: '2026-12-09' };

export const SLIP_A: Slip = {
  shipDate: '2026-12-01',
  shipNo: 1,
  branchNo: 1,
  slipNo: 1,
  contractCode: 'C0001',
  mixNumber: 'M001',
  dailySlipCount: 1,
  vehicleNumber: 'TEST-01',
  quantity: '5.00',
  departureTime: '09:00',
  contractorName: 'テスト施工',
  siteName: 'テスト現場',
  mixName: 'テスト配合',
};
export const SLIP_B: Slip = {
  ...SLIP_A,
  slipNo: 2,
  dailySlipCount: 2,
  vehicleNumber: 'TEST-02',
  quantity: '6.50',
  departureTime: '10:00',
};
export const SLIP_C: Slip = { ...SLIP_A, shipDate: '2026-12-05', quantity: '3.25' };

const MINIMAL_DELIVERY_NOTE = {
  shipDate: '2026-12-01',
  shipNo: 1,
  branchNo: 1,
  slipNo: 1,
  noText: '1',
  deliveryDateText: '2026年12月1日',
  addressee: 'テスト施工 殿',
  companyFactoryName: '',
  siteName: 'テスト現場',
  vehicleNumber: 'TEST-01',
  departureTime: '09:00',
  volumeText: '5.00',
  cumulativeText: '5.00',
  concreteTypeSymbol: '',
  designStrengthText: '',
  slumpText: '',
  maxSizeText: '',
  cementTypeSymbol: '',
  mixTable: [],
  waterCementRatioText: '',
  waterBinderRatioText: '',
  fineAggregateRatioText: '',
  sludgeSolidRatioText: '',
  remarks: ['配合の種別: 標準配合', ''],
};

export interface Call {
  readonly method: string;
  readonly url: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、送った本文を自由に読む
  readonly body: any;
}

export interface SlipFake {
  slips: Slip[];
  plans: Plan[];
  readonly calls: Call[];
  callsTo(method: string, url: string | RegExp): Call[];
}

export type Override = (call: Call) => MockReply | undefined;

/** 出荷実績（と、予定の選択肢）の API の、状態を持つ偽のサーバー。 */
export function slipFake(
  me: unknown,
  slips: Slip[],
  plans: Plan[],
  options: { override?: Override } = {},
): SlipFake {
  const fake: SlipFake = {
    slips,
    plans,
    calls: [],
    callsTo: (method, url) =>
      fake.calls.filter(
        (c) => c.method === method && (typeof url === 'string' ? c.url === url : url.test(c.url)),
      ),
  };
  const datesOf = () => [...new Set(fake.slips.map((s) => s.shipDate))].sort().reverse();
  mockFetch((url, init) => {
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : undefined;
    if (url === '/api/auth/me') return okBody(me);
    fake.calls.push({ method, url, body });
    const forced = options.override?.({ method, url, body });
    if (forced !== undefined) return forced;
    if (method === 'GET' && url === '/api/slips/dates') return okBody(datesOf());
    if (method === 'GET' && url.startsWith('/api/slips')) {
      const asked = url.includes('?shipDate=') ? url.split('?shipDate=')[1] : undefined;
      const day = asked ?? datesOf()[0] ?? fake.plans[0]?.shipDate ?? '2026-12-11';
      return okBody({
        shipDate: day,
        slips: fake.slips
          .filter((s) => s.shipDate === day)
          .sort((a, b) => a.departureTime.localeCompare(b.departureTime)),
      });
    }
    if (method === 'GET' && url.startsWith('/api/reports/delivery-note/')) {
      // u7 の納入書（S-5a）。u5 のテストでは、移り先の画面が開くことだけを見るので、最小の中身を返す。
      return okBody(MINIMAL_DELIVERY_NOTE);
    }
    if (method === 'GET' && url.startsWith('/api/plans')) {
      const day = url.split('?shipDate=')[1];
      return okBody({ shipDate: day ?? null, plans: fake.plans.filter((p) => p.shipDate === day) });
    }
    if (method === 'POST' && url === '/api/slips') {
      const plan = fake.plans.find(
        (p) =>
          p.shipDate === body.shipDate && p.shipNo === body.shipNo && p.branchNo === body.branchNo,
      );
      const same = fake.slips.filter((s) => s.shipDate === body.shipDate);
      const created: Slip = {
        ...SLIP_A,
        ...body,
        contractCode: plan?.contractCode ?? 'C0001',
        slipNo: 7,
        dailySlipCount: same.length + 1,
        quantity: body.quantity.includes('.') ? body.quantity : `${body.quantity}.00`,
      };
      fake.slips.push(created);
      return okBody({
        shipDate: created.shipDate,
        shipNo: created.shipNo,
        branchNo: created.branchNo,
        slipNo: created.slipNo,
        dailySlipCount: created.dailySlipCount,
      });
    }
    const target = /^\/api\/slips\/([^/]+)\/(\d+)\/(\d+)\/(\d+)$/.exec(url);
    if (target !== null) {
      const index = fake.slips.findIndex(
        (s) =>
          s.shipDate === target[1] &&
          String(s.shipNo) === target[2] &&
          String(s.branchNo) === target[3] &&
          String(s.slipNo) === target[4],
      );
      if (index < 0) return failBody(404, 'not_found', '出荷実績がありません。');
      if (method === 'DELETE') {
        fake.slips.splice(index, 1);
        return okBody(null);
      }
      const updated = { ...fake.slips[index]!, ...body } as Slip;
      fake.slips[index] = updated;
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
