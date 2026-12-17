import { useCallback, useEffect, useRef, useState } from 'react';

export interface SubmitGuard {
  /** 処理中は true。登録ボタンの disabled に渡す。 */
  readonly pending: boolean;
  /** 処理中に呼ばれたときは、何もせず undefined を返す。終わったら（成功・失敗とも）有効に戻す。 */
  run<T>(action: () => Promise<T>): Promise<T | undefined>;
}

/** 登録ボタンを、処理中だけ押せなくする（C10 SubmitGuard。BR3.3）。 */
export function useSubmitGuard(): SubmitGuard {
  const [pending, setPending] = useState(false);
  // 再描画を待たずに、続けて押された分を止めるための印。
  const busy = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const run = useCallback(async <T>(action: () => Promise<T>): Promise<T | undefined> => {
    if (busy.current) return undefined;
    busy.current = true;
    setPending(true);
    try {
      return await action();
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }, []);

  return { pending, run };
}
