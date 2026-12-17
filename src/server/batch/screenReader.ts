import { fail, ok } from '../../shared/result.ts';
import type { Result } from '../../shared/result.ts';
import type { MasterReference } from '../master/index.ts';
import { formatNumbers } from '../plan/index.ts';
import type { Today } from '../plan/index.ts';
import type { Slip, SlipReference } from '../slip/index.ts';
import { batchNotFoundMessage } from './batchKey.ts';
import type { BatchStore } from './batchStore.ts';
import { valueOrThrow } from './readValue.ts';
import { toBinInfo } from './lineContext.ts';
import type { LineStore } from './lineStore.ts';
import { MAX_BATCH_NO, MAX_DAILY_BATCH_COUNT } from './types.ts';

/** 伝票の選択肢の文で、項目の間に入る全角の空白。 */
const GAP = String.fromCharCode(0x3000);
import type {
  Batch,
  BatchDetail,
  BatchKey,
  BatchListRow,
  BatchScreenList,
  SlipChoice,
} from './types.ts';

interface Names {
  readonly mixes: ReadonlyMap<string, string>;
  readonly sites: ReadonlyMap<string, string>;
}

/** 最大 + 1。上限を超えるときは null（利用者が、使っていない番号を入れる。BR51.1・BR51.2）。 */
function nextOf(
  batches: readonly Batch[],
  pick: (b: Batch) => number,
  limit: number,
): number | null {
  const next = batches.reduce((max, b) => Math.max(max, pick(b)), 0) + 1;
  return next > limit ? null : next;
}

/**
 * 画面の読み出し（S-4。BR54.1・BR54.2）。読み出しだけで、何も変更しない。
 * u5 の C5 と u3 の C3 で材料を足し、初期値は、読み出した 1 日のバッチから、メモリの上で求める。
 * バッチ・明細・伝票・契約・配合を、それぞれ 1 回で読む（N+1 にしない。NFR9.16）。
 */
export class BatchScreenReader {
  readonly #batches: BatchStore;
  readonly #lines: LineStore;
  readonly #slips: SlipReference;
  readonly #master: MasterReference;
  readonly #today: Today;

  constructor(
    batches: BatchStore,
    lines: LineStore,
    slips: SlipReference,
    master: MasterReference,
    today: Today,
  ) {
    this.#batches = batches;
    this.#lines = lines;
    this.#slips = slips;
    this.#master = master;
    this.#today = today;
  }

  /** 画面の一覧。出荷日を指定しなければ、伝票がある一番新しい日、なければ今日（問い合わせは 7 回以内）。 */
  listForScreen(requested?: string): Result<BatchScreenList> {
    const dates = valueOrThrow(this.#slips.listSlipDates(), '出荷日の候補');
    const shipDate = requested ?? dates[0] ?? this.#today();
    const batches = this.#batches.listByDate(shipDate);
    const slips = valueOrThrow(this.#slips.listSlipsByDate(shipDate), '伝票の一覧');
    const names = this.#namesOf(slips);
    const bins = valueOrThrow(this.#master.listBins(true), '計量ビンのマスタ').map(toBinInfo);
    return ok({
      shipDate,
      dates,
      batches: batches.map((batch) => this.#rowOf(batch, slips, names)),
      slips: slips.map((slip) => this.#choiceOf(slip, batches, names)),
      nextDailyBatchCount: nextOf(batches, (b) => b.dailyBatchCount, MAX_DAILY_BATCH_COUNT),
      bins,
    });
  }

  /** バッチ 1 件。明細と、行になるビン（使用中 + 登録済み。ビン番号順）。問い合わせは 4 回以内。 */
  getBatch(key: BatchKey): Result<BatchDetail> {
    const batch = this.#batches.get(key);
    if (batch === undefined) return fail('not_found', batchNotFoundMessage(key));
    const lines = this.#lines.listByBatch(key);
    const registered = new Set(lines.map((line) => line.binNumber));
    const bins = valueOrThrow(this.#master.listBins(false), '計量ビンのマスタ')
      .filter((bin) => bin.isInUse || registered.has(bin.binNumber))
      .map(toBinInfo);
    return ok({ batch, lines, bins });
  }

  #namesOf(slips: readonly Slip[]): Names {
    if (slips.length === 0) return { mixes: new Map(), sites: new Map() };
    const mixNumbers = [...new Set(slips.map((s) => s.mixNumber))];
    const contractCodes = [...new Set(slips.map((s) => s.contractCode))];
    const found = valueOrThrow(
      this.#master.getMixesAndContracts(mixNumbers, contractCodes),
      '配合・契約',
    );
    return {
      mixes: new Map(found.mixes.map((m) => [m.mix.mixNumber.toLowerCase(), m.mix.mixName])),
      sites: new Map(found.contracts.map((c) => [c.contractCode.toLowerCase(), c.siteName])),
    };
  }

  #rowOf(batch: Batch, slips: readonly Slip[], names: Names): BatchListRow {
    const slip = slips.find(
      (s) =>
        s.shipNo === batch.shipNo && s.branchNo === batch.branchNo && s.slipNo === batch.slipNo,
    );
    return {
      ...batch,
      vehicleNumber: slip?.vehicleNumber ?? '',
      mixNumber: slip?.mixNumber ?? '',
      siteName: names.sites.get((slip?.contractCode ?? '').toLowerCase()) ?? '',
    };
  }

  #choiceOf(slip: Slip, batches: readonly Batch[], names: Names): SlipChoice {
    const siteName = names.sites.get(slip.contractCode.toLowerCase()) ?? '';
    const own = batches.filter(
      (b) => b.shipNo === slip.shipNo && b.branchNo === slip.branchNo && b.slipNo === slip.slipNo,
    );
    return {
      shipDate: slip.shipDate,
      shipNo: slip.shipNo,
      branchNo: slip.branchNo,
      slipNo: slip.slipNo,
      label: [
        formatNumbers(slip.shipNo, slip.branchNo),
        `伝票No ${slip.slipNo}`,
        slip.departureTime,
        siteName,
      ].join(GAP),
      mixNumber: slip.mixNumber,
      mixName: names.mixes.get(slip.mixNumber.toLowerCase()) ?? '',
      quantity: slip.quantity,
      nextBatchNo: nextOf(own, (b) => b.batchNo, MAX_BATCH_NO),
    };
  }
}
