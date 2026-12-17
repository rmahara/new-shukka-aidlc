import type { ResultError } from '../../shared/result.ts';
import { SelectField, TextField } from '../master/fields.tsx';
import type { PlanRow } from '../plan/types.ts';
import { numbersText, planIdOf, planLabel } from './slipChecks.ts';
import type { SlipEditor } from './useSlipEditor.ts';

export interface SlipFieldsProps {
  readonly editor: SlipEditor;
  readonly plans: readonly PlanRow[];
  readonly errors: readonly ResultError[];
}

const PLACEHOLDER = { value: '', label: '選択してください' };
const NOOP = () => undefined;

/** 選んだ伝票の予定・番号（読み取りだけ。BR42.1）。 */
function LockedFields({ editor, errors }: Pick<SlipFieldsProps, 'editor' | 'errors'>) {
  const row = editor.selectedRow;
  if (row === undefined) return null;
  const plan = `${numbersText(row)} ${row.contractCode} ${row.contractorName} ${row.siteName} ${row.mixName}`;
  return (
    <>
      <TextField
        field="plan"
        label="出荷予定"
        locked
        errors={errors}
        value={plan.replace(/\s+/g, ' ').trim()}
        onChange={NOOP}
      />
      <TextField
        field="slipNo"
        label="伝票No"
        locked
        errors={errors}
        value={String(row.slipNo)}
        onChange={NOOP}
      />
      <TextField
        field="dailySlipCount"
        label="当日伝票累計台数"
        locked
        errors={errors}
        value={String(row.dailySlipCount)}
        onChange={NOOP}
      />
    </>
  );
}

/**
 * 入力欄（予定・車番・製造量・発時刻。フォーカスの順は、この並び）。
 * 伝票を選んでいるときは、予定・番号は読み取りだけ（BR42.1）。新規は、表示日の予定から選ぶ（BR45.1）。
 */
export function SlipFields({ editor, plans, errors }: SlipFieldsProps) {
  const locked = editor.selected !== null;
  const { form, setField } = editor;
  return (
    <div className="master-fields">
      {locked ? (
        <LockedFields editor={editor} errors={errors} />
      ) : (
        <SelectField
          field="planId"
          label="出荷予定"
          required
          errors={errors}
          value={form.planId}
          options={[
            PLACEHOLDER,
            ...plans.map((p) => ({ value: planIdOf(p), label: planLabel(p) })),
          ]}
          onChange={(v) => setField('planId', v)}
        />
      )}
      <TextField
        field="vehicleNumber"
        label="車番"
        required
        errors={errors}
        value={form.vehicleNumber}
        onChange={(v) => setField('vehicleNumber', v)}
      />
      <TextField
        field="quantity"
        label="製造量（m³）"
        required
        errors={errors}
        value={form.quantity}
        onChange={(v) => setField('quantity', v)}
        inputMode="decimal"
      />
      <TextField
        field="departureTime"
        label="発時刻（HH:mm）"
        required
        errors={errors}
        value={form.departureTime}
        onChange={(v) => setField('departureTime', v)}
      />
      {locked ? null : (
        <p className="master-note" data-testid="number-note">
          伝票No・当日伝票累計台数は、登録のときに自動で振ります。
        </p>
      )}
    </div>
  );
}
