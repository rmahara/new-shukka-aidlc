import { useMemo } from 'react';
import type { Result, ResultError } from '../../shared/result.ts';
import { ListStates } from '../frame/ListStates.tsx';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import './master.css';
import { binUsage, createBin, deleteBin, listBins, updateBin } from './api.ts';
import { requiredText } from './clientChecks.ts';
import type { FieldIssue } from './clientChecks.ts';
import { EditorDialogs } from './EditorDialogs.tsx';
import { EditorForm } from './EditorForm.tsx';
import { CheckField, SelectField, TextField } from './fields.tsx';
import { MasterTable } from './MasterTable.tsx';
import { CATEGORY_NAMES, MAX_BIN_NUMBER } from './types.ts';
import type { Bin, Usage } from './types.ts';
import { useMasterEditor } from './useMasterEditor.ts';
import type { EditorConfig, MasterEditor } from './useMasterEditor.ts';
import { useMasterFrame, useMasterList, useMasterScreen } from './useMasterScreen.ts';

/** 画面の入力は、すべて文字（選んだ値も）。API へ送るときだけ、整数の項目を整数にする。 */
export interface BinForm {
  readonly binNumber: string;
  readonly category: string;
  readonly materialName: string;
  readonly binSymbol: string;
  readonly decimalPlaces: string;
  readonly isInUse: boolean;
}

const EMPTY: BinForm = {
  binNumber: '',
  category: '',
  materialName: '',
  binSymbol: '',
  decimalPlaces: '0',
  isInUse: true,
};

const BIN_OPTIONS = [
  { value: '', label: '選んでください' },
  ...Array.from({ length: MAX_BIN_NUMBER }, (_, i) => ({
    value: String(i + 1),
    label: String(i + 1),
  })),
];
const CATEGORY_OPTIONS = [
  { value: '', label: '選んでください' },
  ...Object.entries(CATEGORY_NAMES).map(([value, label]) => ({ value, label })),
];
const DECIMAL_OPTIONS = [0, 1, 2, 3, 4].map((n) => ({ value: String(n), label: String(n) }));

/** 使われている件数を数える対象（AC2.3.5: 配合表単位量または動荷重）。 */
const WARN_USED_BY = ['配合表', '動荷重'];

export function binToForm(bin: Bin): BinForm {
  return {
    binNumber: String(bin.binNumber),
    category: String(bin.category),
    materialName: bin.materialName,
    binSymbol: bin.binSymbol,
    decimalPlaces: String(bin.decimalPlaces),
    isInUse: bin.isInUse,
  };
}

export function formToBin(form: BinForm): Bin {
  return {
    binNumber: Number.parseInt(form.binNumber, 10),
    category: Number.parseInt(form.category, 10),
    materialName: form.materialName.trim(),
    binSymbol: form.binSymbol.trim(),
    decimalPlaces: Number.parseInt(form.decimalPlaces, 10),
    isInUse: form.isInUse,
  };
}

const INTEGER_PATTERN = /^\d{1,3}$/;

/** 整数の欄。数字以外が混ざっていたら、切り捨てて保存せず誤りにする。 */
function checkIntegerField(
  issues: FieldIssue[],
  field: string,
  label: string,
  value: string,
  isRequired: boolean,
): void {
  const text = value.trim();
  if (text === '') {
    if (isRequired) issues.push({ field, message: `${label}を入力してください。` });
    return;
  }
  if (!INTEGER_PATTERN.test(text)) {
    issues.push({ field, message: `${label}は 3 桁以内の整数で入力してください。` });
  }
}

export function checkBin(form: BinForm): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  checkIntegerField(issues, 'binNumber', 'ビン番号', form.binNumber, true);
  checkIntegerField(issues, 'category', '材料区分', form.category, true);
  checkIntegerField(issues, 'decimalPlaces', '小数桁', form.decimalPlaces, true);
  requiredText(issues, 'materialName', '材料名', form.materialName, 20);
  requiredText(issues, 'binSymbol', 'ビン記号', form.binSymbol, 5);
  if (form.binSymbol.trim() !== '' && !/^[0-9A-Za-z]+$/.test(form.binSymbol.trim())) {
    issues.push({ field: 'binSymbol', message: 'ビン記号は半角英数字で入力してください。' });
  }
  return issues;
}

/** 小数桁を減らすときの警告（BR14.5）。使われていなければ null。 */
export function decreaseWarning(usage: Usage): string | null {
  const used = usage.byUsedBy.filter((u) => WARN_USED_BY.includes(u.usedBy) && u.count > 0);
  if (used.length === 0) return null;
  const text = used.map((u) => `${u.usedBy} ${u.count} 件`).join('、');
  return `小数桁を減らすと、このビンを使っている値（${text}）の桁が合わなくなるおそれがあります。`;
}

