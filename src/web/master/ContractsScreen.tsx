import type { ResultError } from '../../shared/result.ts';
import { ListStates } from '../frame/ListStates.tsx';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import './master.css';
import { createContract, deleteContract, listContracts, updateContract } from './api.ts';
import { maxLength, requiredCode, requiredText } from './clientChecks.ts';
import type { FieldIssue } from './clientChecks.ts';
import { EditorDialogs } from './EditorDialogs.tsx';
import { EditorForm } from './EditorForm.tsx';
import { TextField } from './fields.tsx';
import { MasterTable } from './MasterTable.tsx';
import type { Contract } from './types.ts';
import { useMasterEditor } from './useMasterEditor.ts';
import type { EditorConfig, MasterEditor } from './useMasterEditor.ts';
import { useMasterFrame, useMasterList, useMasterScreen } from './useMasterScreen.ts';

const EMPTY: Contract = {
  contractCode: '',
  contractorName: '',
  siteName: '',
  siteAddress: '',
  phone: '',
  remarks: '',
};

/** 送る前の、欄ごとの誤り（BR11.1。文は旧システムに合わせる）。 */
export function checkContract(form: Contract): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  requiredCode(issues, 'contractCode', '契約コード', form.contractCode, 10);
  requiredText(issues, 'contractorName', '施工者名', form.contractorName, 50);
  requiredText(issues, 'siteName', '現場名', form.siteName, 50);
  maxLength(issues, 'siteAddress', '現場住所', form.siteAddress, 100);
  if (form.phone.trim() !== '' && !/^[0-9-]+$/.test(form.phone.trim())) {
    issues.push({ field: 'phone', message: '電話は半角数字とハイフンで入力してください。' });
  }
  maxLength(issues, 'remarks', '備考', form.remarks, 200);
  return issues;
}

const CONFIG: EditorConfig<Contract, Contract> = {
  empty: EMPTY,
  fields: Object.keys(EMPTY),
  fromRow: (row) => row,
  check: checkContract,
  save: (selected, form) => {
    const body = { ...form, contractCode: form.contractCode.trim() };
    return selected === null ? createContract(body) : updateContract(selected, body);
  },
  remove: deleteContract,
};

const LABELS: readonly [keyof Contract, string, boolean][] = [
  ['contractCode', '契約コード', true],
  ['contractorName', '施工者名', true],
  ['siteName', '現場名', true],
  ['siteAddress', '現場住所', false],
  ['phone', '電話', false],
  ['remarks', '備考', false],
];

function ContractFields(props: {
  readonly editor: MasterEditor<Contract>;
  readonly isAdmin: boolean;
  readonly errors: readonly ResultError[];
}) {
  const { editor, isAdmin, errors } = props;
  return (
    <div className="master-fields">
      {LABELS.map(([field, label, required]) => (
        <TextField
          key={field}
          field={field}
          label={label}
          required={required}
          // 選んだ契約の契約コードは変えられない（BR10.4）。
          locked={!isAdmin || (field === 'contractCode' && editor.selected !== null)}
          errors={errors}
          value={editor.form[field]}
          onChange={(value) => editor.setField(field, value)}
        />
      ))}
    </div>
  );
}

const COLUMNS = [
  { header: '契約コード', render: (r: Contract) => r.contractCode },
  { header: '施工者名', render: (r: Contract) => r.contractorName },
  { header: '現場名', render: (r: Contract) => r.siteName },
  { header: '電話', render: (r: Contract) => r.phone },
];

/** S-6a 契約マスタ（現場情報）。 */
export default function ContractsScreen() {
  const screen = useMasterScreen();
  const list = useMasterList(listContracts);
  const editor = useMasterEditor(CONFIG, screen, list);
  const frame = useMasterFrame(editor.dirty);
  const code = editor.form.contractCode.trim();

  return (
    <ScreenFrame title="契約マスタ（現場情報）" {...frame.frameProps} messages={screen.messages}>
      <EditorForm isAdmin={screen.isAdmin} editor={editor}>
        <ContractFields editor={editor} isAdmin={screen.isAdmin} errors={editor.errors} />
      </EditorForm>
      <ListStates
        state={list.state}
        errorMessage={list.errorMessage}
        onReload={() => list.reload()}
        emptyMessage="契約を登録すると、ここに表示されます。"
      >
        <MasterTable
          key={editor.tableKey}
          caption="契約の一覧"
          rows={list.rows}
          rowKey={(r) => r.contractCode}
          onSelect={(row) => editor.pick(row, row.contractCode)}
          columns={COLUMNS}
        />
      </ListStates>
      <EditorDialogs
        confirm={editor.confirm}
        saveMessage={
          editor.selected === null
            ? `契約コード ${code} を追加します。よろしいですか？`
            : `契約コード ${code} を更新します。よろしいですか？`
        }
        deleteMessage={`契約コード ${editor.selected ?? ''} を削除します。よろしいですか？`}
        onSave={() => void editor.doSave()}
        onDelete={() => void editor.doDelete()}
        onCancel={editor.cancelConfirm}
      />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}
