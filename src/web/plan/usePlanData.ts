import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Result } from '../../shared/result.ts';
import type { Contract, MixWithLines } from '../master/types.ts';
import type { ListState } from '../frame/ListStates.tsx';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import { listContracts, listMixes, listPlanDates, listPlans } from './api.ts';
import type { PlanListValue, PlanRow } from './types.ts';

export interface PlanData {
  readonly state: ListState;
  readonly rows: readonly PlanRow[];
  readonly errorMessage: string;
  /** 表示している出荷日。予定が 1 件もなければ null。 */
  readonly displayDate: string | null;
  /** 表示する出荷日の候補（予定がある日。新しい順）。 */
  readonly dates: readonly string[];
  readonly contracts: readonly Contract[];
  readonly mixes: readonly MixWithLines[];
  /**
   * 一覧を読む。日を省略すれば、サーバーが今日（なければ一番新しい日）を選ぶ（BR35.1）。
   * silent のときは「読み込み中」を出さない。読めた一覧（失敗なら null）を返す。
   */
  load(date?: string, silent?: boolean): Promise<PlanListValue | null>;
  reloadDates(): Promise<void>;
}

/** S-2 の読み出し: 一覧・日の候補・契約と配合の選択肢（W1）。 */
export function usePlanData(screen: MasterScreen): PlanData {
  const [state, setState] = useState<ListState>('loading');
  const [rows, setRows] = useState<readonly PlanRow[]>([]);
  const [errorMessage, setErrorMessage] = useState('');
  const [displayDate, setDisplayDate] = useState<string | null>(null);
  const [dates, setDates] = useState<readonly string[]>([]);
  const [contracts, setContracts] = useState<readonly Contract[]>([]);
  const [mixes, setMixes] = useState<readonly MixWithLines[]>([]);
  const latest = useRef(0);
  const { call } = screen;

  const applyList = useCallback((result: Result<PlanListValue>): PlanListValue | null => {
    if (result.ok && result.value !== null) {
      setRows(result.value.plans);
      setDisplayDate(result.value.shipDate);
      setState(result.value.plans.length === 0 ? 'empty' : 'ready');
      return result.value;
    }
    setErrorMessage(result.errors[0]?.message ?? '');
    setState('error');
    return null;
  }, []);

  const load = useCallback(
    async (date?: string, silent = false): Promise<PlanListValue | null> => {
      latest.current += 1;
      const mine = latest.current;
      if (!silent) setState('loading');
      const result = await call(listPlans(date));
      // 読み込みが重なったとき、古い結果で画面を上書きしない。
      return mine === latest.current ? applyList(result) : result.value;
    },
    [call, applyList],
  );

  const reloadDates = useCallback(async (): Promise<void> => {
    const result = await call(listPlanDates());
    if (result.ok && result.value !== null) setDates(result.value);
  }, [call]);

  const readAll = useEffectEvent(() =>
    Promise.all([
      call(listPlans()),
      call(listPlanDates()),
      call(listContracts()),
      call(listMixes()),
    ]),
  );

  // 画面を開いたとき（W1）: 一覧（今日、なければ一番新しい日）・日の候補・選択肢をまとめて読む。
  useEffect(() => {
    let cancelled = false;
    void readAll().then(([list, dateResult, contractResult, mixResult]) => {
      if (cancelled) return;
      applyList(list);
      if (dateResult.ok && dateResult.value !== null) setDates(dateResult.value);
      if (contractResult.ok && contractResult.value !== null) setContracts(contractResult.value);
      if (mixResult.ok && mixResult.value !== null) setMixes(mixResult.value);
    });
    return () => {
      cancelled = true;
    };
  }, [applyList]);

  return { state, rows, errorMessage, displayDate, dates, contracts, mixes, load, reloadDates };
}
