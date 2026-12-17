import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Result } from '../../shared/result.ts';
import type { ListState } from '../frame/ListStates.tsx';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import { listBatches } from './api.ts';
import type { BatchListValue } from './types.ts';

export interface BatchData {
  readonly state: ListState;
  readonly list: BatchListValue | null;
  readonly errorMessage: string;
  /**
   * 一覧と、その日の伝票・ビンを読む。日を省略すれば、サーバーが伝票がある一番新しい日（なければ今日）を選ぶ。
   * silent のときは「読み込み中」を出さない。読めた一覧（失敗なら null）を返す。
   */
  load(date?: string, silent?: boolean): Promise<BatchListValue | null>;
}

/** S-4 の読み出し: 一覧・日の候補・その日の伝票・ビンを、1 回の呼び出しで読む。 */
export function useBatchData(screen: MasterScreen): BatchData {
  const [state, setState] = useState<ListState>('loading');
  const [list, setList] = useState<BatchListValue | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const latest = useRef(0);
  const { call } = screen;

  const apply = useCallback((result: Result<BatchListValue>): BatchListValue | null => {
    if (result.ok && result.value !== null) {
      setList(result.value);
      setState(result.value.batches.length === 0 ? 'empty' : 'ready');
      return result.value;
    }
    setErrorMessage(result.errors[0]?.message ?? '');
    setState('error');
    return null;
  }, []);

  const load = useCallback(
    async (date?: string, silent = false): Promise<BatchListValue | null> => {
      latest.current += 1;
      const mine = latest.current;
      if (!silent) setState('loading');
      const result = await call(listBatches(date));
      // 読み込みが重なったとき、古い結果で画面を上書きしない。
      if (mine !== latest.current) return result.value;
      return apply(result);
    },
    [call, apply],
  );

  const readFirst = useEffectEvent(() => call(listBatches()));

  useEffect(() => {
    let cancelled = false;
    void readFirst().then((result) => {
      if (!cancelled) apply(result);
    });
    return () => {
      cancelled = true;
    };
  }, [apply]);

  return { state, list, errorMessage, load };
}
