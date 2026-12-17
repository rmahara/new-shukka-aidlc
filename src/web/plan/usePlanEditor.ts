import { useState } from 'react';
import type { Result, ResultError } from '../../shared/result.ts';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';
import type { SubmitGuard } from '../frame/useSubmitGuard.ts';
import { issuesToErrors, partitionErrors } from '../master/clientChecks.ts';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import { createPlan, deletePlan, updatePlan } from './api.ts';
import {
  EMPTY_FORM,
  checkPlan,
  emptyForm,
  formFromRow,
  keyOf,
  numbersText,
  sameKey,
} from './planChecks.ts';
import type { PlanData } from './usePlanData.ts';
import type { PlanForm, PlanKey, PlanRow } from './types.ts';

export type PlanConfirm = 'save' | 'delete' | null;

export interface PlanEditor {
  readonly form: PlanForm;
  readonly errors: readonly ResultError[];
  readonly selected: PlanKey | null;
  readonly confirm: PlanConfirm;
  /** 入力の途中か（画面を離れるときの確認に使う）。 */
  readonly dirty: boolean;
  readonly guard: SubmitGuard;
  setField<K extends keyof PlanForm>(field: K, value: PlanForm[K]): void;
  /** 一覧の行を選んだ。出荷日・契約・配合は、読み取りだけになる（BR33.1）。 */
  pick(row: PlanRow): void;
  reset(): void;
  /** 表示する出荷日を変える。入力欄は新規入力に戻る（BR35.2）。 */
  changeDate(date: string): Promise<void>;
  requestSave(): void;
  requestDelete(): void;
  cancelConfirm(): void;
  doSave(): Promise<void>;
  doDelete(): Promise<void>;
}

interface State {
  readonly form: PlanForm;
  readonly baseline: PlanForm;
  readonly selected: PlanKey | null;
  readonly errors: readonly ResultError[];
  readonly confirm: PlanConfirm;
  /** 開いた直後の新規入力: 出荷日の欄は、表示している日に合わせる（手で触るまで）。 */
  readonly followDate: boolean;
}

/** 旧システムの知らせの文で、出荷日と出荷No の間に入る全角の空白。 */
const GAP = String.fromCharCode(0x3000);
const FIELD_NAMES: readonly string[] = Object.keys(EMPTY_FORM);

/** 画面の欄にある誤りを欄の近くに、それ以外（重複・上限・登録済みでない契約など）をメッセージ欄に出す。 */
function showFailure(
  result: Result<unknown>,
  screen: MasterScreen,
  setErrors: (errors: readonly ResultError[]) => void,
): void {
  const parts = partitionErrors(result.errors, (f) => FIELD_NAMES.includes(f));
  setErrors(parts.fieldErrors);
  screen.setMessages(parts.general.map((e) => ({ kind: 'error', text: e.message })));
}

/** S-2 の登録・修正・削除の流れ（W3〜W5）。確認 → 保存／削除 → 成功なら一覧を読み直す（BR35.2）。 */
export function usePlanEditor(data: PlanData, screen: MasterScreen): PlanEditor {
  const [state, setState] = useState<State>(() => ({
    form: EMPTY_FORM,
    baseline: EMPTY_FORM,
    selected: null,
    errors: [],
    confirm: null,
    followDate: true,
  }));
  const guard = useSubmitGuard();
  const patch = (next: Partial<State>) => setState((s) => ({ ...s, ...next }));

  const resetTo = (date: string | null) => {
    const fresh = emptyForm(date);
    patch({
      form: fresh,
      baseline: fresh,
      selected: null,
      errors: [],
      confirm: null,
      followDate: false,
    });
  };
  const select = (row: PlanRow) => {
    const next = formFromRow(row);
    patch({
      form: next,
      baseline: next,
      selected: keyOf(row),
      errors: [],
      confirm: null,
      followDate: false,
    });
  };
  const setErrors = (errors: readonly ResultError[]) => patch({ errors });

  const form = state.followDate ? { ...state.form, shipDate: data.displayDate ?? '' } : state.form;
  const runSave = async () => {
    const { selected } = state;
    const result =
      selected === null
        ? await screen.call(createPlan(trimmedForm(form)))
        : await screen.call(
            updatePlan(selected, {
              plannedQuantity: form.plannedQuantity.trim(),
              startTime: form.startTime.trim(),
              remarks: form.remarks,
            }),
          );
    if (!result.ok || result.value === null) {
      showFailure(result, screen, setErrors);
      return;
    }
    const key = keyOf(result.value);
    screen.setMessages([
      {
        kind: 'success',
        text:
          selected === null
            ? `登録しました（出荷日 ${key.shipDate}${GAP}出荷No ${numbersText(key)}）。`
            : '登録しました。',
      },
      ...result.warnings.map((w) => ({ kind: 'warning' as const, text: w.message })),
    ]);
    await showSaved(key);
  };

  /** 登録・修正のあと: 表示日をその日にして、その行を選んだ状態にする（新しい日なら候補に足す）。 */
  const showSaved = async (key: PlanKey) => {
    const [loaded] = await Promise.all([data.load(key.shipDate, true), data.reloadDates()]);
    const row = loaded?.plans.find((p) => sameKey(p, key));
    if (row === undefined) resetTo(key.shipDate);
    else select(row);
  };

  const runDelete = async () => {
    if (state.selected === null) return;
    const result = await screen.call(deletePlan(state.selected));
    if (!result.ok) {
      screen.showResult(result);
      return;
    }
    screen.success('削除しました。');
    const [loaded] = await Promise.all([
      data.load(data.displayDate ?? undefined, true),
      data.reloadDates(),
    ]);
    // その日の予定がなくなったら、初めの日（今日があれば今日、なければ一番新しい日）にする。
    const next =
      loaded !== null && loaded.plans.length === 0 ? await data.load(undefined, true) : loaded;
    resetTo(next?.shipDate ?? null);
  };

  const guarded = async (run: () => Promise<void>) => {
    patch({ confirm: null });
    await guard.run(run);
  };

  return {
    form,
    errors: state.errors,
    selected: state.selected,
    confirm: state.confirm,
    dirty: JSON.stringify(state.form) !== JSON.stringify(state.baseline),
    guard,
    setField: (field, value) =>
      patch({
        form: { ...form, [field]: value },
        followDate: state.followDate && field !== 'shipDate',
      }),
    pick: select,
    reset: () => resetTo(data.displayDate),
    changeDate: async (date) => {
      const loaded = await data.load(date);
      resetTo(loaded?.shipDate ?? date);
    },
    requestSave: () => {
      const issues = checkPlan(form, state.selected !== null);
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

function trimmedForm(form: PlanForm): PlanForm {
  return {
    shipDate: form.shipDate.trim(),
    contractCode: form.contractCode.trim(),
    mixNumber: form.mixNumber.trim(),
    plannedQuantity: form.plannedQuantity.trim(),
    startTime: form.startTime.trim(),
    remarks: form.remarks,
  };
}
