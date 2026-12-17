import { ConfirmDialog } from '../frame/ConfirmDialog.tsx';
import type { ConfirmState } from './useMasterEditor.ts';

export interface EditorDialogsProps {
  readonly confirm: ConfirmState;
  /** 登録の確認の文（新規と修正で違う）。 */
  readonly saveMessage: string;
  readonly deleteMessage: string;
  readonly onSave: () => void;
  readonly onDelete: () => void;
  readonly onCancel: () => void;
}

/**
 * 登録・削除の確認。登録の既定は「はい」、削除の既定は「いいえ」（BR3.2）。
 * 警告つきの登録（小数桁を減らすとき）は、既定が「いいえ」になる（AC2.3.5）。
 */
export function EditorDialogs(props: EditorDialogsProps) {
  const { confirm } = props;
  const warning = confirm?.kind === 'save' ? confirm.warning : undefined;
  return (
    <>
      <ConfirmDialog
        open={confirm?.kind === 'save'}
        title="確認"
        message={props.saveMessage}
        {...(warning === undefined ? {} : { warning })}
        defaultChoice={warning === undefined ? 'yes' : 'no'}
        onConfirm={props.onSave}
        onCancel={props.onCancel}
      />
      <ConfirmDialog
        open={confirm?.kind === 'delete'}
        title="確認"
        message={props.deleteMessage}
        defaultChoice="no"
        onConfirm={props.onDelete}
        onCancel={props.onCancel}
      />
    </>
  );
}
