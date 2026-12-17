import { vi } from 'vitest';
import { ME_ADMIN, ME_USER, failBody, mockFetch, okBody } from '../../u1/web/fetchMock.ts';
import type { MockReply } from '../../u1/web/fetchMock.ts';
import { renderAt, resetFetch } from '../../u3/web/support.tsx';

export { ME_ADMIN, ME_USER, failBody, okBody, renderAt, resetFetch };

// テストの値は、架空のものだけ（NFR5.5）。

export const GAP = String.fromCharCode(0x3000);

export interface Bin {
  binNumber: number;
  binSymbol: string;
  materialName: string;
  category: number;
  decimalPlaces: number;
}

/** 1 セメント（小数 0）・2 水（小数 1）・3 細骨材（小数 0。表面水率あり）。 */
export const BINS: Bin[] = [
  { binNumber: 1, binSymbol: 'C1', materialName: 'テスト材料1', category: 1, decimalPlaces: 0 },
  { binNumber: 2, binSymbol: 'W1', materialName: 'テスト材料2', category: 2, decimalPlaces: 1 },
  { binNumber: 3, binSymbol: 'S1', materialName: 'テスト材料3', category: 4, decimalPlaces: 0 },
];

export interface Line {
  binNumber: number;
  settingValue: string;
  measuredValue: string;
  surfaceWaterRate: string | null;
}

export interface Batch {
  shipDate: string;
  shipNo: number;
  branchNo: number;
  slipNo: number;
  batchNo: number;
  dailyBatchCount: number;
  weighTime: string;
  batchVolume: string;
  lines: Line[];
}

export const BATCH_A: Batch = {
  shipDate: '2026-12-01',
  shipNo: 1,
  branchNo: 1,
  slipNo: 1,
  batchNo: 1,
  dailyBatchCount: 1,
  weighTime: '08:30',
  batchVolume: '2.00',
  lines: [
    { binNumber: 1, settingValue: '100', measuredValue: '99', surfaceWaterRate: null },
    { binNumber: 3, settingValue: '300', measuredValue: '298', surfaceWaterRate: '3.5' },
  ],
};
export const BATCH_B: Batch = {
  ...BATCH_A,
  batchNo: 2,
  dailyBatchCount: 2,
  weighTime: '09:00',
  batchVolume: '3.50',
};
export const BATCH_C: Batch = { ...BATCH_A, shipDate: '2026-12-05' };

export interface SlipInfo {
  shipDate: string;
  shipNo: number;
  branchNo: number;
  slipNo: number;
}

export const SLIPS: SlipInfo[] = [
  { shipDate: '2026-12-01', shipNo: 1, branchNo: 1, slipNo: 1 },
  { shipDate: '2026-12-01', shipNo: 2, branchNo: 1, slipNo: 1 },
];

export interface Call {
  readonly method: string;
  readonly url: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- テストでは、送った本文を自由に読む
  readonly body: any;
}

export interface BatchFake {
  batches: Batch[];
  slips: SlipInfo[];
  readonly calls: Call[];
  callsTo(method: string, url: string | RegExp): Call[];
}

export type Override = (call: Call) => MockReply | undefined;

const TARGET = /^\/api\/batches\/([^/]+)\/(\d+)\/(\d+)\/(\d+)\/(\d+)$/;

function slipChoice(s: SlipInfo, batches: Batch[]) {
  const mine = batches.filter(
    (b) => b.shipDate === s.shipDate && b.shipNo === s.shipNo && b.slipNo === s.slipNo,
  );
  const next = Math.max(0, ...mine.map((b) => b.batchNo)) + 1;
  return {
    ...s,
    label: `${String(s.shipNo).padStart(3, '0')}-01${GAP}伝票No ${s.slipNo}${GAP}08:30${GAP}テスト現場`,
    mixNumber: 'M1',
    mixName: 'テスト配合',
    quantity: '4.00',
    nextBatchNo: next,
  };
}

function rowOf(b: Batch) {
  const { shipDate, shipNo, branchNo, slipNo, batchNo, dailyBatchCount, weighTime, batchVolume } =
    b;
  return {
    shipDate,
    shipNo,
    branchNo,
    slipNo,
    batchNo,
    dailyBatchCount,
    weighTime,
    batchVolume,
    vehicleNumber: 'テスト車1',
    mixNumber: 'M1',
    siteName: 'テスト現場',
  };
}

/** 動荷重の API の、状態を持つ偽のサーバー。 */
export function batchFake(
  me: unknown,
  batches: Batch[],
  slipList?: SlipInfo[],
  options: { override?: Override } = {},
): BatchFake {
  // 既定の伝票は、2026-12-01 の 2 件と、バッチがある伝票（別の日のバッチを足したとき、その日にも伝票がある）。
  const slips = slipList ?? [
    ...SLIPS,
    ...batches
      .filter((b) => b.shipDate !== '2026-12-01')
      .map(({ shipDate, shipNo, branchNo, slipNo }) => ({ shipDate, shipNo, branchNo, slipNo })),
  ];
  const fake: BatchFake = {
    batches,
    slips,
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
    if (method === 'GET' && url.startsWith('/api/batches') && !TARGET.test(url)) {
      const asked = url.includes('?shipDate=') ? url.split('?shipDate=')[1] : undefined;
      const day = asked ?? datesOf()[0] ?? '2026-12-11';
      const mine = fake.batches.filter((b) => b.shipDate === day);
      const daily = Math.max(0, ...mine.map((b) => b.dailyBatchCount)) + 1;
      return okBody({
        shipDate: day,
        dates: datesOf(),
        batches: mine.map(rowOf).sort((a, b) => a.weighTime.localeCompare(b.weighTime)),
        slips: fake.slips.filter((s) => s.shipDate === day).map((s) => slipChoice(s, fake.batches)),
        nextDailyBatchCount: daily,
        bins: BINS,
      });
    }
    if (method === 'POST' && url === '/api/batches') {
      fake.batches.push({ ...body });
      const { shipDate, shipNo, branchNo, slipNo, batchNo } = body;
      return okBody({ shipDate, shipNo, branchNo, slipNo, batchNo });
    }
    const target = TARGET.exec(url);
    if (target !== null) {
      const index = fake.batches.findIndex(
        (b) =>
          b.shipDate === target[1] &&
          String(b.shipNo) === target[2] &&
          String(b.branchNo) === target[3] &&
          String(b.slipNo) === target[4] &&
          String(b.batchNo) === target[5],
      );
      if (index < 0) return failBody(404, 'not_found', 'バッチがありません。');
      const current = fake.batches[index] as Batch;
      if (method === 'DELETE') {
        fake.batches.splice(index, 1);
        return okBody(null);
      }
      if (method === 'GET') {
        const { lines, ...batch } = current;
        return okBody({ batch, lines, bins: BINS });
      }
      const filled = (body.lines as Line[])
        .filter((l) => l.settingValue !== '')
        .map((l) => ({
          ...l,
          surfaceWaterRate: l.surfaceWaterRate === '' ? null : l.surfaceWaterRate,
        }));
      const updated: Batch = { ...current, ...body, lines: filled };
      fake.batches[index] = updated;
      return okBody(rowOf(updated));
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
