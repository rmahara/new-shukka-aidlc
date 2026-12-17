import { dataError } from '../common/errors.ts';

// u7 の上限（伝票 500・バッチ 2000・全ページ 1000）を超えるときの、範囲の分け方（N5）。
// まず出荷日の範囲を半分に分け、1 日だけになっても超えるときは、出荷No（1〜999）の範囲を半分に分ける。
// 出荷No 1 つでも超える（1 つの出荷Noに伝票が上限より多い）ことは、u3〜u6 の規則では起こらない想定外として止める。

export interface FetchRange {
  readonly dateFrom: string;
  readonly dateTo: string;
  /** 3 桁の出荷No（`001`）。日付の分割だけのときは省く。 */
  readonly shipNoFrom?: string;
  readonly shipNoTo?: string;
}

export type FetchOutcome<T> =
  { readonly kind: 'ok'; readonly items: readonly T[] } | { readonly kind: 'too-many' };

export type RangeFetcher<T> = (range: FetchRange) => Promise<FetchOutcome<T>>;

const MIN_SHIP_NO = 1;
const MAX_SHIP_NO = 999;

function three(n: number): string {
  return String(n).padStart(3, '0');
}

async function byShipNo<T>(
  fetcher: RangeFetcher<T>,
  date: string,
  lo: number,
  hi: number,
): Promise<T[]> {
  const outcome = await fetcher({
    dateFrom: date,
    dateTo: date,
    shipNoFrom: three(lo),
    shipNoTo: three(hi),
  });
  if (outcome.kind === 'ok') return [...outcome.items];
  if (lo === hi) throw dataError([{ table: 'slips', column: 'ship_no', reason: 'range' }]);
  const mid = Math.floor((lo + hi) / 2);
  const left = await byShipNo(fetcher, date, lo, mid);
  const right = await byShipNo(fetcher, date, mid + 1, hi);
  return [...left, ...right];
}

async function byDates<T>(
  fetcher: RangeFetcher<T>,
  dates: readonly string[],
  lo: number,
  hi: number,
): Promise<T[]> {
  const from = dates[lo];
  const to = dates[hi];
  if (from === undefined || to === undefined) return [];
  const outcome = await fetcher({ dateFrom: from, dateTo: to });
  if (outcome.kind === 'ok') return [...outcome.items];
  if (lo === hi) return byShipNo(fetcher, from, MIN_SHIP_NO, MAX_SHIP_NO);
  const mid = Math.floor((lo + hi) / 2);
  const left = await byDates(fetcher, dates, lo, mid);
  const right = await byDates(fetcher, dates, mid + 1, hi);
  return [...left, ...right];
}

/** 出荷日の一覧（小さい順・重複なし）の全体を、上限に収まる範囲に分けて取る。 */
export function collectByRanges<T>(
  dates: readonly string[],
  fetcher: RangeFetcher<T>,
): Promise<T[]> {
  return byDates(fetcher, dates, 0, dates.length - 1);
}
