import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { PAPERS } from './paper.ts';
import type { PaperKind, Zoom } from './paper.ts';

const PX_PER_MM = 96 / 25.4;
/** 全体表示で、枠の幅が分からないとき（測れない環境）の拡大率。 */
const FALLBACK_SCALE = 0.6;
const FIT_MARGIN_PX = 24;

function useFitScale(widthMm: number, enabled: boolean) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(FALLBACK_SCALE);
  useEffect(() => {
    const element = frame.current;
    if (!enabled || element === null) return undefined;
    const measure = () => {
      const available = element.clientWidth - FIT_MARGIN_PX;
      if (available > 0) setScale(Math.min(available / (widthMm * PX_PER_MM), 2));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [enabled, widthMm]);
  return { frame, scale };
}

export interface PaperPageProps {
  readonly kind: PaperKind;
  readonly zoom: Zoom;
  readonly testId: string;
  readonly children: ReactNode;
}

/** 紙面 1 枚。拡大率で大きさを変え、縦横の比は変えない。印刷では等倍（CSS の @media print）。 */
export function PaperPage({ kind, zoom, testId, children }: PaperPageProps) {
  const paper = PAPERS[kind];
  const { frame, scale: fitScale } = useFitScale(paper.widthMm, zoom === 'fit');
  const scale = zoom === 'fit' ? fitScale : zoom / 100;
  return (
    <div className="paper-frame" ref={frame} data-testid={`${testId}-frame`}>
      <div
        className="paper-scaler"
        style={{
          width: `${paper.widthMm * scale}mm`,
          height: `${paper.heightMm * scale}mm`,
        }}
      >
        <div
          className={`paper paper-${kind}`}
          data-testid={testId}
          data-zoom={String(zoom)}
          style={{
            width: `${paper.widthMm}mm`,
            height: `${paper.heightMm}mm`,
            transform: `scale(${scale})`,
          }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
