import { ConfirmDialog } from '../frame/ConfirmDialog.tsx';
import { ListStates } from '../frame/ListStates.tsx';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import { onEnterMoveKeyDown, SUBMIT_MARK } from '../frame/enterMove.ts';
import '../master/master.css';
import { useMasterFrame, useMasterScreen } from '../master/useMasterScreen.ts';
import { DisplayDateInput } from '../slip/DisplayDateInput.tsx';
import type { SlipChoice } from './types.ts';
import { BatchFields } from './BatchFields.tsx';
import { BatchLinesTable } from './BatchLinesTable.tsx';
import { BatchList } from './BatchList.tsx';
import './batch.css';
import { NO_BATCH_MESSAGE } from './batchChecks.ts';
import { deleteText, saveText } from './batchLines.ts';
import { useBatchData } from './useBatchData.ts';
import type { BatchData } from './useBatchData.ts';
import { useBatchEditor } from './useBatchEditor.ts';
import type { BatchEditor } from './useBatchEditor.ts';

function DateSelect({ data, editor }: { readonly data: BatchData; readonly editor: BatchEditor }) {
  const shipDate = data.list?.shipDate ?? null;
  const dates = data.list?.dates ?? [];
  // 表示している日が候補にない（伝票がまだない今日など）ときも、選択肢に出す。
  const options = shipDate !== null && !dates.includes(shipDate) ? [shipDate, ...dates] : dates;
  return (
    <div className="form-row master-field batch-date-select">
      <label htmlFor="f-displayDate">表示する出荷日</label>
      <select
        id="f-displayDate"
        data-testid="display-date"
        value={shipDate ?? ''}
        disabled={options.length === 0}
        onChange={(event) => void editor.changeDate(event.target.value)}
      >
        {options.length === 0 ? <option value="">出荷実績がある日はありません</option> : null}
        {options.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
    </div>
  );
}

function Actions({ editor }: { readonly editor: BatchEditor }) {
  return (
    <div className="master-actions">
      <button
        type="button"
        className="btn btn-primary"
        data-testid="action-submit"
        {...{ [SUBMIT_MARK]: true }}
        disabled={editor.guard.pending || editor.viewOnly}
        onClick={editor.requestSave}
      >
        登録
      </button>
      <button type="button" className="btn" data-testid="action-reset" onClick={editor.startNew}>
        新規入力に戻す
      </button>
      <button
        type="button"
        className="btn"
        data-testid="action-delete"
        disabled={editor.guard.pending || editor.selected === null}
        onClick={editor.requestDelete}
      >
        削除
      </button>
    </div>
  );
}

function Dialogs({
  editor,
  slips,
}: {
  readonly editor: BatchEditor;
  readonly slips: readonly SlipChoice[];
}) {
  const key = editor.selected;
  const saveMessage = saveText(editor.form, key, slips);
  return (
    <>
      <ConfirmDialog
        open={editor.confirm === 'save'}
        title="確認"
        message={saveMessage}
        defaultChoice="yes"
        onConfirm={() => void editor.doSave()}
        onCancel={editor.cancelConfirm}
      />
      <ConfirmDialog
        open={editor.confirm === 'delete'}
        title="確認"
        message={key === null ? '' : deleteText(key)}
        defaultChoice="no"
        onConfirm={() => void editor.doDelete()}
        onCancel={editor.cancelConfirm}
      />
    </>
  );
}

/** S-4 動荷重（表面水含む）。ログインした利用者なら、管理者でも一般でも、登録・修正・削除できる。 */
export default function BatchesScreen() {
  const screen = useMasterScreen();
  const data = useBatchData(screen);
  const editor = useBatchEditor(data, screen);
  const frame = useMasterFrame(editor.dirty);
  const slips = data.list?.slips ?? [];

  return (
    <ScreenFrame title="動荷重（表面水含む）" {...frame.frameProps} messages={screen.messages}>
      <DateSelect data={data} editor={editor} />
      <DisplayDateInput onShow={editor.changeDate} />
      <form
        className="master-form"
        noValidate
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={onEnterMoveKeyDown}
      >
        <BatchFields editor={editor} slips={slips} errors={editor.errors} />
        <BatchLinesTable
          bins={editor.bins}
          lines={editor.lines}
          errors={editor.errors}
          onChange={editor.setLine}
          readOnly={editor.viewOnly}
        />
        <Actions editor={editor} />
      </form>
      <ListStates
        state={data.state}
        errorMessage={data.errorMessage}
        onReload={() => void editor.reload()}
        emptyMessage={NO_BATCH_MESSAGE}
      >
        <BatchList
          rows={data.list?.batches ?? []}
          selected={editor.selected}
          onSelect={(row) => void editor.pick(row)}
        />
      </ListStates>
      <Dialogs editor={editor} slips={slips} />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}
