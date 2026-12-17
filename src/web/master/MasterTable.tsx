import type { ReactNode } from 'react';
import { useRowSelection } from '../frame/useRowSelection.ts';

export interface Column<T> {
  readonly header: string;
  readonly render: (row: T) => ReactNode;
}

export interface MasterTableProps<T> {
  readonly caption: string;
  readonly rows: readonly T[];
  readonly columns: readonly Column<T>[];
  readonly rowKey: (row: T) => string;
  readonly onSelect: (row: T) => void;
}

/**
 * 一覧の表。クリックと矢印キー（↑↓・Home・End）で行を選ぶ（useRowSelection）。
 * 「新規入力に戻す」のあとは、呼び出し側が `key` を変えて、選択の表示を消す。
 * 横に長いときは、入れ物の中だけが横にスクロールする（NFR3.6）。
 */
export function MasterTable<T>({ caption, rows, columns, rowKey, onSelect }: MasterTableProps<T>) {
  const selection = useRowSelection(rows, (row) => onSelect(row));
  return (
    <div
      className="master-table-wrap"
      tabIndex={0}
      role="group"
      aria-label={`${caption}（矢印キーで行を選べます）`}
      data-testid="master-list"
      onKeyDown={selection.onKeyDown}
    >
      <table className="master-table" role="grid">
        <caption className="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.header} scope="col">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={rowKey(row)}
              role="row"
              data-testid={`row-${rowKey(row)}`}
              {...selection.getRowProps(index)}
            >
              {columns.map((c) => (
                <td key={c.header}>{c.render(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
