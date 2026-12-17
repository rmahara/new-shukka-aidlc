import type { ResultError } from '../../shared/result.ts';
import { SelectField, TextField } from '../master/fields.tsx';
import type { Contract, MixWithLines } from '../master/types.ts';
import type { PlanEditor } from './usePlanEditor.ts';

export interface PlanFieldsProps {
  readonly editor: PlanEditor;
  readonly contracts: readonly Contract[];
  readonly mixes: readonly MixWithLines[];
  readonly errors: readonly ResultError[];
}

const PLACEHOLDER = { value: '', label: '選択してください' };

/**
 * 入力欄（出荷日・契約・配合・予定数量・開始時刻・備考。フォーカスの順は、この並び）。
 * 予定を選んでいるときは、出荷日・契約・配合は読み取りだけ（BR33.1）。出荷No・枝番は入力しない（自動で振る）。
 */
export function PlanFields({ editor, contracts, mixes, errors }: PlanFieldsProps) {
  const locked = editor.selected !== null;
  const { form, setField } = editor;
  return (
    <div className="master-fields">
      <TextField
        field="shipDate"
        label="出荷日"
        required
        locked={locked}
        errors={errors}
        value={form.shipDate}
        onChange={(v) => setField('shipDate', v)}
        inputMode="numeric"
      />
      <SelectField
        field="contractCode"
        label="契約"
        required
        locked={locked}
        errors={errors}
        value={form.contractCode}
        options={[
          PLACEHOLDER,
          ...contracts.map((c) => ({
            value: c.contractCode,
            label: `${c.contractCode} ${c.contractorName} ${c.siteName}`,
          })),
        ]}
        onChange={(v) => setField('contractCode', v)}
      />
      <SelectField
        field="mixNumber"
        label="配合"
        required
        locked={locked}
        errors={errors}
        value={form.mixNumber}
        options={[
          PLACEHOLDER,
          ...mixes.map((m) => ({
            value: m.mix.mixNumber,
            label: `${m.mix.mixNumber} ${m.mix.mixName}`,
          })),
        ]}
        onChange={(v) => setField('mixNumber', v)}
      />
      <TextField
        field="plannedQuantity"
        label="予定数量（m³）"
        required
        errors={errors}
        value={form.plannedQuantity}
        onChange={(v) => setField('plannedQuantity', v)}
        inputMode="decimal"
      />
      <TextField
        field="startTime"
        label="開始時刻（HH:mm）"
        required
        errors={errors}
        value={form.startTime}
        onChange={(v) => setField('startTime', v)}
      />
      <TextField
        field="remarks"
        label="備考"
        errors={errors}
        value={form.remarks}
        onChange={(v) => setField('remarks', v)}
      />
      {locked ? null : (
        <p className="master-note" data-testid="number-note">
          出荷No・枝番は、登録のときに自動で振ります。
        </p>
      )}
    </div>
  );
}
