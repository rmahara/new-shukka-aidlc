import { useCallback, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { numbersText, rowId, sameKey } from './slipChecks.ts';
import type { SlipKey, SlipRow } from './types.ts';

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

export interface SlipListProps {
  readonly rows: readonly SlipRow[];
  readonly selected: SlipKey | null;
  readonly onSelect: (row: SlipRow) => void;
}

const SELECTED_MARK = (
  <>
    <span aria-hidden="true">●</span> 選択中
  </>
);

/** 状態は、色だけでなく、文字とアイコンで示す（NFR4.2）。 */
function StateCell({ on }: { readonly on: boolean }) {
  return on ? <span className="slip-state">{SELECTED_MARK}</span> : null;
}

const HEADERS = [
  '状態',
  '発時刻',
  '出荷No',
  '伝票No',
  '車番',
  '施工者',
  '現場',
  '配合',
  '製造量',
  '当日伝票累計台数',
];

function Table({ rows, selected, onSelect }: SlipListProps) {
  return (
    <table className="master-table" role="grid">
      <caption className="visually-hidden">出荷実績の一覧</caption>
      <thead>
        <tr>
          {HEADERS.map((h) => (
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
              <td>{row.departureTime}</td>
              <td>{numbersText(row)}</td>
              <td>{row.slipNo}</td>
              <td>{row.vehicleNumber}</td>
              <td>{row.contractorName}</td>
              <td>{row.siteName}</td>
              <td>{row.mixName}</td>
              <td>{row.quantity}</td>
              <td>{row.dailySlipCount}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Cards({ rows, selected, onSelect }: SlipListProps) {
  return (
    <ul className="slip-cards" aria-label="出荷実績の一覧">
      {rows.map((row) => {
        const on = selected !== null && sameKey(selected, row);
        return (
          <li
            key={rowId(row)}
            className="slip-card"
            data-testid={`row-${rowId(row)}`}
            aria-selected={on}
            data-selected={on}
            onClick={() => onSelect(row)}
          >
            <p className="slip-card-title">
              {row.departureTime} {numbersText(row)} 伝票No {row.slipNo} <StateCell on={on} />
            </p>
            <p>
              {row.contractorName} {row.siteName}
            </p>
            <p>
              {row.mixName} {row.quantity} m³ 車番 {row.vehicleNumber} 累計 {row.dailySlipCount}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 一覧（発時刻・出荷No・枝番・伝票No の順）。クリックと矢印キー（↑↓・Home・End）で行を選び、Enter で入力欄へ移る。
 * 選んだ行は呼び出し側が持つ（登録のあとに、その行を選んだ状態にするため）。
 */
export function SlipList(props: SlipListProps) {
  const wide = useSyncExternalStore(subscribe, isWide, () => true);
  const [focusRequest, setFocusRequest] = useState(0);
  const { rows, selected, onSelect } = props;

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (rows.length === 0) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        document.getElementById('f-vehicleNumber')?.focus();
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
      aria-label="出荷実績の一覧（矢印キーで行を選べます。Enter で入力欄へ移ります）"
      data-testid="slip-list"
      data-view={wide ? 'table' : 'cards'}
      data-focus-requests={focusRequest}
      onKeyDown={onKeyDown}
    >
      {wide ? <Table {...props} /> : <Cards {...props} />}
    </div>
  );
}
