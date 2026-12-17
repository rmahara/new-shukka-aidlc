import type { DeliveryNote } from '../../shared/report.ts';
import { DELIVERY_NOTE_TITLE } from '../../shared/report.ts';

function Field({
  name,
  value,
  testId,
}: {
  readonly name: string;
  readonly value: string;
  readonly testId: string;
}) {
  return (
    <div className="dn-field">
      <span className="dn-name">{name}</span>
      <span className="dn-value" data-testid={testId}>
        {value}
      </span>
    </div>
  );
}

/** 納入書の紙面（A5 横・1 ページ）。印字する文字は、組み立て済みの値をそのまま並べる。 */
export function DeliveryNoteSheet({ note }: { readonly note: DeliveryNote }) {
  return (
    <div className="dn-sheet" data-testid="dn-sheet">
      <h2 className="dn-title">{DELIVERY_NOTE_TITLE}</h2>
      <div className="dn-top-right">
        <Field name="No." value={note.noText} testId="dn-no" />
        <Field name="納入年月日" value={note.deliveryDateText} testId="dn-date" />
      </div>
      <p className="dn-addressee" data-testid="dn-addressee">
        {note.addressee}
      </p>
      <p className="dn-company" data-testid="dn-company">
        {note.companyFactoryName}
      </p>
      <div className="dn-grid">
        <Field name="納入場所" value={note.siteName} testId="dn-site" />
        <Field name="運搬車番号" value={note.vehicleNumber} testId="dn-vehicle" />
        <Field name="納入時刻 発" value={note.departureTime} testId="dn-departure" />
        <Field name="着" value="" testId="dn-arrival" />
        <Field name="納入容積(m³)" value={note.volumeText} testId="dn-volume" />
        <Field name="累計(m³)" value={note.cumulativeText} testId="dn-cumulative" />
      </div>
      <div className="dn-grid dn-mix-kinds">
        <Field
          name="コンクリートの種類による記号"
          value={note.concreteTypeSymbol}
          testId="dn-concrete"
        />
        <Field name="呼び強度" value={note.designStrengthText} testId="dn-strength" />
        <Field name="スランプ(cm)" value={note.slumpText} testId="dn-slump" />
        <Field name="粗骨材の最大寸法(mm)" value={note.maxSizeText} testId="dn-maxsize" />
        <Field name="セメントの種類による記号" value={note.cementTypeSymbol} testId="dn-cement" />
      </div>
      <table className="dn-mix-table" data-testid="dn-mix-table">
        <caption>配合表(kg/m³)</caption>
        <thead>
          <tr>
            {note.mixTable.map((c) => (
              <th key={c.columnName} scope="col">
                {c.columnName}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            {note.mixTable.map((c) => (
              <td key={c.columnName}>{c.valueText}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <div className="dn-grid dn-ratios">
        <Field name="水セメント比(%)" value={note.waterCementRatioText} testId="dn-wc" />
        <Field name="水結合材比(%)" value={note.waterBinderRatioText} testId="dn-wb" />
        <Field name="細骨材率(%)" value={note.fineAggregateRatioText} testId="dn-fine" />
        <Field name="スラッジ固形分率(%)" value={note.sludgeSolidRatioText} testId="dn-sludge" />
      </div>
      <div className="dn-bottom">
        <div className="dn-remarks" data-testid="dn-remarks">
          <span className="dn-name">備考</span>
          {note.remarks.map((line, index) => (
            <p key={`${index}-${line}`}>{line}</p>
          ))}
        </div>
        <div className="dn-stamps">
          <div className="dn-stamp">荷受職員認印</div>
          <div className="dn-stamp">出荷係</div>
        </div>
      </div>
    </div>
  );
}
