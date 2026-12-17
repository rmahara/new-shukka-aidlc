import * as Dialog from '@radix-ui/react-dialog';
import { useRef } from 'react';

export type DefaultChoice = 'yes' | 'no';

export interface ConfirmDialogProps {
  readonly open: boolean;
  readonly title: string;
  readonly message: string;
  /** 確認の頭に出す警告（AC2.3.5 など）。 */
  readonly warning?: string;
  /** 登録は 'yes'、削除は 'no'（BR3.2）。呼び出す側が渡す。 */
  readonly defaultChoice: DefaultChoice;
  readonly onConfirm: () => void;
  /** 「いいえ」・Escape・外側の操作。 */
  readonly onCancel: () => void;
}

/**
 * 確認の枠（C10 ConfirmDialog）。見た目のない部品（Radix UI Dialog）＋自分の CSS。
 * フォーカスは枠の中に閉じ込められ、Escape で閉じる。開いたとき、既定の選択のボタンにフォーカスする。
 */
export function ConfirmDialog({
  open,
  title,
  message,
  warning,
  defaultChoice,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const yesRef = useRef<HTMLButtonElement>(null);
  const noRef = useRef<HTMLButtonElement>(null);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        if (!next) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog-content"
          data-testid="confirm-dialog"
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (defaultChoice === 'yes' ? yesRef : noRef).current?.focus();
          }}
        >
          <Dialog.Title className="dialog-title">{title}</Dialog.Title>
          {warning === undefined ? null : (
            <p className="dialog-warning" data-testid="confirm-warning">
              <span aria-hidden="true">▲</span> 警告: {warning}
            </p>
          )}
          <Dialog.Description className="dialog-message">{message}</Dialog.Description>
          <div className="dialog-actions">
            <button
              type="button"
              ref={yesRef}
              className="btn btn-primary"
              data-testid="confirm-yes"
              onClick={onConfirm}
            >
              はい
            </button>
            <button
              type="button"
              ref={noRef}
              className="btn"
              data-testid="confirm-no"
              onClick={onCancel}
            >
              いいえ
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
