import type { ResultError } from '../../shared/result.ts';
import { FieldError, errorsForField } from '../frame/FieldError.tsx';

interface BaseProps {
  readonly field: string;
  readonly label: string;
  readonly required?: boolean;
  /** 一般の利用者・識別子の固定など、変更できない状態。 */
  readonly locked?: boolean;
  readonly errors: readonly ResultError[];
}

function describedBy(field: string, errors: readonly ResultError[]): string | undefined {
  return errorsForField(errors, field).length > 0 ? `${field}-error` : undefined;
}

export interface TextFieldProps extends BaseProps {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly inputMode?: 'text' | 'decimal' | 'numeric';
}

/** ラベルつきの文字の入力欄。必須は「*」と、読み上げ用の属性で示す。 */
export function TextField(props: TextFieldProps) {
  const { field, label, required = false, locked = false, errors, value, onChange } = props;
  const invalid = errorsForField(errors, field).length > 0;
  return (
    <div className="form-row master-field">
      <label htmlFor={`f-${field}`}>
        {label}
        {required ? <span aria-hidden="true">*</span> : null}
      </label>
      <input
        id={`f-${field}`}
        name={field}
        data-testid={`input-${field}`}
        type="text"
        value={value}
        readOnly={locked}
        required={required}
        {...(props.inputMode === undefined ? {} : { inputMode: props.inputMode })}
        aria-invalid={invalid}
        aria-describedby={describedBy(field, errors)}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldError field={field} errors={errors} />
    </div>
  );
}

export interface SelectFieldProps extends BaseProps {
  readonly value: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly onChange: (value: string) => void;
}

export function SelectField(props: SelectFieldProps) {
  const { field, label, required = false, locked = false, errors, value, options } = props;
  return (
    <div className="form-row master-field">
      <label htmlFor={`f-${field}`}>
        {label}
        {required ? <span aria-hidden="true">*</span> : null}
      </label>
      <select
        id={`f-${field}`}
        name={field}
        data-testid={`input-${field}`}
        value={value}
        disabled={locked}
        required={required}
        aria-invalid={errorsForField(errors, field).length > 0}
        aria-describedby={describedBy(field, errors)}
        onChange={(event) => props.onChange(event.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <FieldError field={field} errors={errors} />
    </div>
  );
}

export interface CheckFieldProps extends BaseProps {
  readonly checked: boolean;
  readonly onChange: (checked: boolean) => void;
}

export function CheckField(props: CheckFieldProps) {
  const { field, label, locked = false, errors, checked } = props;
  return (
    <div className="form-row master-field master-check">
      <label htmlFor={`f-${field}`}>
        <input
          id={`f-${field}`}
          name={field}
          data-testid={`input-${field}`}
          type="checkbox"
          checked={checked}
          disabled={locked}
          aria-describedby={describedBy(field, errors)}
          onChange={(event) => props.onChange(event.target.checked)}
        />{' '}
        {label}
      </label>
      <FieldError field={field} errors={errors} />
    </div>
  );
}
