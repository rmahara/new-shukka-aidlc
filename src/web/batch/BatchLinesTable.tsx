import { memo, useMemo } from 'react';
import type { ResultError } from '../../shared/result.ts';
import { FieldError, errorsForField } from '../frame/FieldError.tsx';
import { lineField } from './batchChecks.ts';
import { EMPTY_LINE, isAggregate, padDecimal } from './batchLines.ts';
import type { BinInfo, LineForm, LineForms } from './types.ts';

export interface BatchLinesTableProps {
  readonly bins: readonly BinInfo[];
  readonly lines: LineForms;
  readonly errors: readonly ResultError[];
  readonly onChange: (binNumber: number, name: keyof LineForm, value: string) => void;
  /** 見るだけの状態（入力できない）。 */
  readonly readOnly?: boolean;
}

const NO_ERRORS: readonly ResultError[] = [];

interface CellProps {
  readonly bin: BinInfo;
  readonly name: keyof LineForm;
  readonly label: string;
  readonly value: string;
  readonly errors: readonly ResultError[];
  readonly onChange: BatchLinesTableProps['onChange'];
  /** 桁にそろえる（フォーカスが外れたとき）。 */
  readonly padPlaces?: number;
  readonly readOnly: boolean;
}

function Cell({ bin, name, label, value, errors, onChange, padPlaces, readOnly }: CellProps) {
  const field = lineField(bin.binNumber, name);
  const invalid = errorsForField(errors, field).length > 0;
  return (
    <td>
      <input
        id={`f-${field}`}
        name={field}
        data-testid={`input-${field}`}
        type="text"
        inputMode="decimal"
        value={value}
        readOnly={readOnly}
        aria-label={`${bin.materialName}の${label}`}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${field}-error` : undefined}
        onChange={(event) => onChange(bin.binNumber, name, event.target.value)}
        onBlur={
          padPlaces === undefined
            ? undefined
            : (event) => {
                const padded = padDecimal(event.target.value, padPlaces);
                if (padded !== event.target.value) onChange(bin.binNumber, name, padded);
              }
        }
      />
      <FieldError field={field} errors={errors} />
    </td>
  );
}

interface RowProps {
  readonly bin: BinInfo;
  readonly line: LineForm;
  readonly errors: readonly ResultError[];
  readonly onChange: BatchLinesTableProps['onChange'];
  readonly readOnly: boolean;
}

/** 1 ビンの行。値が変わったビンの行だけ、描き直す（NFR1.x の入力の応答）。 */
const LineRow = memo(function LineRow({ bin, line, errors, onChange, readOnly }: RowProps) {
  return (
    <tr data-testid={`line-row-${bin.binNumber}`}>
      <th scope="row">
        {bin.binNumber} {bin.binSymbol}
      </th>
      <td>{bin.materialName}</td>
      <Cell
        bin={bin}
        name="settingValue"
        label="設定値"
        value={line.settingValue}
        errors={errors}
        onChange={onChange}
        readOnly={readOnly}
        padPlaces={bin.decimalPlaces}
      />
      <Cell
        bin={bin}
        name="measuredValue"
        label="計量値"
        value={line.measuredValue}
        errors={errors}
        onChange={onChange}
        readOnly={readOnly}
        padPlaces={bin.decimalPlaces}
      />
      {isAggregate(bin) ? (
        <Cell
          bin={bin}
          name="surfaceWaterRate"
          label="表面水率"
          value={line.surfaceWaterRate}
          errors={errors}
          onChange={onChange}
          readOnly={readOnly}
        />
      ) : (
        <td aria-label="表面水率はありません">―</td>
      )}
    </tr>
  );
});

function groupByBin(errors: readonly ResultError[]): ReadonlyMap<number, readonly ResultError[]> {
  const groups = new Map<number, ResultError[]>();
  for (const error of errors) {
    const match = /^line-(\d+)-/.exec(error.field);
    if (match === null) continue;
    const bin = Number(match[1]);
    groups.set(bin, [...(groups.get(bin) ?? []), error]);
  }
  return groups;
}

/** 明細（ビン別）。幅が足りなければ横にスクロールする。使用しないビンの行は出さない。 */
export function BatchLinesTable({
  bins,
  lines,
  errors,
  onChange,
  readOnly = false,
}: BatchLinesTableProps) {
  const groups = useMemo(() => groupByBin(errors), [errors]);
  return (
    <div
      className="batch-lines-wrap"
      data-testid="batch-lines"
      role="group"
      aria-label="ビン別の明細"
    >
      <table className="master-table batch-lines">
        <caption className="visually-hidden">ビン別の設定値・計量値・表面水率</caption>
        <thead>
          <tr>
            <th scope="col">ビン</th>
            <th scope="col">材料</th>
            <th scope="col">設定値</th>
            <th scope="col">計量値</th>
            <th scope="col">表面水率（骨材）</th>
          </tr>
        </thead>
        <tbody>
          {bins.map((bin) => (
            <LineRow
              key={bin.binNumber}
              bin={bin}
              line={lines[bin.binNumber] ?? EMPTY_LINE}
              errors={groups.get(bin.binNumber) ?? NO_ERRORS}
              onChange={onChange}
              readOnly={readOnly}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
