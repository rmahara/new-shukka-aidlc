import type { ReactNode } from 'react';
import { SUBMIT_MARK } from '../frame/enterMove.ts';

export interface ActionBarProps {
  /** 管理者でなければ、登録・削除などは押せない（BR10.1）。 */
  readonly isAdmin: boolean;
  /** 処理中は、登録を押せない（SubmitGuard）。 */
  readonly pending: boolean;
  readonly onSubmit: () => void;
  readonly onReset?: () => void;
  readonly onDelete?: () => void;
  /** 削除ボタンを押せるか（登録済みの行を選んでいるとき）。 */
  readonly canDelete?: boolean;
  readonly children?: ReactNode;
}

/** 登録・（反映）・新規入力に戻す・削除のボタン。一般の利用者には、押せない状態で出す。 */
export function ActionBar({
  isAdmin,
  pending,
  onSubmit,
  onReset,
  onDelete,
  canDelete = false,
  children,
}: ActionBarProps) {
  return (
    <div className="master-actions">
      {children}
      <button
        type="button"
        className="btn btn-primary"
        data-testid="action-submit"
        {...{ [SUBMIT_MARK]: true }}
        disabled={!isAdmin || pending}
        onClick={onSubmit}
      >
        登録
      </button>
      {onReset === undefined ? null : (
        <button type="button" className="btn" data-testid="action-reset" onClick={onReset}>
          新規入力に戻す
        </button>
      )}
      {onDelete === undefined ? null : (
        <button
          type="button"
          className="btn"
          data-testid="action-delete"
          disabled={!isAdmin || pending || !canDelete}
          onClick={onDelete}
        >
          削除
        </button>
      )}
      {isAdmin ? null : (
        <span className="master-readonly-note" data-testid="readonly-note">
          <span aria-hidden="true">ℹ</span> 一般の利用者は、見るだけです。
        </span>
      )}
    </div>
  );
}
