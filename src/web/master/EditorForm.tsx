import type { ReactNode } from 'react';
import { onEnterMoveKeyDown } from '../frame/enterMove.ts';
import { ActionBar } from './ActionBar.tsx';
import type { MasterEditor } from './useMasterEditor.ts';

export interface EditorFormProps {
  readonly isAdmin: boolean;
  readonly editor: Pick<
    MasterEditor<unknown>,
    'guard' | 'requestSave' | 'reset' | 'requestDelete' | 'selected'
  >;
  readonly children: ReactNode;
}

/** 入力欄の並びと、登録・新規入力に戻す・削除のボタン。Enter は、次の欄へ移るだけ（EnterNavigation）。 */
export function EditorForm({ isAdmin, editor, children }: EditorFormProps) {
  return (
    <form
      className="master-form"
      noValidate
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={onEnterMoveKeyDown}
    >
      {children}
      <ActionBar
        isAdmin={isAdmin}
        pending={editor.guard.pending}
        onSubmit={() => void editor.requestSave()}
        onReset={editor.reset}
        onDelete={editor.requestDelete}
        canDelete={editor.selected !== null}
      />
    </form>
  );
}
