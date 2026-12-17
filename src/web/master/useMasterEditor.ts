import { useState } from 'react';
import type { Result, ResultError } from '../../shared/result.ts';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';
import type { SubmitGuard } from '../frame/useSubmitGuard.ts';
import { issuesToErrors, partitionErrors } from './clientChecks.ts';
import type { FieldIssue } from './clientChecks.ts';
import type { MasterList, MasterScreen } from './useMasterScreen.ts';

/** 登録・修正・削除の確認の状態。warning は、確認の頭に足す警告（既定は「いいえ」になる）。 */
export type ConfirmState =
  { readonly kind: 'save'; readonly warning?: string } | { readonly kind: 'delete' } | null;

export interface EditorConfig<T, R> {
  readonly empty: T;
  /** 画面に欄がある項目の名前。サーバーの欄ごとの誤りのうち、これに当たるものを欄の近くに出す。 */
  readonly fields: readonly string[];
  readonly fromRow: (row: R) => T;
  /** 送る前の、欄ごとの誤り。 */
  readonly check: (form: T) => readonly FieldIssue[];
  /** selectedKey が null のときは登録（POST）、あるときは修正（PUT）。 */
  readonly save: (selectedKey: string | null, form: T) => Promise<Result<R>>;
  readonly remove: (selectedKey: string) => Promise<Result<unknown>>;
  /** 確認の前に、警告が要るかを調べる（例: ビンの小数桁を減らすとき）。 */
  readonly prepare?: (selectedKey: string | null, form: T, baseline: T) => Promise<string | null>;
}

export interface MasterEditor<T> {
  readonly form: T;
  readonly errors: readonly ResultError[];
  readonly selected: string | null;
  readonly confirm: ConfirmState;
  readonly tableKey: number;
  readonly dirty: boolean;
  readonly guard: SubmitGuard;
  setField<K extends keyof T>(field: K, value: T[K]): void;
  /** 一覧の行を選んだ。識別子の欄は、変更できない状態になる（BR10.4）。 */
  pick(form: T, key: string): void;
  reset(): void;
  requestSave(): Promise<void>;
  requestDelete(): void;
  cancelConfirm(): void;
  doSave(): Promise<void>;
  doDelete(): Promise<void>;
}

interface EditorState<T> {
  readonly form: T;
  readonly baseline: T;
  readonly selected: string | null;
  readonly errors: readonly ResultError[];
  readonly confirm: ConfirmState;
  readonly tableKey: number;
}

type Patch<T> = (next: Partial<EditorState<T>>) => void;

/** 入力の状態（form・選択・誤り・確認）。 */
function useEditorState<T>(empty: T) {
  const [state, setState] = useState<EditorState<T>>({
    form: empty,
    baseline: empty,
    selected: null,
    errors: [],
    confirm: null,
    tableKey: 0,
  });
  const patch: Patch<T> = (next) => setState((s) => ({ ...s, ...next }));
  return { state, patch };
}

/** 保存・削除の実行に必要なものの束。 */
interface Context<T, R> {
  readonly config: EditorConfig<T, R>;
  readonly screen: MasterScreen;
  readonly list: Pick<MasterList<R>, 'reload'>;
  readonly state: EditorState<T>;
  readonly patch: Patch<T>;
  readonly reset: () => void;
}

/** 保存（登録は POST・修正は PUT）。成功なら一覧を読み直し、失敗なら欄ごとに出して入力済みの内容を残す。 */
async function runSave<T, R>(ctx: Context<T, R>): Promise<void> {
  const { config, screen, state, patch } = ctx;
  const result = await screen.call(config.save(state.selected, state.form));
  if (!result.ok || result.value === null) {
    const parts = partitionErrors(result.errors, (f) => config.fields.includes(f));
    patch({ errors: parts.fieldErrors });
    screen.setMessages(parts.general.map((e) => ({ kind: 'error', text: e.message })));
    return;
  }
  screen.setMessages([
    { kind: 'success', text: '登録しました。' },
    ...result.warnings.map((w) => ({ kind: 'warning' as const, text: w.message })),
  ]);
  ctx.list.reload(true);
  if (state.selected === null) {
    ctx.reset();
    return;
  }
  const saved = config.fromRow(result.value);
  patch({ form: saved, baseline: saved, errors: [] });
}

async function runDelete<T, R>(ctx: Context<T, R>): Promise<void> {
  const { config, screen, state } = ctx;
  if (state.selected === null) return;
  const result = await screen.call(config.remove(state.selected));
  if (!result.ok) {
    screen.showResult(result);
    return;
  }
  screen.success('削除しました。');
  ctx.list.reload(true);
  ctx.reset();
}

/**
 * マスタ画面（S-6a・S-6c）に共通の、登録・修正・削除の流れ（W1〜W3）。
 * 確認 → 保存／削除 → 成功なら一覧を読み直し、失敗なら欄ごとに出して入力済みの内容を残す。
 */
export function useMasterEditor<T, R>(
  config: EditorConfig<T, R>,
  screen: MasterScreen,
  list: Pick<MasterList<R>, 'reload'>,
): MasterEditor<T> {
  const { state, patch } = useEditorState(config.empty);
  const guard = useSubmitGuard();
  const { form, selected } = state;

  const reset = () =>
    patch({
      form: config.empty,
      baseline: config.empty,
      selected: null,
      errors: [],
      tableKey: state.tableKey + 1,
    });
  const ctx: Context<T, R> = { config, screen, list, state, patch, reset };

  const requestSave = async () => {
    const issues = config.check(form);
    patch({ errors: issuesToErrors(issues) });
    if (issues.length > 0) return;
    screen.setMessages([]);
    const warning = (await config.prepare?.(selected, form, state.baseline)) ?? null;
    patch({ confirm: warning === null ? { kind: 'save' } : { kind: 'save', warning } });
  };

  const guarded = async (run: (c: Context<T, R>) => Promise<void>) => {
    patch({ confirm: null });
    await guard.run(() => run(ctx));
  };

  return {
    form,
    errors: state.errors,
    selected,
    confirm: state.confirm,
    tableKey: state.tableKey,
    dirty: JSON.stringify(form) !== JSON.stringify(state.baseline),
    guard,
    setField: (field, value) => patch({ form: { ...form, [field]: value } }),
    pick: (row, key) => patch({ form: row, baseline: row, selected: key, errors: [] }),
    reset,
    requestSave,
    requestDelete: () => patch({ confirm: { kind: 'delete' } }),
    cancelConfirm: () => patch({ confirm: null }),
    doSave: () => guarded(runSave),
    doDelete: () => guarded(runDelete),
  };
}
