import { useMemo } from 'react';
import { ConfirmDialog } from '../frame/ConfirmDialog.tsx';
import { onEnterMoveKeyDown } from '../frame/enterMove.ts';
import { ListStates } from '../frame/ListStates.tsx';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import './master.css';
import { ActionBar } from './ActionBar.tsx';
import { listBins, listMixes } from './api.ts';
import { TextField } from './fields.tsx';
import { MasterTable } from './MasterTable.tsx';
import { MixLinesTable } from './MixLinesTable.tsx';
import type { MixHeaderForm } from './mixState.ts';
import type { Bin, MixWithLines } from './types.ts';
import { useMasterFrame, useMasterList, useMasterScreen } from './useMasterScreen.ts';
import type { MasterList } from './useMasterScreen.ts';
import { useMixEditor } from './useMixEditor.ts';
import type { MixEditor } from './useMixEditor.ts';

const HEADER_INPUTS: readonly [keyof MixHeaderForm, string, boolean][] = [
  ['mixNumber', '配合番号', true],
  ['mixName', '呼び方', true],
  ['volumeSurcharge', '容積割増', true],
  ['designStrength', '呼び強度', false],
  ['slump', 'スランプ', false],
  ['maxAggregateSize', '粗骨材の最大寸法', false],
  ['cementType', 'セメントの種類', false],
  ['fineAggregateRatio', '細骨材率', false],
  ['remarks', '備考', false],
];

function MixHeaderFields(props: { readonly editor: MixEditor; readonly isAdmin: boolean }) {
  const { editor, isAdmin } = props;
  return (
    <div className="master-fields">
      {HEADER_INPUTS.map(([field, label, required]) => (
        <TextField
          key={field}
          field={field}
          label={label}
          required={required}
          // 選んだ配合の配合番号は変えられない（BR10.4）。
          locked={!isAdmin || (field === 'mixNumber' && editor.state.selected !== null)}
          errors={editor.errors}
          value={editor.state.header[field]}
          onChange={(value) => editor.dispatch({ type: 'header', field, value })}
        />
      ))}
    </div>
  );
}

function confirmText(editor: MixEditor, lineCount: number): string {
  const { confirm, state } = editor;
  const number = state.header.mixNumber.trim();
  if (confirm?.kind === 'reflect') return confirm.message;
  if (confirm?.kind === 'delete') {
    return `配合番号 ${state.selected ?? ''} を削除します。ビン別の値（${lineCount} 件）も一緒に削除されます。よろしいですか？`;
  }
  return state.selected === null
    ? `配合番号 ${number} を追加します。よろしいですか？`
    : `配合番号 ${number} を更新します。よろしいですか？`;
}

const MIX_COLUMNS = [
  { header: '配合番号', render: (r: MixWithLines) => r.mix.mixNumber },
  { header: '呼び方', render: (r: MixWithLines) => r.mix.mixName },
  { header: '容積割増', render: (r: MixWithLines) => r.mix.volumeSurcharge },
];

function ReflectButton(props: { readonly editor: MixEditor; readonly isAdmin: boolean }) {
  return (
    <button
      type="button"
      className="btn"
      data-testid="action-reflect"
      disabled={!props.isAdmin || props.editor.guard.pending}
      onClick={() => void props.editor.reflect()}
    >
      配合表単位量に反映
    </button>
  );
}

/** 見出し・使用中のビンの表・ボタン。 */
function MixForm(props: {
  readonly editor: MixEditor;
  readonly isAdmin: boolean;
  readonly bins: MasterList<Bin>;
}) {
  const { editor, isAdmin, bins } = props;
  const inUse = useMemo(() => bins.rows.filter((b) => b.isInUse), [bins.rows]);
  const binsState = bins.state === 'ready' && inUse.length === 0 ? 'empty' : bins.state;
  return (
    <form
      className="master-form"
      noValidate
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={onEnterMoveKeyDown}
    >
      <MixHeaderFields editor={editor} isAdmin={isAdmin} />
      <ListStates
        state={binsState}
        errorMessage={bins.errorMessage}
        onReload={() => bins.reload()}
        emptyMessage="使用中のビンがありません。先に計量ビンマスタで登録してください。"
      >
        <MixLinesTable
          bins={inUse}
          lines={editor.state.lines}
          reflected={editor.state.reflected}
          locked={!isAdmin}
          errors={editor.errors}
          onChange={(binNumber, field, value) =>
            editor.dispatch({ type: 'line', binNumber, field, value })
          }
        />
      </ListStates>
      <ActionBar
        isAdmin={isAdmin}
        pending={editor.guard.pending}
        onSubmit={editor.requestSave}
        onReset={editor.reset}
        onDelete={editor.requestDelete}
        canDelete={editor.state.selected !== null}
      >
        <ReflectButton editor={editor} isAdmin={isAdmin} />
      </ActionBar>
    </form>
  );
}

/** S-6b 配合情報。 */
export default function MixesScreen() {
  const screen = useMasterScreen();
  const mixes = useMasterList(listMixes);
  const bins = useMasterList(listBins);
  const editor = useMixEditor(screen, mixes, bins.rows);
  const frame = useMasterFrame(editor.dirty);
  const lineCount =
    mixes.rows.find((m) => m.mix.mixNumber === editor.state.selected)?.lines.length ?? 0;

  return (
    <ScreenFrame title="配合情報" {...frame.frameProps} messages={screen.messages}>
      <MixForm editor={editor} isAdmin={screen.isAdmin} bins={bins} />
      <ListStates
        state={mixes.state}
        errorMessage={mixes.errorMessage}
        onReload={() => mixes.reload()}
        emptyMessage="配合を登録すると、ここに表示されます。"
      >
        <MasterTable<MixWithLines>
          key={editor.state.tableKey}
          caption="配合の一覧"
          rows={mixes.rows}
          rowKey={(r) => r.mix.mixNumber}
          onSelect={(mix) => editor.dispatch({ type: 'load', mix })}
          columns={MIX_COLUMNS}
        />
      </ListStates>
      <ConfirmDialog
        open={editor.confirm !== null}
        title="確認"
        message={confirmText(editor, lineCount)}
        defaultChoice={editor.confirm?.kind === 'delete' ? 'no' : 'yes'}
        onConfirm={() => void editor.confirmCurrent()}
        onCancel={editor.cancelConfirm}
      />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}
