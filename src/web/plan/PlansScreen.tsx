import { ConfirmDialog } from '../frame/ConfirmDialog.tsx';
import { ListStates } from '../frame/ListStates.tsx';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import { onEnterMoveKeyDown, SUBMIT_MARK } from '../frame/enterMove.ts';
import '../master/master.css';
import { useMasterFrame, useMasterScreen } from '../master/useMasterScreen.ts';
import { PlanFields } from './PlanFields.tsx';
import { PlanList } from './PlanList.tsx';
import './plan.css';
import { numbersText } from './planChecks.ts';
import { usePlanData } from './usePlanData.ts';
import type { PlanData } from './usePlanData.ts';
import { usePlanEditor } from './usePlanEditor.ts';
import type { PlanEditor } from './usePlanEditor.ts';

const EMPTY_MESSAGE = '予定がありません。上の入力欄から登録してください。';

function DateSelect({ data, editor }: { readonly data: PlanData; readonly editor: PlanEditor }) {
  // 表示している日が候補にない（予定がなくなった日など）ときも、選択肢に出す。
  const options =
    data.displayDate !== null && !data.dates.includes(data.displayDate)
      ? [data.displayDate, ...data.dates]
      : data.dates;
  return (
    <div className="form-row master-field plan-date-select">
      <label htmlFor="f-displayDate">表示する出荷日</label>
      <select
        id="f-displayDate"
        data-testid="display-date"
        value={data.displayDate ?? ''}
        disabled={options.length === 0}
        onChange={(event) => void editor.changeDate(event.target.value)}
      >
        {options.length === 0 ? <option value="">予定がある日はありません</option> : null}
        {options.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>
    </div>
  );
}

function Actions({ editor }: { readonly editor: PlanEditor }) {
  return (
    <div className="master-actions">
      <button
        type="button"
        className="btn btn-primary"
        data-testid="action-submit"
        {...{ [SUBMIT_MARK]: true }}
        disabled={editor.guard.pending}
        onClick={editor.requestSave}
      >
        登録
      </button>
      <button type="button" className="btn" data-testid="action-reset" onClick={editor.reset}>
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

function Dialogs({ editor }: { readonly editor: PlanEditor }) {
  const key = editor.selected;
  const saveMessage =
    key === null
      ? '出荷予定を追加します（出荷No・枝番は登録のときに自動で振ります）。よろしいですか？'
      : `出荷No ${numbersText(key)} を更新します。よろしいですか？`;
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
        message={`出荷No ${key === null ? '' : numbersText(key)} を削除します。よろしいですか？`}
        defaultChoice="no"
        onConfirm={() => void editor.doDelete()}
        onCancel={editor.cancelConfirm}
      />
    </>
  );
}

/** S-2 出荷予定。ログインした利用者なら、管理者でも一般でも、登録・修正・削除できる（BR30.1）。 */
export default function PlansScreen() {
  const screen = useMasterScreen();
  const data = usePlanData(screen);
  const editor = usePlanEditor(data, screen);
  const frame = useMasterFrame(editor.dirty);

  return (
    <ScreenFrame title="出荷予定" {...frame.frameProps} messages={screen.messages}>
      <DateSelect data={data} editor={editor} />
      <form
        className="master-form"
        noValidate
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={onEnterMoveKeyDown}
      >
        <PlanFields
          editor={editor}
          contracts={data.contracts}
          mixes={data.mixes}
          errors={editor.errors}
        />
        <Actions editor={editor} />
      </form>
      <ListStates
        state={data.state}
        errorMessage={data.errorMessage}
        onReload={() => void data.load(data.displayDate ?? undefined)}
        emptyMessage={EMPTY_MESSAGE}
      >
        <PlanList rows={data.rows} selected={editor.selected} onSelect={editor.pick} />
      </ListStates>
      <Dialogs editor={editor} />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}
