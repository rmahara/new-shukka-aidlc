import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Result } from '../../shared/result.ts';
import type { ListState } from '../frame/ListStates.tsx';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import type { PlanRow } from '../plan/types.ts';
import { listPlansOfDate, listSlipDates, listSlips } from './api.ts';
import type { SlipListValue, SlipRow } from './types.ts';

export interface SlipData {
  readonly state: ListState;
  readonly rows: readonly SlipRow[];
  readonly errorMessage: string;
  /** 表示している出荷日。読めるまでは null。 */
  readonly displayDate: string | null;
  /** 表示する出荷日の候補（伝票がある日。新しい順）。 */
  readonly dates: readonly string[];
  /** 表示している日の予定（予定の選択肢。u4）。 */
  readonly plans: readonly PlanRow[];
  /** 予定の選択肢を読み終えたか（その日に予定がないことを、読む前に出さないため）。 */
  readonly plansReady: boolean;
  /**
   * 一覧と、その日の予定を読む。日を省略すれば、サーバーが伝票がある一番新しい日（なければ今日）を選ぶ（BR44.1）。
   * silent のときは「読み込み中」を出さない。読めた一覧（失敗なら null）を返す。
   */
  load(date?: string, silent?: boolean): Promise<SlipListValue | null>;
  reloadDates(): Promise<void>;
}

/** S-3 の読み出し: 一覧・日の候補・その日の予定の選択肢（W1）。 */
export function useSlipData(screen: MasterScreen): SlipData {
  const [state, setState] = useState<ListState>('loading');
  const [rows, setRows] = useState<readonly SlipRow[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [displayDate, setDisplayDate] = useState<string | null>(null);
  const [dates, setDates] = useState<readonly string[]>([]);
  const [plans, setPlans] = useState<readonly PlanRow[]>([]);
  const [plansReady, setPlansReady] = useState(false);
  const latest = useRef(0);
  const { call } = screen;

  const applyList = useCallback((result: Result<SlipListValue>): SlipListValue | null => {
    if (result.ok && result.value !== null) {
      setRows(result.value.slips);
      setDisplayDate(result.value.shipDate);
      setState(result.value.slips.length === 0 ? 'empty' : 'ready');
      return result.value;
    }
    setErrorMessage(result.errors[0]?.message ?? '');
    setState('error');
    return null;
  }, []);

  const loadPlans = useCallback(
    async (date: string): Promise<void> => {
      const result = await call(listPlansOfDate(date));
      setPlans(result.ok && result.value !== null ? result.value.plans : []);
      setPlansReady(true);
    },
    [call],
  );

  const load = useCallback(
    async (date?: string, silent = false): Promise<SlipListValue | null> => {
      latest.current += 1;
      const mine = latest.current;
      if (!silent) setState('loading');
      const result = await call(listSlips(date));
      // 読み込みが重なったとき、古い結果で画面を上書きしない。
      if (mine !== latest.current) return result.value;
      const applied = applyList(result);
      if (applied !== null) await loadPlans(applied.shipDate);
      return applied;
    },
    [call, applyList, loadPlans],
  );

  const reloadDates = useCallback(async (): Promise<void> => {
    const result = await call(listSlipDates());
    if (result.ok && result.value !== null) setDates(result.value);
  }, [call]);

  const readAll = useEffectEvent(() => Promise.all([call(listSlips()), call(listSlipDates())]));

  // 画面を開いたとき（W1）: 一覧（伝票がある一番新しい日、なければ今日）・日の候補・その日の予定をまとめて読む。
  useEffect(() => {
    let cancelled = false;
    void readAll().then(async ([list, dateResult]) => {
      if (cancelled) return;
      const applied = applyList(list);
      if (dateResult.ok && dateResult.value !== null) setDates(dateResult.value);
      if (applied !== null) await loadPlans(applied.shipDate);
    });
    return () => {
      cancelled = true;
    };
  }, [applyList, loadPlans]);

  return { state, rows, errorMessage, displayDate, dates, plans, plansReady, load, reloadDates };
}
