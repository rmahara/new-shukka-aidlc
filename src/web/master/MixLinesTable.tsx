import type { ResultError } from '../../shared/result.ts';
import { errorsForField } from '../frame/FieldError.tsx';
import { BLANK_LINE } from './mixState.ts';
import type { LineForm } from './mixState.ts';
import { CATEGORY_NAMES } from './types.ts';
import type { Bin } from './types.ts';

export interface MixLinesTableProps {
  /** 使用中のビン（ビン番号順）。 */
  readonly bins: readonly Bin[];
  readonly lines: Readonly<Record<number, LineForm>>;
  readonly reflected: boolean;
  readonly locked: boolean;
  readonly errors: readonly ResultError[];
  readonly onChange: (binNumber: number, field: 'ratio' | 'unitQuantity', value: string) => void;
}

export const lineField = (binNumber: number, field: string): string => `bins.${binNumber}.${field}`;

/** 区分ごとの誤り（u2 の「比率の合計が 100 になっていません」。field は `category N`）。 */
export const categoryField = (category: number): string => `category ${category}`;

export function isLineField(field: string): boolean {
  return /^bins\.\d+\.(ratio|unitQuantity)$/.test(field) || /^category \d$/.test(field);
}

interface LineInputProps {
  readonly bin: Bin;
  readonly field: 'ratio' | 'unitQuantity';
  readonly label: string;
  readonly value: string;
  readonly locked: boolean;
  readonly errors: readonly ResultError[];
  readonly onChange: MixLinesTableProps['onChange'];
}

function LineInput({ bin, field, label, value, locked, errors, onChange }: LineInputProps) {
  const name = lineField(bin.binNumber, field);
  const own = errorsForField(errors, name);
  return (
    <>
      <input
        type="text"
        className="master-line-input"
        inputMode="decimal"
        name={name}
        data-testid={`input-${name}`}
        aria-label={`${bin.binSymbol} の${label}`}
        aria-invalid={own.length > 0}
        aria-describedby={own.length > 0 ? `${name}-error` : undefined}
        value={value}
        readOnly={locked}
        onChange={(event) => onChange(bin.binNumber, field, event.target.value)}
      />
      {own.length === 0 ? null : (
        <p id={`${name}-error`} className="field-error" data-testid={`field-error-${name}`}>
          <span aria-hidden="true">✖</span> {own.map((e) => e.message).join(' ')}
        </p>
      )}
    </>
  );
}

function CategoryErrors(props: {
  readonly category: number;
  readonly errors: readonly ResultError[];
}) {
  const own = errorsForField(props.errors, categoryField(props.category));
  if (own.length === 0) return null;
  return (
    <p className="field-error" data-testid={`field-error-category-${props.category}`}>
      <span aria-hidden="true">✖</span> {own.map((e) => e.message).join(' ')}
    </p>
  );
}

type RowProps = Pick<MixLinesTableProps, 'locked' | 'errors' | 'onChange'> & {
  readonly bin: Bin;
  readonly line: LineForm;
};

function MixLineRow({ bin, line, locked, errors, onChange }: RowProps) {
  const shared = { bin, locked, errors, onChange };
  return (
    <tr data-testid={`mix-line-${bin.binNumber}`}>
      <td>{CATEGORY_NAMES[bin.category] ?? ''}</td>
      <td>{bin.binSymbol}</td>
      <td>{bin.materialName}</td>
      <td>
        <LineInput {...shared} field="ratio" label="比率" value={line.ratio} />
      </td>
      <td>
        <LineInput {...shared} field="unitQuantity" label="単位量" value={line.unitQuantity} />
      </td>
      <td data-testid={`table-unit-${bin.binNumber}`}>
        {line.tableUnitQuantity === '' ? '—' : line.tableUnitQuantity}
      </td>
    </tr>
  );
}

function ReflectStatus({ reflected }: { readonly reflected: boolean }) {
  return (
    <p className="master-note" data-testid="reflect-status">
      {reflected ? (
        <>
          <span aria-hidden="true">✔</span> 反映済み
        </>
      ) : (
        <>
          <span aria-hidden="true">▲</span> 未反映（「配合表単位量に反映」を押してください）
        </>
      )}
    </p>
  );
}

/** 使用中のビンの表（区分・ビン記号・材料名・比率・単位量・配合表単位量）。配合表単位量は、反映の結果を出す欄。 */
export function MixLinesTable(props: MixLinesTableProps) {
  const { bins, lines, locked, errors, onChange } = props;
  const categories = [...new Set(bins.map((b) => b.category))];
  return (
    <div className="master-table-wrap">
      <table className="master-table" data-testid="mix-lines">
        <caption className="visually-hidden">使用中のビンの比率・単位量・配合表単位量</caption>
        <thead>
          <tr>
            <th scope="col">区分</th>
            <th scope="col">ビン</th>
            <th scope="col">材料名</th>
            <th scope="col">比率(%)</th>
            <th scope="col">単位量</th>
            <th scope="col">配合表単位量</th>
          </tr>
        </thead>
        <tbody>
          {bins.map((bin) => (
            <MixLineRow
              key={bin.binNumber}
              bin={bin}
              line={lines[bin.binNumber] ?? BLANK_LINE}
              locked={locked}
              errors={errors}
              onChange={onChange}
            />
          ))}
        </tbody>
      </table>
      {categories.map((c) => (
        <CategoryErrors key={c} category={c} errors={errors} />
      ))}
      <ReflectStatus reflected={props.reflected} />
    </div>
  );
}
