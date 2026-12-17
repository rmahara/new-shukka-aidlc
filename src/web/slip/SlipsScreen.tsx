import { useNavigate } from 'react-router';
import { ConfirmDialog } from '../frame/ConfirmDialog.tsx';
import { ListStates } from '../frame/ListStates.tsx';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import { onEnterMoveKeyDown, SUBMIT_MARK } from '../frame/enterMove.ts';
import '../master/master.css';
import { useMasterFrame, useMasterScreen } from '../master/useMasterScreen.ts';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import { openDeliveryNote } from './deliveryNote.ts';
import { DisplayDateInput } from './DisplayDateInput.tsx';
import { SlipFields } from './SlipFields.tsx';
import { SlipList } from './SlipList.tsx';
import './slip.css';
import { NO_PLAN_MESSAGE, NO_SLIP_MESSAGE, PICK_SLIP_MESSAGE } from './slipChecks.ts';
import { useSlipData } from './useSlipData.ts';
import type { SlipData } from './useSlipData.ts';
import { useSlipEditor } from './useSlipEditor.ts';
import type { SlipEditor } from './useSlipEditor.ts';

function DateSelect({ data, editor }: { readonly data: SlipData; readonly editor: SlipEditor }) {
  // 表示している日が候補にない（伝票がなくなった日・今日など）ときも、選択肢に出す。
  const options =
    data.displayDate !== null && !data.dates.includes(data.displayDate)
      ? [data.displayDate, ...data.dates]
      : data.dates;
  return (
    <div className="form-row master-field slip-date-select">
      <label htmlFor="f-displayDate">表示する出荷日</label>
      <select
        id="f-displayDate"
        data-testid="display-date"
        value={data.displayDate ?? ''}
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

interface ActionsProps {
  readonly editor: SlipEditor;
  readonly canCreate: boolean;
  readonly onDeliveryNote: () => void;
}

function Actions({ editor, canCreate, onDeliveryNote }: ActionsProps) {
  const noPlan = editor.selected === null && !canCreate;
  return (
    <div className="master-actions">
      <button
        type="button"
        className="btn btn-primary"
        data-testid="action-submit"
        {...{ [SUBMIT_MARK]: true }}
        disabled={editor.guard.pending || noPlan}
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
      <button type="button" className="btn" data-testid="action-delivery" onClick={onDeliveryNote}>
        納入書
      </button>
    </div>
  );
}

function Dialogs({ editor }: { readonly editor: SlipEditor }) {
  const key = editor.selected;
  const saveMessage =
    key === null
      ? '出荷実績を追加します（伝票No・当日伝票累計台数は登録のときに自動で振ります）。よろしいですか？'
      : `伝票No ${key.slipNo} を更新します。よろしいですか？`;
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
        message={`伝票No ${key === null ? '' : key.slipNo} を削除します。よろしいですか？`}
        defaultChoice="no"
        onConfirm={() => void editor.doDelete()}
        onCancel={editor.cancelConfirm}
      />
    </>
  );
}

function useDeliveryNote(editor: SlipEditor, screen: MasterScreen): () => void {
  const navigate = useNavigate();
  return () => {
    if (editor.selected === null) {
      screen.setMessages([{ kind: 'info', text: PICK_SLIP_MESSAGE }]);
      return;
    }
    screen.setMessages([]);
    openDeliveryNote(editor.selected, navigate);
  };
}

/** S-3 出荷実績。ログインした利用者なら、管理者でも一般でも、登録・修正・削除できる（BR40.1）。 */
export default function SlipsScreen() {
  const screen = useMasterScreen();
  const data = useSlipData(screen);
  const editor = useSlipEditor(data, screen);
  const frame = useMasterFrame(editor.dirty);
  const onDeliveryNote = useDeliveryNote(editor, screen);
  const noPlans = data.plansReady && data.plans.length === 0;

  return (
    <ScreenFrame title="出荷実績" {...frame.frameProps} messages={screen.messages}>
      <DateSelect data={data} editor={editor} />
      <DisplayDateInput onShow={editor.changeDate} />
      {noPlans ? (
        <p className="list-state" role="status" data-testid="no-plan-note">
          <span aria-hidden="true">ℹ</span> {NO_PLAN_MESSAGE}
        </p>
      ) : null}
      <form
        className="master-form"
        noValidate
        onSubmit={(e) => e.preventDefault()}
        onKeyDown={onEnterMoveKeyDown}
      >
        <SlipFields editor={editor} plans={data.plans} errors={editor.errors} />
        <Actions editor={editor} canCreate={!noPlans} onDeliveryNote={onDeliveryNote} />
      </form>
      <ListStates
        state={data.state}
        errorMessage={data.errorMessage}
        onReload={() => void data.load(data.displayDate ?? undefined)}
        emptyMessage={NO_SLIP_MESSAGE}
      >
        <SlipList rows={data.rows} selected={editor.selected} onSelect={editor.pick} />
      </ListStates>
      <Dialogs editor={editor} />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}
