import { useEffect, useEffectEvent, useState } from 'react';
import type { Result, ResultError } from '../../shared/result.ts';
import { useAuth } from '../auth/AuthContext.ts';
import { ConfirmDialog } from '../frame/ConfirmDialog.tsx';
import { onEnterMoveKeyDown } from '../frame/enterMove.ts';
import { ListStates } from '../frame/ListStates.tsx';
import type { ListState } from '../frame/ListStates.tsx';
import { ScreenFrame } from '../frame/ScreenFrame.tsx';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';
import './master.css';
import { ActionBar } from './ActionBar.tsx';
import { getCompany, saveCompany } from './api.ts';
import { issuesToErrors, maxLength, partitionErrors } from './clientChecks.ts';
import type { FieldIssue } from './clientChecks.ts';
import { TextField } from './fields.tsx';
import type { CompanySetting } from './types.ts';
import { useMasterFrame, useMasterScreen } from './useMasterScreen.ts';
import type { MasterScreen } from './useMasterScreen.ts';

const EMPTY: CompanySetting = { companyName: '', factoryName: '' };
const FIELDS = Object.keys(EMPTY);
const COMPANY_INPUTS: readonly [keyof CompanySetting, string][] = [
  ['companyName', '会社名'],
  ['factoryName', '工場名'],
];

export function checkCompany(form: CompanySetting): readonly FieldIssue[] {
  const issues: FieldIssue[] = [];
  maxLength(issues, 'companyName', '会社名', form.companyName, 50);
  maxLength(issues, 'factoryName', '工場名', form.factoryName, 50);
  return issues;
}

/** 現在の値を読む（保存済みがなければ空）。 */
function useCompanyLoad(reportResult: (r: Result<unknown>) => boolean) {
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<ListState>('loading');
  const [saved, setSaved] = useState<CompanySetting>(EMPTY);
  const [errorMessage, setErrorMessage] = useState('');
  const report = useEffectEvent((r: Result<unknown>) => reportResult(r));

  useEffect(() => {
    let cancelled = false;
    void getCompany().then((result) => {
      if (cancelled) return;
      report(result);
      if (result.ok && result.value !== null) {
        setSaved(result.value);
        setState('ready');
      } else {
        setErrorMessage(result.errors[0]?.message ?? '');
        setState('error');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const reload = () => {
    setState('loading');
    setVersion((v) => v + 1);
  };
  return { state, saved, setSaved, errorMessage, reload };
}

/** 入力・確認・保存。入力を始めるまでは、保存済みの値を出す。 */
function useCompanyEditor(screen: MasterScreen, load: ReturnType<typeof useCompanyLoad>) {
  const [draft, setDraft] = useState<CompanySetting | null>(null);
  const [errors, setErrors] = useState<readonly ResultError[]>([]);
  const [confirming, setConfirming] = useState(false);
  const guard = useSubmitGuard();
  const form = draft ?? load.saved;

  const requestSave = () => {
    const issues = checkCompany(form);
    setErrors(issuesToErrors(issues));
    if (issues.length > 0) return;
    screen.setMessages([]);
    setConfirming(true);
  };

  const doSave = async () => {
    setConfirming(false);
    await guard.run(async () => {
      const body = { companyName: form.companyName.trim(), factoryName: form.factoryName.trim() };
      const result = await screen.call(saveCompany(body));
      if (!result.ok || result.value === null) {
        const parts = partitionErrors(result.errors, (f) => FIELDS.includes(f));
        setErrors(parts.fieldErrors);
        screen.setMessages(parts.general.map((e) => ({ kind: 'error', text: e.message })));
        return;
      }
      load.setSaved(result.value);
      setDraft(null);
      setErrors([]);
      screen.success('登録しました。');
    });
  };

  const dirty =
    draft !== null &&
    (draft.companyName !== load.saved.companyName || draft.factoryName !== load.saved.factoryName);
  return {
    form,
    errors,
    confirming,
    guard,
    dirty,
    requestSave,
    doSave,
    cancel: () => setConfirming(false),
    edit: (field: keyof CompanySetting, value: string) => setDraft({ ...form, [field]: value }),
  };
}

/** S-6d 会社名・工場名。管理者は変更でき、一般の利用者は見るだけ（BR15.1・BR15.2）。 */
export default function CompanyScreen() {
  const { reportResult } = useAuth();
  const screen = useMasterScreen();
  const load = useCompanyLoad(reportResult);
  const editor = useCompanyEditor(screen, load);
  const frame = useMasterFrame(editor.dirty);
  const locked = !screen.isAdmin;

  return (
    <ScreenFrame title="会社名・工場名" {...frame.frameProps} messages={screen.messages}>
      <ListStates state={load.state} errorMessage={load.errorMessage} onReload={load.reload}>
        <form
          className="master-form"
          noValidate
          onSubmit={(e) => e.preventDefault()}
          onKeyDown={onEnterMoveKeyDown}
        >
          <div className="master-fields">
            {COMPANY_INPUTS.map(([field, label]) => (
              <TextField
                key={field}
                field={field}
                label={label}
                locked={locked}
                errors={editor.errors}
                value={editor.form[field]}
                onChange={(v) => editor.edit(field, v)}
              />
            ))}
          </div>
          <ActionBar
            isAdmin={screen.isAdmin}
            pending={editor.guard.pending}
            onSubmit={editor.requestSave}
          />
        </form>
      </ListStates>
      <ConfirmDialog
        open={editor.confirming}
        title="確認"
        message="会社名・工場名を更新します。よろしいですか？"
        defaultChoice="yes"
        onConfirm={() => void editor.doSave()}
        onCancel={editor.cancel}
      />
      {frame.leaveDialog}
    </ScreenFrame>
  );
}