function makeConfig(
  call: <T>(p: Promise<Result<T>>) => Promise<Result<T>>,
): EditorConfig<BinForm, Bin> {
  return {
    empty: EMPTY,
    fields: Object.keys(EMPTY),
    fromRow: binToForm,
    check: checkBin,
    save: (selected, form) =>
      selected === null
        ? createBin(formToBin(form))
        : updateBin(Number.parseInt(selected, 10), formToBin(form)),
    remove: (selected) => deleteBin(Number.parseInt(selected, 10)),
    prepare: async (selected, form, baseline) => {
      const decreased =
        selected !== null &&
        Number.parseInt(form.decimalPlaces, 10) < Number.parseInt(baseline.decimalPlaces, 10);
      if (!decreased) return null;
      const result = await call(binUsage(Number.parseInt(selected, 10)));
      return result.ok && result.value !== null ? decreaseWarning(result.value) : null;
    },
  };
}

interface BinFieldsProps {
  readonly editor: MasterEditor<BinForm>;
  readonly isAdmin: boolean;
  readonly errors: readonly ResultError[];
}

function BinFields(props: BinFieldsProps) {
  return (
    <div className="master-fields">
      <BinIdentityFields {...props} />
      <BinMeasureFields {...props} />
    </div>
  );
}

/** ビン番号（選んだビンでは変更できない。BR10.4）・材料区分・材料名・ビン記号。 */
function BinIdentityFields({ editor, isAdmin, errors }: BinFieldsProps) {
  const { form, setField } = editor;
  const locked = !isAdmin;
  return (
    <>
      <SelectField
        field="binNumber"
        label="ビン番号"
        required
        locked={locked || editor.selected !== null}
        errors={errors}
        value={form.binNumber}
        options={BIN_OPTIONS}
        onChange={(v) => setField('binNumber', v)}
      />
      <SelectField
        field="category"
        label="材料区分"
        required
        locked={locked}
        errors={errors}
        value={form.category}
        options={CATEGORY_OPTIONS}
        onChange={(v) => setField('category', v)}
      />
      <TextField
        field="materialName"
        label="材料名"
        required
        locked={locked}
        errors={errors}
        value={form.materialName}
        onChange={(v) => setField('materialName', v)}
      />
      <TextField
        field="binSymbol"
        label="ビン記号"
        required
        locked={locked}
        errors={errors}
        value={form.binSymbol}
        onChange={(v) => setField('binSymbol', v)}
      />
    </>
  );
}

/** 計量値の小数桁・使用。 */
function BinMeasureFields({ editor, isAdmin, errors }: BinFieldsProps) {
  const { form, setField } = editor;
  const locked = !isAdmin;
  return (
    <>
      <SelectField
        field="decimalPlaces"
        label="計量値の小数桁"
        required
        locked={locked}
        errors={errors}
        value={form.decimalPlaces}
        options={DECIMAL_OPTIONS}
        onChange={(v) => setField('decimalPlaces', v)}
      />
      <CheckField
        field="isInUse"
        label="使用"
        locked={locked}
        errors={errors}
        checked={form.isInUse}
        onChange={(v) => setField('isInUse', v)}
      />
    </>
  );
}

const COLUMNS = [
  { header: 'ビン番号', render: (r: Bin) => String(r.binNumber) },
  { header: '材料区分', render: (r: Bin) => CATEGORY_NAMES[r.category] ?? '' },
  { header: '材料名', render: (r: Bin) => r.materialName },
  { header: 'ビン記号', render: (r: Bin) => r.binSymbol },
  { header: '小数桁', render: (r: Bin) => String(r.decimalPlaces) },
  // 色だけでなく、文字でも示す（NFR4.2）。
  { header: '使用', render: (r: Bin) => (r.isInUse ? '✔ 使用' : '— 未使用') },
];

/** S-6c 計量ビンマスタ。 */
export default function BinsScreen() {
  const screen = useMasterScreen();
  const list = useMasterList(listBins);
  const config = useMemo(() => makeConfig(screen.call), [screen.call]);
  const editor = useMasterEditor(config, screen, list);
  const frame = useMasterFrame(editor.dirty);
  const number = editor.form.binNumber;

  return (
    <ScreenFrame title="計量ビンマスタ" {...frame.frameProps} messages={screen.messages}>
      <EditorForm isAdmin={screen.isAdmin} editor={editor}>
        <BinFields editor={editor} isAdmin={screen.isAdmin} errors={editor.errors} />
      </EditorForm>
      <ListStates
        state={list.state}
        errorMessage={list.errorMessage}
        onReload={() => list.reload()}
        emptyMessage="ビンを登録すると、ここに表示されます。"
      >
        <MasterTable
          key={editor.tableKey}
          caption="計量ビンの一覧"
          rows={list.rows}
          rowKey={(r) => String(r.binNumber)}
          onSelect={(row) => editor.pick(binToForm(row), String(row.binNumber))}
          columns={COLUMNS}
        />
      </ListStates>
      <EditorDialogs
        confirm={editor.confirm}
        saveMessage={
          editor.selected === null
            ? `ビン番号 ${number} を追加します。よろしいですか？`
            : `ビン番号 ${number} を更新します。よろしいですか？`
        }
        deleteMessage={`ビン番号 ${editor.selected ?? ''} を削除します。よろしいですか？`}
        onSave={() => void editor.doSave()}
        onDelete={() => void editor.doDelete()}
        onCancel={editor.cancelConfirm}
      />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}
