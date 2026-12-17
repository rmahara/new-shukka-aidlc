import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import { digitsToInt, isValidShipDate } from '../plan/index.ts';
import type { Today } from '../plan/index.ts';
import type { MasterReference } from '../master/index.ts';
import { slipNotFoundMessage } from './slipKey.ts';
import type { RangeBounds, SlipStore } from './slipStore.ts';
import type { PlanKey, Slip, SlipKey, SlipList, SlipListRow, SlipRange } from './types.ts';

const MIN_DATE = '0000-00-00';
const MAX_DATE = '9999-99-99';
const SHIP_NO_PATTERN = /^(\d{1,3})(?:-(\d{1,2})(?:-(\d{1,3}))?)?$/;
const INVALID_SHIP_NO_MESSAGE =
  '出荷No の範囲は 001・001-01・001-01-02 の形で指定してください（出荷No 1〜999、枝番 1〜99、伝票No 1〜999）。';
const INVALID_DATE_MESSAGE = '出荷日の範囲は yyyy-MM-dd の形で指定してください。';

type Triple = readonly [number, number, number];

/**
 * 範囲の端の文字を、(出荷No, 枝番, 伝票No) の組にする。足りない部分は、from なら最小、to なら最大。
 * 形が正しくない（範囲外を含む）ときは null。
 */
function parseShipNoBound(text: string, side: 'from' | 'to'): Triple | null {
  const match = SHIP_NO_PATTERN.exec(text);
  if (match === null) return null;
  const shipNo = digitsToInt(match[1] ?? '');
  const branchPart = match[2];
  const slipPart = match[3];
  const branchNo = branchPart === undefined ? null : digitsToInt(branchPart);
  const slipNo = slipPart === undefined ? null : digitsToInt(slipPart);
  if (shipNo === null || shipNo < 1 || shipNo > 999) return null;
  if (branchNo !== null && (branchNo < 1 || branchNo > 99)) return null;
  if (slipNo !== null && (slipNo < 1 || slipNo > 999)) return null;
  const fallback = side === 'from' ? ([1, 1] as const) : ([99, 999] as const);
  return [shipNo, branchNo ?? fallback[0], slipNo ?? fallback[1]];
}

function dateBound(value: string | undefined, fallback: string): string | null {
  if (value === undefined || value === '') return fallback;
  return isValidShipDate(value) ? value : null;
}

function shipNoBound(
  value: string | undefined,
  side: 'from' | 'to',
  fallback: Triple,
): Triple | null {
  if (value === undefined || value === '') return fallback;
  return parseShipNoBound(value.trim(), side);
}

function toBounds(range: SlipRange): RangeBounds | null {
  const fromDate = dateBound(range.fromDate, MIN_DATE);
  const toDate = dateBound(range.toDate, MAX_DATE);
  const from = shipNoBound(range.fromShipNo, 'from', [1, 1, 1]);
  const to = shipNoBound(range.toShipNo, 'to', [999, 99, 999]);
  if (fromDate === null || toDate === null) return null;
  if (from === null || to === null) return null;
  return { fromDate, toDate, from, to };
}

/**
 * 伝票の参照（C5・BR46.1）。読み出しだけで、何も変更しない。権限は確認しない（入口が確認する）。
 * u6・u7 から呼ばれる。まとめて読むので、伝票の件数が増えても、読む回数は増えない。
 */
export class SlipReference {
  readonly #store: SlipStore;
  readonly #master: MasterReference;
  readonly #today: Today;

  constructor(store: SlipStore, master: MasterReference, today: Today) {
    this.#store = store;
    this.#master = master;
    this.#today = today;
  }

  /** キーで 1 件。なければ not_found。 */
  getSlip(key: SlipKey): Result<Slip> {
    const slip = this.#store.get(key);
    if (slip === undefined) return fail('not_found', slipNotFoundMessage(key));
    return ok(slip);
  }

  /** 1 日の伝票（発時刻・出荷No・枝番・伝票No の順）。 */
  listSlipsByDate(shipDate: string): Result<Slip[]> {
    return ok(this.#store.listByDate(shipDate));
  }

  /** 伝票がある出荷日（新しい順）。 */
  listSlipDates(): Result<string[]> {
    return ok(this.#store.listDates());
  }

  /** 出荷日の範囲と出荷No の範囲（両端を含む。空欄可）。形が正しくなければ invalid_input。 */
  findSlips(range: SlipRange): Result<Slip[]> {
    const bounds = toBounds(range);
    if (bounds === null) {
      const datesOk =
        dateBound(range.fromDate, '') !== null && dateBound(range.toDate, '') !== null;
      return fail('invalid_input', datesOk ? INVALID_SHIP_NO_MESSAGE : INVALID_DATE_MESSAGE);
    }
    return ok(this.#store.find(bounds));
  }

  /** 1 つの予定の伝票（発時刻・伝票No の順）。見つからなくても空の一覧。 */
  listSlipsOfPlan(plan: PlanKey): Result<Slip[]> {
    return ok(this.#store.listByPlan(plan));
  }

  /**
   * 画面の一覧（S-3。BR44.1）。出荷日を指定しなければ、伝票がある一番新しい日、なければ今日。
   * 契約の施工者名・現場名・配合の呼び方を、u3 の C3 でまとめて足す（問い合わせは 5 回以内）。
   */
  listForScreen(requested?: string): Result<SlipList> {
    const shipDate = requested ?? this.#store.listDates()[0] ?? this.#today();
    const slips = this.#store.listByDate(shipDate);
    return ok({ shipDate, slips: this.#withNames(slips) });
  }

  #withNames(slips: readonly Slip[]): SlipListRow[] {
    if (slips.length === 0) return [];
    const mixNumbers = [...new Set(slips.map((s) => s.mixNumber))];
    const contractCodes = [...new Set(slips.map((s) => s.contractCode))];
    const found = this.#master.getMixesAndContracts(mixNumbers, contractCodes).value;
    const mixes = new Map((found?.mixes ?? []).map((m) => [m.mix.mixNumber.toLowerCase(), m.mix]));
    const contracts = new Map(
      (found?.contracts ?? []).map((c) => [c.contractCode.toLowerCase(), c]),
    );
    return slips.map((slip) => ({
      ...slip,
      contractorName: contracts.get(slip.contractCode.toLowerCase())?.contractorName ?? '',
      siteName: contracts.get(slip.contractCode.toLowerCase())?.siteName ?? '',
      mixName: mixes.get(slip.mixNumber.toLowerCase())?.mixName ?? '',
    }));
  }
}
