import type { ReportPage, ReportRow, SlipSheet } from '../../shared/report.ts';
import { TITLE_CONTINUED, UNIT_WEIGHING_TITLE } from '../../shared/report.ts';

const HEADINGS = { material: '材料', unit: '単位', batch: 'ﾊﾞｯﾁ' } as const;

export interface UnitWeighingSheetProps {
  readonly sheet: SlipSheet;
  readonly page: ReportPage;
  readonly companyName: string;
  readonly formulaLines: readonly string[];
}

function HeaderBlock({ sheet }: { readonly sheet: SlipSheet }) {
  return (
    <div className="uw-header" data-testid="uw-header">
      {sheet.header.map((item) => (
        <div
          key={item.name}
          className="uw-header-item"
          style={{
            left: `${item.left * 100}%`,
            width: `${(item.right - item.left) * 100}%`,
            top: `${item.row * 25}%`,
          }}
        >
          <span className="uw-header-name">{item.name}</span>
          <span className="uw-header-value">{item.valueText}</span>
        </div>
      ))}
    </div>
  );
}

function RowView({ row }: { readonly row: ReportRow }) {
  return (
    <tr className={`uw-row uw-${row.kind}`} data-testid={`uw-row-${row.kind}`}>
      <th scope="row" className="uw-label">
        {row.label}
        {row.subLabel === '' ? null : <span className="uw-sublabel">{row.subLabel}</span>}
      </th>
      <td className="uw-unit">{row.unit}</td>
      <td className="uw-batch">{row.batchNo === null ? '' : row.batchNo}</td>
      {row.cells.map((cell, index) => (
        <td
          // 列の並びは変わらない（表示だけ）ので、列の位置を鍵にする。
          key={`${row.kind}-${index}`}
          className={`uw-cell${row.merged ? ' uw-merged' : ''}${
            row.failedCells.includes(index) ? ' uw-failed' : ''
          }`}
        >
          {cell}
          {row.failedCells.includes(index) ? <span className="sr-only">（不合格）</span> : null}
        </td>
      ))}
    </tr>
  );
}

function Formula({ lines }: { readonly lines: readonly string[] }) {
  return (
    <ul className="uw-formula" data-testid="uw-formula">
      {lines.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
}

/** 単位量計量印字記録の紙面 1 ページ（A4 縦）。表示するページの行だけを描く。 */
export function UnitWeighingSheet({
  sheet,
  page,
  companyName,
  formulaLines,
}: UnitWeighingSheetProps) {
  const rows = sheet.rows.slice(page.rowFrom, page.rowTo + 1);
  const title = `${UNIT_WEIGHING_TITLE}${page.pageInSlip >= 2 ? TITLE_CONTINUED : ''}`;
  return (
    <div className="uw-sheet" data-testid="uw-sheet">
      <div className="uw-top">
        <h2 className="uw-title" data-testid="uw-title">
          {title}
        </h2>
        <div className="uw-top-right">
          <span data-testid="uw-page-no">P. {page.pageNo}</span>
          <span className="uw-company">{companyName}</span>
        </div>
      </div>
      <HeaderBlock sheet={sheet} />
      {rows.length === 0 ? null : (
        <table className="uw-table" style={{ ['--row-scale' as string]: page.rowScale }}>
          <thead>
            <tr>
              <th scope="col">{HEADINGS.material}</th>
              <th scope="col">{HEADINGS.unit}</th>
              <th scope="col">{HEADINGS.batch}</th>
              {sheet.columns.map((c) => (
                <th key={c.binNumber} scope="col" className="uw-colhead">
                  <span>{c.columnName}</span>
                  <span className="uw-binsymbol">{c.binSymbol}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <RowView key={`${row.kind}-${page.rowFrom + index}`} row={row} />
            ))}
          </tbody>
        </table>
      )}
      {page.showFormula ? <Formula lines={formulaLines} /> : null}
    </div>
  );
}
