import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ConfirmDialog } from './ConfirmDialog.tsx';

export const LEAVE_WARNING_TITLE = '画面を移動しますか';
export const LEAVE_WARNING_MESSAGE =
  '入力の途中の内容は保存されていません。移動すると、入力した内容が失われます。';

export interface LeaveWarning {
  /**
   * 別の画面へ移る操作（「メニューへ」・「ログアウト」など）を、これに包んで呼ぶ。
   * 入力の途中でなければ、すぐ proceed を呼ぶ。入力の途中なら、確認を出し、「はい」のときだけ呼ぶ。
   */
  requestLeave(proceed: () => void): void;
  /** 確認の枠。画面の中に 1 か所、置く。 */
  readonly dialog: ReactNode;
}

/**
 * 入力の途中で、別の画面へ移るときの確認（C10 LeaveWarning）。既定の選択は「いいえ」（入力を守る側）。
 * 入力の途中（dirty）のあいだは、ブラウザのタブを閉じる・再読み込みするときの確認も有効にする。
 */
export function useLeaveWarning(dirty: boolean): LeaveWarning {
  const [pending, setPending] = useState<(() => void) | null>(null);

  useEffect(() => {
    if (!dirty) return undefined;
    const handler = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  const requestLeave = useCallback(
    (proceed: () => void) => {
      if (!dirty) {
        proceed();
        return;
      }
      setPending(() => proceed);
    },
    [dirty],
  );

  const dialog = (
    <ConfirmDialog
      open={pending !== null}
      title={LEAVE_WARNING_TITLE}
      message={LEAVE_WARNING_MESSAGE}
      defaultChoice="no"
      onConfirm={() => {
        const proceed = pending;
        setPending(null);
        proceed?.();
      }}
      onCancel={() => setPending(null)}
    />
  );

  return { requestLeave, dialog };
}
