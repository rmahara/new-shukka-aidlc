import type { ReactNode } from 'react';

export type ListState = 'loading' | 'empty' | 'error' | 'ready';

export interface ListStatesProps {
  readonly state: ListState;
  /** 失敗の理由。 */
  readonly errorMessage?: string;
  readonly onReload?: () => void;
  readonly emptyMessage?: string;
  readonly children?: ReactNode;
}

/** 一覧の 3 つの状態（読み込み中・0 件・失敗）を別の表示にする（C10 ListStates。BR3.4）。 */
export function ListStates({
  state,
  errorMessage = '読み込みに失敗しました',
  onReload,
  emptyMessage = '登録すると、ここに表示されます。',
  children,
}: ListStatesProps) {
  if (state === 'loading') {
    return (
      <p className="list-state list-loading" role="status" data-testid="list-loading">
        <span aria-hidden="true">⏳</span> 読み込み中です…
      </p>
    );
  }
  if (state === 'empty') {
    return (
      <p className="list-state list-empty" role="status" data-testid="list-empty">
        <span aria-hidden="true">ℹ</span> データがありません。 {emptyMessage}
      </p>
    );
  }
  if (state === 'error') {
    return (
      <div className="list-state list-error" role="alert" data-testid="list-error">
        <p>
          <span aria-hidden="true">✖</span> エラー: {errorMessage}
        </p>
        <button type="button" className="btn" data-testid="list-reload" onClick={onReload}>
          再読み込み
        </button>
      </div>
    );
  }
  return <>{children}</>;
}
