import { useState } from 'react';
import type { Result, ResultError } from '../../shared/result.ts';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';
import type { SubmitGuard } from '../frame/useSubmitGuard.ts';
import { issuesToErrors, partitionErrors } from '../master/clientChecks.ts';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import { createSlip, deleteSlip, updateSlip } from './api.ts';
import {
  EMPTY_FORM,
  checkSlip,
  findPlan,
  formFromRow,
  keyOf,
  numbersText,
  sameKey,
} from './slipChecks.ts';
import type { SlipData } from './useSlipData.ts';
import type { SlipForm, SlipKey, SlipRow } from './types.ts';

export type SlipConfirm = 'save' | 'delete' | null;

export interface SlipEditor {
  readonly form: SlipForm;
  readonly errors: readonly ResultError[];
  readonly selected: SlipKey | null;
  /** 選んでいる伝票の行（一覧から。読み取りの欄に出す）。 */
  readonly selectedRow: SlipRow | undefined;
  readonly confirm: SlipConfirm;
  /** 入力の途中か（画面を離れるときの確認に使う）。 */
  readonly dirty: boolean;
  readonly guard: SubmitGuard;
  setField<K extends keyof SlipForm>(field: K, value: SlipForm[K]): void;
  /** 一覧の行を選んだ。予定・番号は、読み取りだけになる（BR42.1）。 */
  pick(row: SlipRow): void;
  reset(): void;
  /** 表示する出荷日を変える。入力欄は新規入力に戻る（BR44.2）。 */
  changeDate(date: string): Promise<void>;
  requestSave(): void;
  requestDelete(): void;
  cancelConfirm(): void;
  doSave(): Promise<void>;
  doDelete(): Promise<void>;
}

interface State {
  readonly form: SlipForm;
  readonly baseline: SlipForm;
  readonly selected: SlipKey | null;
  readonly errors: readonly ResultError[];
  readonly confirm: SlipConfirm;
}

/** 旧システムの知らせの文で、出荷日と出荷No の間に入る全角の空白。 */
const GAP = String.fromCharCode(0x3000);
const FIELD_NAMES: readonly string[] = Object.keys(EMPTY_FORM);

/** 画面の欄にある誤りを欄の近くに、それ以外（予定がない・番号の上限など）をメッセージ欄に出す。 */
function showFailure(
  result: Result<unknown>,
  screen: MasterScreen,
  setErrors: (errors: readonly ResultError[]) => void,
): void {
  const parts = partitionErrors(result.errors, (f) => FIELD_NAMES.includes(f));
  setErrors(parts.fieldErrors);
  screen.setMessages(parts.general.map((e) => ({ kind: 'error', text: e.message })));
}

/** S-3 の登録・修正・削除の流れ（W3〜W5）。確認 → 保存／削除 → 成功なら一覧を読み直す（BR44.2）。 */
export function useSlipEditor(data: SlipData, screen: MasterScreen): SlipEditor {
  const [state, setState] = useState<State>(() => ({
    form: EMPTY_FORM,
    baseline: EMPTY_FORM,
    selected: null,
    errors: [],
    confirm: null,
  }));
  const guard = useSubmitGuard();
  const patch = (next: Partial<State>) => setState((s) => ({ ...s, ...next }));

  const resetTo = () =>
    patch({ form: EMPTY_FORM, baseline: EMPTY_FORM, selected: null, errors: [], confirm: null });
  const select = (row: SlipRow) => {
    const next = formFromRow(row);
    patch({ form: next, baseline: next, selected: keyOf(row), errors: [], confirm: null });
  };
  const setErrors = (errors: readonly ResultError[]) => patch({ errors });

  const { form } = state;
  const runCreate = async (): Promise<SlipKey | null> => {
    const plan = findPlan(data.plans, form.planId);
    if (plan === undefined || data.displayDate === null) {
      screen.setMessages([{ kind: 'error', text: '選んだ出荷予定がありません。' }]);
      return null;
    }
    const result = await screen.call(
      createSlip({
        shipDate: data.displayDate,
        shipNo: plan.shipNo,
        branchNo: plan.branchNo,
        vehicleNumber: form.vehicleNumber.trim(),
        quantity: form.quantity.trim(),
        departureTime: form.departureTime.trim(),
      }),
    );
    if (!result.ok || result.value === null) {
      showFailure(result, screen, setErrors);
      return null;
    }
    const key = keyOf(result.value);
    screen.setMessages([
      {
        kind: 'success',
        text: `登録しました（出荷日 ${key.shipDate}${GAP}出荷No ${numbersText(key)}${GAP}伝票No ${key.slipNo}）。`,
      },
    ]);
    return key;
  };
  const runUpdate = async (selected: SlipKey): Promise<SlipKey | null> => {
    const result = await screen.call(
      updateSlip(selected, {
        vehicleNumber: form.vehicleNumber.trim(),
        quantity: form.quantity.trim(),
        departureTime: form.departureTime.trim(),
      }),
    );
    if (!result.ok) {
      showFailure(result, screen, setErrors);
      return null;
    }
    screen.success('登録しました。');
    return selected;
  };

  /** 登録・修正のあと: 表示日をその日にして、その行を選んだ状態にする（新しい日なら候補に足す）。 */
  const showSaved = async (key: SlipKey) => {
    const [loaded] = await Promise.all([data.load(key.shipDate, true), data.reloadDates()]);
    const row = loaded?.slips.find((s) => sameKey(s, key));
    if (row === undefined) resetTo();
    else select(row);
  };

  const runSave = async () => {
    const key = state.selected === null ? await runCreate() : await runUpdate(state.selected);
    if (key !== null) await showSaved(key);
  };

  const runDelete = async () => {
    if (state.selected === null) return;
    const result = await screen.call(deleteSlip(state.selected));
    if (!result.ok) {
      screen.showResult(result);
      return;
    }
    screen.success('削除しました。');
    const [loaded] = await Promise.all([
      data.load(data.displayDate ?? undefined, true),
      data.reloadDates(),
    ]);
    // その日の伝票がなくなったら、初めの日（伝票がある一番新しい日、なければ今日）にする。
    if (loaded !== null && loaded.slips.length === 0) await data.load(undefined, true);
    resetTo();
  };

  const guarded = async (run: () => Promise<void>) => {
    patch({ confirm: null });
    await guard.run(run);
  };

  const current = state.selected;
  const selectedRow = current === null ? undefined : data.rows.find((r) => sameKey(r, current));
  // 選んだ行が一覧から外れたとき（日の切り替え・ほかの利用者の削除など）は、選択を解除して新規入力に戻す。
  // 読み込み中は、一覧が入れ替わる途中なので判断しない。
  if (current !== null && selectedRow === undefined && data.state !== 'loading') resetTo();

  return {
    form,
    errors: state.errors,
    selected: state.selected,
    selectedRow,
    confirm: state.confirm,
    dirty: JSON.stringify(state.form) !== JSON.stringify(state.baseline),
    guard,
    setField: (field, value) => patch({ form: { ...form, [field]: value } }),
    pick: select,
    reset: resetTo,
    changeDate: async (date) => {
      await data.load(date);
      resetTo();
    },
    requestSave: () => {
      const issues = checkSlip(form, state.selected !== null);
      patch({ errors: issuesToErrors(issues) });
      if (issues.length > 0) return;
      screen.setMessages([]);
      patch({ confirm: 'save' });
    },
    requestDelete: () => patch({ confirm: 'delete' }),
    cancelConfirm: () => patch({ confirm: null }),
    doSave: () => guarded(runSave),
    doDelete: () => guarded(runDelete),
  };
}
