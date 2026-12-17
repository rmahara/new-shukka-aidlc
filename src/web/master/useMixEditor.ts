import { useReducer, useState } from 'react';
import type { Dispatch } from 'react';
import type { ResultError } from '../../shared/result.ts';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';
import type { SubmitGuard } from '../frame/useSubmitGuard.ts';
import { createMix, deleteMix, reflectMix, updateMix } from './api.ts';
import { issuesToErrors, partitionErrors } from './clientChecks.ts';
import { isLineField } from './MixLinesTable.tsx';
import { initialMixState, isDirty, lineBodies, mixReducer } from './mixState.ts';
import type { MixAction, MixFormState } from './mixState.ts';
import {
  HEADER_FIELDS,
  REFLECT_FIRST_MESSAGE,
  buildMixBody,
  changedRows,
  checkMixHeader,
  reflectConfirmMessage,
} from './mixRules.ts';
import type { ReflectedRow } from './mixRules.ts';
import type { Bin, MixWithLines } from './types.ts';
import type { MasterList, MasterScreen } from './useMasterScreen.ts';

export type MixConfirm =
  | { readonly kind: 'save' }
  | { readonly kind: 'delete' }
  | { readonly kind: 'reflect'; readonly tables: readonly ReflectedRow[]; readonly message: string }
  | null;

export interface MixEditor {
  readonly state: MixFormState;
  readonly dispatch: Dispatch<MixAction>;
  readonly errors: readonly ResultError[];
  readonly confirm: MixConfirm;
  readonly dirty: boolean;
  readonly guard: SubmitGuard;
  requestSave(): void;
  requestDelete(): void;
  reflect(): Promise<void>;
  cancelConfirm(): void;
  confirmCurrent(): Promise<void>;
  reset(): void;
}

const shownField = (field: string): boolean => HEADER_FIELDS.includes(field) || isLineField(field);

/** 操作の実行に必要なものの束。 */
interface Context {
  readonly screen: MasterScreen;
  readonly list: Pick<MasterList<MixWithLines>, 'reload'>;
  readonly bins: readonly Bin[];
  readonly state: MixFormState;
  readonly dispatch: Dispatch<MixAction>;
  readonly setErrors: (errors: readonly ResultError[]) => void;
  readonly setConfirm: (confirm: MixConfirm) => void;
}

/** 失敗を、画面に欄がある誤り（見出し・ビン別・区分）と、メッセージ欄に分けて出す。 */
function showFailure(ctx: Context, all: readonly ResultError[]): void {
  const parts = partitionErrors(all, shownField);
  ctx.setErrors(parts.fieldErrors);
  ctx.screen.setMessages(parts.general.map((e) => ({ kind: 'error', text: e.message })));
}

async function runSave(ctx: Context): Promise<void> {
  const { state, screen } = ctx;
  const body = buildMixBody(state, ctx.bins);
  const result = await screen.call(
    state.selected === null ? createMix(body) : updateMix(state.selected, body),
  );
  if (!result.ok || result.value === null) {
    showFailure(ctx, result.errors);
    return;
  }
  screen.success('登録しました。');
  ctx.list.reload(true);
  ctx.dispatch(state.selected === null ? { type: 'reset' } : { type: 'load', mix: result.value });
  ctx.setErrors([]);
}

async function runDelete(ctx: Context): Promise<void> {
  if (ctx.state.selected === null) return;
  const result = await ctx.screen.call(deleteMix(ctx.state.selected));
  if (!result.ok) {
    ctx.screen.showResult(result);
    return;
  }
  ctx.screen.success('削除しました。');
  ctx.list.reload(true);
  ctx.dispatch({ type: 'reset' });
  ctx.setErrors([]);
}

/** 反映（保存しない）。変わる行があるときは、確認してから欄に出す。 */
async function runReflect(ctx: Context): Promise<void> {
  const { state } = ctx;
  const lines = lineBodies(ctx.bins, state.lines, false);
  const result = await ctx.screen.call(reflectMix(state.selected ?? '', lines));
  if (!result.ok || result.value === null) {
    showFailure(ctx, result.errors);
    return;
  }
  ctx.screen.setMessages([]);
  ctx.setErrors([]);
  const tables = result.value.tableUnitQuantities;
  const changed = changedRows(tables, state);
  if (changed.length === 0) ctx.dispatch({ type: 'reflected', tables });
  else {
    const message = reflectConfirmMessage(changed, ctx.bins);
    ctx.setConfirm({ kind: 'reflect', tables, message });
  }
}

/** 配合の登録・修正・削除・反映の流れ（W3・W4）。 */
export function useMixEditor(
  screen: MasterScreen,
  list: Pick<MasterList<MixWithLines>, 'reload'>,
  bins: readonly Bin[],
): MixEditor {
  const [state, dispatch] = useReducer(mixReducer, undefined, initialMixState);
  const [errors, setErrors] = useState<readonly ResultError[]>([]);
  const [confirm, setConfirm] = useState<MixConfirm>(null);
  const guard = useSubmitGuard();
  const ctx: Context = { screen, list, bins, state, dispatch, setErrors, setConfirm };

  const requestSave = () => {
    // 反映していないままの変更は、確認の前に止める（AC2.2.5。サーバーも BR12.4 で止める）。
    if (!state.reflected) {
      screen.setMessages([{ kind: 'error', text: REFLECT_FIRST_MESSAGE }]);
      return;
    }
    const issues = checkMixHeader(state.header, state.selected === null);
    setErrors(issuesToErrors(issues));
    if (issues.length > 0) return;
    screen.setMessages([]);
    setConfirm({ kind: 'save' });
  };

  const confirmCurrent = async () => {
    const current = confirm;
    setConfirm(null);
    if (current?.kind === 'save') await guard.run(() => runSave(ctx));
    else if (current?.kind === 'delete') await guard.run(() => runDelete(ctx));
    else if (current?.kind === 'reflect') dispatch({ type: 'reflected', tables: current.tables });
  };

  return {
    state,
    dispatch,
    errors,
    confirm,
    dirty: isDirty(state),
    guard,
    requestSave,
    requestDelete: () => setConfirm({ kind: 'delete' }),
    reflect: () => runReflect(ctx),
    cancelConfirm: () => setConfirm(null),
    confirmCurrent,
    reset: () => {
      dispatch({ type: 'reset' });
      setErrors([]);
    },
  };
}
