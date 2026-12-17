import { useCallback, useEffect, useState } from 'react';

/**
 * 印刷では、全ページを描いてから、ブラウザの印刷を開く（BR64.2）。表示のあいだは 1 ページだけ描く（NFR9.21）。
 * 印刷が終わったとき（afterprint）と、画面を離れたときは、1 ページの表示に戻す。
 */
export function usePrintAll(): { readonly printingAll: boolean; readonly print: () => void } {
  const [printingAll, setPrintingAll] = useState(false);

  const print = useCallback(() => setPrintingAll(true), []);

  useEffect(() => {
    if (!printingAll) return undefined;
    const reset = () => setPrintingAll(false);
    window.addEventListener('afterprint', reset);
    // 全ページを描いたあとで、印刷を開く。
    const timer = window.setTimeout(() => window.print(), 0);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('afterprint', reset);
    };
  }, [printingAll]);

  useEffect(
    () => () => {
      setPrintingAll(false);
    },
    [],
  );

  return { printingAll, print };
}
