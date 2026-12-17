import { useMemo, useState } from 'react';
import type { ReportPage, SlipSheet, UnitWeighingReport } from '../../shared/report.ts';
import { StatusMessage } from '../frame/StatusMessage.tsx';
import { PaperPage } from './PaperPage.tsx';
import { ZOOMS, zoomLabel } from './paper.ts';
import type { Zoom } from './paper.ts';
import { MANY_PAGES_NOTE, WARNING_INTRO } from './reportChecks.ts';
import { UnitWeighingSheet } from './UnitWeighingSheet.tsx';
import { MANY_PAGES } from './paper.ts';

interface PageRef {
  readonly sheet: SlipSheet;
  readonly page: ReportPage;
}

export function ZoomSelect({
  zoom,
  onChange,
}: {
  readonly zoom: Zoom;
  readonly onChange: (z: Zoom) => void;
}) {
  return (
    <div className="report-zoom">
      <label htmlFor="f-zoom">拡大率</label>
      <select
        id="f-zoom"
        data-testid="zoom-select"
        value={String(zoom)}
        onChange={(e) =>
          onChange(e.target.value === 'fit' ? 'fit' : (Number(e.target.value) as Zoom))
        }
      >
        {ZOOMS.map((z) => (
          <option key={String(z)} value={String(z)}>
            {zoomLabel(z)}
          </option>
        ))}
      </select>
    </div>
  );
}

export function WarningList({ warnings }: { readonly warnings: readonly string[] }) {
  if (warnings.length === 0) return null;
  return (
    <div className="report-warnings" data-testid="report-warnings">
      <StatusMessage kind="warning">{WARNING_INTRO}</StatusMessage>
      <ul>
        {warnings.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
    </div>
  );
}

export interface PreviewPaneProps {
  readonly report: UnitWeighingReport;
  /** 印刷のために、全ページを描く（BR64.2）。 */
  readonly printingAll: boolean;
}

/** S-5 のプレビュー。表示のあいだは、いまのページだけを描く。 */
export function PreviewPane({ report, printingAll }: PreviewPaneProps) {
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [index, setIndex] = useState(0);
  const pages = useMemo<readonly PageRef[]>(
    () => report.slips.flatMap((sheet) => sheet.pages.map((page) => ({ sheet, page }))),
    [report],
  );
  const total = pages.length;
  const current = Math.min(index, Math.max(total - 1, 0));
  const shown = printingAll ? pages : pages.slice(current, current + 1);
  return (
    <section className="report-preview" data-testid="report-preview">
      <div className="report-toolbar">
        <ZoomSelect zoom={zoom} onChange={setZoom} />
        <button
          type="button"
          className="btn"
          data-testid="page-prev"
          disabled={current <= 0}
          onClick={() => setIndex(current - 1)}
        >
          前へ
        </button>
        <span data-testid="page-indicator" aria-live="polite">
          {current + 1} / {total}
        </span>
        <button
          type="button"
          className="btn"
          data-testid="page-next"
          disabled={current >= total - 1}
          onClick={() => setIndex(current + 1)}
        >
          次へ
        </button>
      </div>
      {total > MANY_PAGES ? <StatusMessage kind="info">{MANY_PAGES_NOTE}</StatusMessage> : null}
      <WarningList warnings={report.warnings} />
      <div className="report-pages">
        {shown.map(({ sheet, page }) => (
          <PaperPage key={page.pageNo} kind="unitWeighing" zoom={zoom} testId="paper">
            <UnitWeighingSheet
              sheet={sheet}
              page={page}
              companyName={report.companyName}
              formulaLines={report.formulaLines}
            />
          </PaperPage>
        ))}
      </div>
    </section>
  );
}
