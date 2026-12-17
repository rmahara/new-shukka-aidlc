import { useCallback, useState, useSyncExternalStore } from 'react';
import type { KeyboardEvent } from 'react';
import { numbersText, rowId, sameKey } from './batchLines.ts';
import type { BatchKey, BatchRow } from './types.ts';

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

export interface BatchListProps {
  readonly rows: readonly BatchRow[];
  readonly selected: BatchKey | null;
  readonly onSelect: (row: BatchRow) => void;
}

/** 状態は、色だけでなく、文字とアイコンで示す（NFR4.2）。 */
function StateCell({ on }: { readonly on: boolean }) {
  return on ? (
    <span className="batch-state">
      <span aria-hidden="true">●</span> 選択中
    </span>
  ) : null;
}

const HEADERS = [
  '状態',
  '計量時刻',
  '当日累計バッチ数',
  '出荷No',
  '伝票No',
  'バッチ数',
  '車番',
  '配合',
  '現場',
  '練量',
];

function Table({ rows, selected, onSelect }: BatchListProps) {
  return (
    <table className="master-table" role="grid">
      <caption className="visually-hidden">動荷重の一覧</caption>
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
              <td>{row.weighTime}</td>
              <td>{row.dailyBatchCount}</td>
              <td>{numbersText(row)}</td>
              <td>{row.slipNo}</td>
              <td>{row.batchNo}</td>
              <td>{row.vehicleNumber}</td>
              <td>{row.mixNumber}</td>
              <td>{row.siteName}</td>
              <td>{row.batchVolume}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function Cards({ rows, selected, onSelect }: BatchListProps) {
  return (
    <ul className="batch-cards" aria-label="動荷重の一覧">
      {rows.map((row) => {
        const on = selected !== null && sameKey(selected, row);
        return (
          <li
            key={rowId(row)}
            className="batch-card"
            data-testid={`row-${rowId(row)}`}
            aria-selected={on}
            data-selected={on}
            onClick={() => onSelect(row)}
          >
            <p className="batch-card-title">
              {row.weighTime} 累計 {row.dailyBatchCount} <StateCell on={on} />
            </p>
            <p>
              {numbersText(row)} 伝票No {row.slipNo} バッチ数 {row.batchNo} 車番 {row.vehicleNumber}
            </p>
            <p>
              {row.mixNumber} {row.siteName} {row.batchVolume} m³
            </p>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * 一覧（計量時刻・当日累計バッチ数の順）。クリックと矢印キー（↑↓・Home・End）で行を選び、Enter で入力欄へ移る。
 * 選んだ行は呼び出し側が持つ。
 */
export function BatchList(props: BatchListProps) {
  const wide = useSyncExternalStore(subscribe, isWide, () => true);
  const [focusRequest, setFocusRequest] = useState(0);
  const { rows, selected, onSelect } = props;

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (rows.length === 0) return;
      if (event.key === 'Enter') {
        event.preventDefault();
        document.getElementById('f-dailyBatchCount')?.focus();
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
      aria-label="動荷重の一覧（矢印キーで行を選べます。Enter で入力欄へ移ります）"
      data-testid="batch-list"
      data-view={wide ? 'table' : 'cards'}
      data-focus-requests={focusRequest}
      onKeyDown={onKeyDown}
    >
      {wide ? <Table {...props} /> : <Cards {...props} />}
    </div>
  );
}
