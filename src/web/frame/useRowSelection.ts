import { useCallback, useState } from 'react';
import type { KeyboardEvent } from 'react';

export interface RowProps {
  readonly 'aria-selected': boolean;
  readonly 'data-selected': boolean;
  readonly onClick: () => void;
}

export interface RowSelection<T> {
  /** 選んでいる行の位置。選んでいないときは null。 */
  readonly selectedIndex: number | null;
  readonly selectedRow: T | undefined;
  select(index: number): void;
  /** 一覧を囲む要素の onKeyDown に付ける（↑↓・Home・End）。 */
  onKeyDown(event: KeyboardEvent<HTMLElement>): void;
  /** 各行に渡す（クリックでも選べる。選択の表示は aria-selected）。 */
  getRowProps(index: number): RowProps;
}

const FORM_CONTROLS = new Set(['INPUT', 'SELECT', 'TEXTAREA']);

/**
 * 一覧の行を、矢印キーで選ぶ（C10。BR3.11・AC7.2.2）。選んだ行が変わるたびに onSelect を呼ぶので、
 * 呼び出し側は、その行の内容を入力欄に出す（行と入力欄の対応は各画面が決める）。
 * 端では止まる（回り込まない）。入力欄の中のキーは扱わない。サーバーを呼ばず、同期で終わる。
 */
export function useRowSelection<T>(
  rows: readonly T[],
  onSelect?: (row: T, index: number) => void,
): RowSelection<T> {
  const [raw, setRaw] = useState<number | null>(null);
  // 一覧が短くなって範囲の外になったときは、選んでいないのと同じに扱う。
  const selectedIndex = raw !== null && raw < rows.length ? raw : null;

  const select = useCallback(
    (index: number) => {
      const row = rows[index];
      if (row === undefined) return;
      setRaw(index);
      if (index !== selectedIndex) onSelect?.(row, index);
    },
    [rows, onSelect, selectedIndex],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (rows.length === 0 || FORM_CONTROLS.has((event.target as HTMLElement).tagName)) return;
      const last = rows.length - 1;
      let next: number;
      switch (event.key) {
        case 'ArrowDown':
          next = selectedIndex === null ? 0 : Math.min(selectedIndex + 1, last);
          break;
        case 'ArrowUp':
          next = selectedIndex === null ? last : Math.max(selectedIndex - 1, 0);
          break;
        case 'Home':
          next = 0;
          break;
        case 'End':
          next = last;
          break;
        default:
          return;
      }
      event.preventDefault();
      select(next);
    },
    [rows, selectedIndex, select],
  );

  const getRowProps = (index: number): RowProps => ({
    'aria-selected': index === selectedIndex,
    'data-selected': index === selectedIndex,
    onClick: () => select(index),
  });

  return {
    selectedIndex,
    selectedRow: selectedIndex === null ? undefined : rows[selectedIndex],
    select,
    onKeyDown,
    getRowProps,
  };
}
