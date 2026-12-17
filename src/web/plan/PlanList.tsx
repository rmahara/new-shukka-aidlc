import { useCallback, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { numbersText, rowId, sameKey } from './planChecks.ts';
import type { PlanKey, PlanRow } from './types.ts';

/** 幅 1024px 以上は表、それ未満（360px 以上）はカード（u1 の決まり。NFR3.7）。 */
const WIDE_QUERY = '(min-width: 1024px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const media = window.matchMedia(WIDE_QUERY);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

function isWide(): boolean {
  return typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY).matches : true;
}

export interface PlanListProps {
  readonly rows: readonly PlanRow[];
  readonly selected: PlanKey | null;
  readonly onSelect: (row: PlanRow) => void;
}

const SELECTED_MARK = (
  <>
    <span aria-hidden="true">●</span> 選択中
  </>
);

/** 状態は、色だけでなく、文字とアイコンで示す（NFR4.2）。 */
function StateCell({ on }: { readonly on: boolean }) {
  return on ? <span className="plan-state">{SELECTED_MARK}</span> : null;
}

function Table({ rows, selected, onSelect }: PlanListProps) {
  return (
    <table className="master-table" role="grid">
      <caption className="visually-hidden">出荷予定の一覧</caption>
      <thead>
        <tr>
          {[
            '状態',
            '出荷日',
            '出荷No',
            '枝番',
            '施工者',
            '現場',
            '配合',
            '予定数量',
            '開始',
            '備考',
          ].map((h) => (
            <th key={h} scope="col">
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const on = selected !== null && sameKey(selected, row);
          return (
            <tr
              key={rowId(row)}
              role="row"
              data-testid={`row-${rowId(row)}`}
              aria-selected={on}
              data-selected={on}
              onClick={() => onSelect(row)}
            >
              <td>
                <StateCell on={on} />
              </td>
              <td>{row.shipDate}</td>
              <td>{String(row.shipNo).padStart(3, '0')}</td>
              <td>{String(row.branchNo).padStart(2, '0')}</td>
              <td>{row.contractorName}</td>
              <td>{row.siteName}</td>
              <td>{row.mixName}</td>
              <td>{row.plannedQuantity}</td>
              <td>{row.startTime}</td>
              <td>{row.remarks}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Cards({ rows, selected, onSelect }: PlanListProps) {
  return (
    <ul className="plan-cards" aria-label="出荷予定の一覧">
      {rows.map((row) => {
        const on = selected !== null && sameKey(selected, row);
        return (
          <li
            key={rowId(row)}
            className="plan-card"
            data-testid={`row-${rowId(row)}`}
            aria-selected={on}
            data-selected={on}
            onClick={() => onSelect(row)}
          >
            <p className="plan-card-title">
              {row.shipDate} {numbersText(row)} <StateCell on={on} />
            </p>
            <p>
              {row.contractorName} {row.siteName}
            </p>
            <p>
              {row.mixName} {row.plannedQuantity} m³ {row.startTime} 開始
            </p>
            {row.remarks === '' ? null : <p>{row.remarks}</p>}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 一覧（出荷日・出荷No・枝番の順）。クリックと矢印キー（↑↓・Home・End）で行を選び、Enter で入力欄へ移る。
 * 選んだ行は呼び出し側が持つ（登録のあとに、その行を選んだ状態にするため）。
 */
export function PlanList(props: PlanListProps) {
  const wide = useSyncExternalStore(subscribe, isWide, () => true);
  const [focusRequest, setFocusRequest] = useState(0);
  const { rows, selected, onSelect } = props;

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (rows.length === 0) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        document.getElementById('f-plannedQuantity')?.focus();
        setFocusRequest((n) => n + 1);
        return;
      }
      const current = selected === null ? -1 : rows.findIndex((r) => sameKey(r, selected));
      const last = rows.length - 1;
      const target: Record<string, number> = {
        ArrowDown: current < 0 ? 0 : Math.min(current + 1, last),
        ArrowUp: current < 0 ? last : Math.max(current - 1, 0),
        Home: 0,
        End: last,
      };
      const next = target[event.key];
      const row = next === undefined ? undefined : rows[next];
      if (row === undefined) return;
      event.preventDefault();
      onSelect(row);
    },
    [rows, selected, onSelect],
  );

  return (
    <div
      className="master-table-wrap"
      tabIndex={0}
      role="group"
      aria-label="出荷予定の一覧（矢印キーで行を選べます。Enter で入力欄へ移ります）"
      data-testid="plan-list"
      data-view={wide ? 'table' : 'cards'}
      data-focus-requests={focusRequest}
      onKeyDown={onKeyDown}
    >
      {wide ? <Table {...props} /> : <Cards {...props} />}
    </div>
  );
}
