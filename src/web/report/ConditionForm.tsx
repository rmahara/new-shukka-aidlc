import { onEnterMoveKeyDown, SUBMIT_MARK } from '../frame/enterMove.ts';
import { TextField } from '../master/fields.tsx';
import { CRITERIA_FIELDS } from './reportChecks.ts';
import type { UnitWeighingState } from './useUnitWeighing.ts';

export interface ConditionFormProps {
  readonly state: UnitWeighingState;
  readonly isAdmin: boolean;
  readonly canPrint: boolean;
  readonly onPrint: () => void;
}

/** 条件の欄。一般の利用者は、基準と差の桁を見るだけ（readOnly）。最後の欄の Enter は「プレビュー」へ移る。 */
export function ConditionForm({ state, isAdmin, canPrint, onPrint }: ConditionFormProps) {
  const { condition, criteria, errors } = state;
  const locked = state.loading;
  return (
    <form
      className="master-form report-condition"
      noValidate
      onSubmit={(e) => e.preventDefault()}
      onKeyDown={onEnterMoveKeyDown}
      data-testid="condition-form"
    >
      <fieldset disabled={locked} className="report-fieldset">
        <legend>条件</legend>
        <TextField
          field="shipDateFrom"
          label="出荷日（開始）"
          errors={errors}
          value={condition.shipDateFrom}
          onChange={(v) => state.setCondition({ ...condition, shipDateFrom: v })}
        />
        <TextField
          field="shipDateTo"
          label="出荷日（終了）"
          errors={errors}
          value={condition.shipDateTo}
          onChange={(v) => state.setCondition({ ...condition, shipDateTo: v })}
        />
        <TextField
          field="shipNoFrom"
          label="出荷No（開始）"
          errors={errors}
          value={condition.shipNoFrom}
          onChange={(v) => state.setCondition({ ...condition, shipNoFrom: v })}
        />
        <TextField
          field="shipNoTo"
          label="出荷No（終了）"
          errors={errors}
          value={condition.shipNoTo}
          onChange={(v) => state.setCondition({ ...condition, shipNoTo: v })}
        />
        <div className="form-row master-field">
          <label htmlFor="f-printCriteria">
            <input
              id="f-printCriteria"
              data-testid="input-printCriteria"
              type="checkbox"
              checked={condition.printCriteria}
              onChange={(e) =>
                state.setCondition({ ...condition, printCriteria: e.target.checked })
              }
            />{' '}
            合否判定基準を印字する
          </label>
        </div>
      </fieldset>
      <fieldset disabled={locked} className="report-fieldset">
        <legend>合否判定基準（%）{isAdmin ? '' : '（見るだけ）'}</legend>
        {CRITERIA_FIELDS.map(([field, label]) => (
          <TextField
            key={field}
            field={field}
            label={label}
            errors={errors}
            locked={!isAdmin}
            inputMode="decimal"
            value={criteria[field]}
            onChange={(v) => state.setCriteria({ ...criteria, [field]: v })}
          />
        ))}
        <TextField
          field="differenceDigits"
          label="差の桁"
          errors={errors}
          locked={!isAdmin}
          inputMode="numeric"
          value={criteria.differenceDigits}
          onChange={(v) => state.setCriteria({ ...criteria, differenceDigits: v })}
        />
      </fieldset>
      <div className="master-actions">
        <button
          type="button"
          className="btn btn-primary"
          data-testid="action-preview"
          {...{ [SUBMIT_MARK]: true }}
          disabled={locked || state.pending}
          onClick={() => void state.createPreview()}
        >
          プレビュー
        </button>
        <button
          type="button"
          className="btn"
          data-testid="action-print"
          disabled={!canPrint}
          onClick={onPrint}
        >
          印刷
        </button>
      </div>
    </form>
  );
}
