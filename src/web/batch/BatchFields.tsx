import type { ResultError } from '../../shared/result.ts';
import { SelectField, TextField } from '../master/fields.tsx';
import { slipIdOf } from './batchLines.ts';
import type { BatchEditor } from './useBatchEditor.ts';
import type { SlipChoice } from './types.ts';

export interface BatchFieldsProps {
  readonly editor: BatchEditor;
  readonly slips: readonly SlipChoice[];
  readonly errors: readonly ResultError[];
}

const PLACEHOLDER = { value: '', label: '選択してください' };

/**
 * バッチ単位の入力欄（伝票・バッチ数・当日累計バッチ数・計量時刻・練量。フォーカスの順は、この並び）。
 * 番号は初期値で、利用者が変えられる（重複だけ禁止）。修正では、伝票・バッチ数は変えられない（キー）。
 */
export function BatchFields({ editor, slips, errors }: BatchFieldsProps) {
  const locked = editor.selected !== null;
  const viewOnly = editor.viewOnly;
  const { form, setField } = editor;
  return (
    <div className="master-fields">
      <SelectField
        field="slipId"
        label="伝票"
        required
        locked={locked || viewOnly}
        errors={errors}
        value={form.slipId}
        options={[PLACEHOLDER, ...slips.map((s) => ({ value: slipIdOf(s), label: s.label }))]}
        onChange={(v) => setField('slipId', v)}
      />
      <TextField
        field="batchNo"
        label="バッチ数"
        required
        locked={locked || viewOnly}
        errors={errors}
        value={form.batchNo}
        onChange={(v) => setField('batchNo', v)}
        inputMode="numeric"
      />
      <TextField
        field="dailyBatchCount"
        label="当日累計バッチ数"
        required
        locked={viewOnly}
        errors={errors}
        value={form.dailyBatchCount}
        onChange={(v) => setField('dailyBatchCount', v)}
        inputMode="numeric"
      />
      <TextField
        field="weighTime"
        label="計量時刻（HH:mm）"
        required
        locked={viewOnly}
        errors={errors}
        value={form.weighTime}
        onChange={(v) => setField('weighTime', v)}
      />
      <TextField
        field="batchVolume"
        label="練量（m³）"
        required
        locked={viewOnly}
        errors={errors}
        value={form.batchVolume}
        onChange={(v) => setField('batchVolume', v)}
        inputMode="decimal"
      />
      {viewOnly ? null : (
        <p className="master-note" data-testid="number-note">
          バッチ数・当日累計バッチ数の初期値は、次の番号です。変えられます（同じ番号は使えません）。
        </p>
      )}
    </div>
  );
}
