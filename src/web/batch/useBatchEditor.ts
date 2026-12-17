import { useCallback, useEffect, useRef, useState } from 'react';
import type { Result, ResultError } from '../../shared/result.ts';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';
import type { SubmitGuard } from '../frame/useSubmitGuard.ts';
import { issuesToErrors, partitionErrors } from '../master/clientChecks.ts';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import { createBatch, deleteBatch, getBatch, updateBatch } from './api.ts';
import { NO_SLIP_MESSAGE, checkBatch, checkLine, lineField } from './batchChecks.ts';
import {
  EMPTY_LINE,
  blankForm,
  blankLines,
  findSlip,
  formFromDetail,
  keyOf,
  lineBodies,
  linesFromDetail,
  numbersText,
  sameKey,
} from './batchLines.ts';
import type { BatchData } from './useBatchData.ts';
import type {
  BatchDetailValue,
  BatchForm,
  BatchKey,
  BatchListValue,
  BatchRow,
  BinInfo,
  LineForm,
  LineForms,
} from './types.ts';

export type BatchConfirm = 'save' | 'delete' | null;

export interface BatchEditor {
  readonly form: BatchForm;
  readonly lines: LineForms;
  readonly bins: readonly BinInfo[];
  readonly errors: readonly ResultError[];
  readonly selected: BatchKey | null;
  /** 見るだけの状態（バッチを選んでおらず、新規入力でもない。入力欄は空で入力できない。AC5.2.4）。 */
  readonly viewOnly: boolean;
  readonly confirm: BatchConfirm;
  /** 入力の途中か（画面を離れるときの確認に使う）。 */
  readonly dirty: boolean;
  readonly guard: SubmitGuard;
  setField<K extends keyof BatchForm>(field: K, value: BatchForm[K]): void;
  setLine(binNumber: number, name: keyof LineForm, value: string): void;
  pick(row: BatchRow): Promise<void>;
  /** 「新規入力に戻す」。その日の伝票がなければ案内を出して、見るだけのまま（AC5.2.2）。 */
  startNew(): void;
  /** 表示する出荷日を変える。その日の先頭のバッチを表示する（なければ空で見るだけ）。 */
  changeDate(date: string): Promise<void>;
  /** 一覧を読み直す。その日の先頭のバッチを表示する。 */
  reload(): Promise<void>;
  requestSave(): void;
  requestDelete(): void;
  cancelConfirm(): void;
  doSave(): Promise<void>;
  doDelete(): Promise<void>;
}

interface State {
  /** null は「まだ触っていない新規入力」。表示の元は、読んだ一覧の初期値。 */
  readonly form: BatchForm | null;
  readonly lines: LineForms | null;
  readonly selected: BatchKey | null;
  readonly detail: BatchDetailValue | null;
  readonly errors: readonly ResultError[];
  readonly confirm: BatchConfirm;
  readonly touched: boolean;
  /** 新規入力の状態（「新規入力に戻す」を押した）。 */
  readonly creating: boolean;
}

const INITIAL: State = {
  form: null,
  lines: null,
  selected: null,
  detail: null,
  errors: [],
  confirm: null,
  touched: false,
  creating: false,
};

const GAP = String.fromCharCode(0x3000);
const FORM_FIELDS: readonly string[] = [
  'slipId',
  'batchNo',
  'dailyBatchCount',
  'weighTime',
  'batchVolume',
];
const LINE_ERROR = /^lines\[(\d+)\]\.(\w+)$/;

function formOf(state: State, list: BatchListValue | null): BatchForm {
  return state.form ?? blankForm(list?.slips ?? [], list?.nextDailyBatchCount ?? null);
}

function binsOf(state: State, list: BatchListValue | null): readonly BinInfo[] {
  return state.detail?.bins ?? list?.bins ?? [];
}

/** サーバーの `lines[i].name` を、画面の欄の名前（ビン番号の行）に直す。 */
function mapFieldNames(
  errors: readonly ResultError[],
  bins: readonly BinInfo[],
): readonly ResultError[] {
  return errors.map((e) => {
    const match = LINE_ERROR.exec(e.field);
    const bin = match === null ? undefined : bins[Number(match[1])];
    if (match === null || bin === undefined) return e;
    return { ...e, field: lineField(bin.binNumber, match[2] as keyof LineForm) };
  });
}

function isShown(field: string): boolean {
  return FORM_FIELDS.includes(field) || field.startsWith('line-');
}

/**
 * 1 つの欄の入力で、その行だけを調べ直す（NFR9.19）。誤りを出している行だけが対象（出していない行は、押したときの全行の検査まで調べない）。
 */
function recheckRow(
  state: State,
  list: BatchListValue | null,
  binNumber: number,
  row: LineForm,
): readonly ResultError[] {
  const prefix = `line-${binNumber}-`;
  const bin = binsOf(state, list).find((b) => b.binNumber === binNumber);
  if (bin === undefined || !state.errors.some((e) => e.field.startsWith(prefix)))
    return state.errors;
  const saved = state.detail === null ? undefined : linesFromDetail(state.detail)[binNumber];
  const others = state.errors.filter((e) => !e.field.startsWith(prefix));
  return [...others, ...issuesToErrors(checkLine(bin, row, saved))];
}

/** S-4 の登録・修正・削除の流れ。確認 → 保存／削除 → 成功なら一覧を読み直す。 */
export function useBatchEditor(data: BatchData, screen: MasterScreen): BatchEditor {
  const [state, setState] = useState<State>(INITIAL);
  const guard = useSubmitGuard();
  const listRef = useRef<BatchListValue | null>(null);
  const stateRef = useRef<State>(INITIAL);
  useEffect(() => {
    listRef.current = data.list;
    stateRef.current = state;
  });
  const patch = useCallback((next: Partial<State>) => setState((s) => ({ ...s, ...next })), []);

  const { list } = data;
  const viewOnly = state.selected === null && !state.creating;
  const bins = binsOf(state, list);
  const form = viewOnly ? blankForm([], null) : formOf(state, list);
  const lines = viewOnly ? blankLines(bins) : (state.lines ?? blankLines(bins));
  const resetTo = useCallback(() => setState(INITIAL), []);

  const setField = useCallback(
    <K extends keyof BatchForm>(field: K, value: BatchForm[K]) =>
      setState((s) => {
        const base = formOf(s, listRef.current);
        const next = { ...base, [field]: value };
        const choice =
          field === 'slipId' ? findSlip(listRef.current?.slips ?? [], value) : undefined;
        const form2 =
          choice === undefined || s.selected !== null
            ? next
            : { ...next, batchNo: choice.nextBatchNo === null ? '' : String(choice.nextBatchNo) };
        return { ...s, form: form2, touched: true };
      }),
    [],
  );

  const setLine = useCallback((binNumber: number, name: keyof LineForm, value: string) => {
    const s = stateRef.current;
    const current = s.lines ?? blankLines(binsOf(s, listRef.current));
    const row = { ...(current[binNumber] ?? EMPTY_LINE), [name]: value };
    const errors = recheckRow(s, listRef.current, binNumber, row);
    setState((prev) => ({
      ...prev,
      lines: { ...(prev.lines ?? blankLines(binsOf(prev, listRef.current))), [binNumber]: row },
      errors,
      touched: true,
    }));
  }, []);

  const showFailure = (result: Result<unknown>) => {
    const mapped = mapFieldNames(result.errors, bins);
    const parts = partitionErrors(mapped, isShown);
    patch({ errors: parts.fieldErrors });
    screen.setMessages(parts.general.map((e) => ({ kind: 'error', text: e.message })));
  };

  /** その日の先頭のバッチ（計量時刻の一番早いもの）を表示する。なければ入力欄を空にする（BR54.3・AC5.2.4）。 */
  const showFirst = async (loaded: BatchListValue | null): Promise<void> => {
    const first = loaded?.batches[0];
    if (first === undefined) resetTo();
    else await pick(first);
  };

  /** 保存・削除の相手がもうない（ほかの利用者が削除した）とき: 一覧を読み直し、選択を外す。 */
  const dropGone = async (result: Result<unknown>) => {
    screen.showResult(result);
    await showFirst(await data.load(list?.shipDate, true));
  };

  const pick = async (row: BatchRow): Promise<void> => {
    const result = await screen.call(getBatch(keyOf(row)));
    if (!result.ok || result.value === null) {
      if (result.errors[0]?.kind === 'not_found') await dropGone(result);
      else screen.showResult(result);
      return;
    }
    const detail = result.value;
    setState({
      ...INITIAL,
      form: formFromDetail(detail),
      lines: linesFromDetail(detail),
      selected: keyOf(row),
      detail,
    });
  };

  const bodyBase = () => ({
    dailyBatchCount: Number.parseInt(form.dailyBatchCount.trim(), 10),
    weighTime: form.weighTime.trim(),
    batchVolume: form.batchVolume.trim(),
    lines: lineBodies(bins, lines),
  });

  const runCreate = async (): Promise<BatchKey | null> => {
    const slip = findSlip(list?.slips ?? [], form.slipId);
    if (slip === undefined) {
      screen.setMessages([{ kind: 'error', text: '選んだ伝票がありません。' }]);
      return null;
    }
    const result = await screen.call(
      createBatch({
        shipDate: slip.shipDate,
        shipNo: slip.shipNo,
        branchNo: slip.branchNo,
        slipNo: slip.slipNo,
        batchNo: Number.parseInt(form.batchNo.trim(), 10),
        ...bodyBase(),
      }),
    );
    if (!result.ok || result.value === null) {
      showFailure(result);
      return null;
    }
    const key = result.value;
    screen.setMessages([
      {
        kind: 'success',
        text: `登録しました（出荷日 ${key.shipDate}${GAP}出荷No ${numbersText(key)}${GAP}伝票No ${key.slipNo}${GAP}バッチ数 ${key.batchNo}）。`,
      },
    ]);
    return key;
  };

  const runUpdate = async (selected: BatchKey): Promise<BatchKey | null> => {
    const result = await screen.call(updateBatch(selected, bodyBase()));
    if (!result.ok) {
      if (result.errors[0]?.kind === 'not_found') await dropGone(result);
      else showFailure(result);
      return null;
    }
    screen.success('登録しました。');
    return selected;
  };

  /** 登録・修正のあと: 表示日をその日にして、その行を選んだ状態にする。 */
  const showSaved = async (key: BatchKey) => {
    const loaded = await data.load(key.shipDate, true);
    const row = loaded?.batches.find((b) => sameKey(b, key));
    if (row === undefined) resetTo();
    else await pick(row);
  };

  const runSave = async () => {
    const key = state.selected === null ? await runCreate() : await runUpdate(state.selected);
    if (key !== null) await showSaved(key);
  };

  const runDelete = async () => {
    if (state.selected === null) return;
    const result = await screen.call(deleteBatch(state.selected));
    if (!result.ok) {
      if (result.errors[0]?.kind === 'not_found') await dropGone(result);
      else screen.showResult(result);
      return;
    }
    screen.success('削除しました。');
    const loaded = await data.load(list?.shipDate, true);
    // その日の動荷重がなくなっても、伝票がある日のまま表示する（伝票の選択肢は残る）。
    await showFirst(loaded ?? (await data.load(undefined, true)));
  };

  const guarded = async (run: () => Promise<void>) => {
    patch({ confirm: null });
    await guard.run(run);
  };

  // 画面を開いたとき: 最初に読めた一覧の、先頭のバッチを表示する（なければ空）。
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || data.list === null) return;
    opened.current = true;
    const first = data.list.batches[0];
    if (first !== undefined) void pick(first);
  });

  // 選んだバッチが一覧から外れたとき（日の切り替え・読み直し・ほかの利用者の削除）は、選択を解除して新規入力に戻す。
  // 読み込み中は、一覧が入れ替わる途中なので判断しない。
  const current = state.selected;
  if (
    current !== null &&
    data.state !== 'loading' &&
    list !== null &&
    !list.batches.some((b) => sameKey(b, current))
  ) {
    resetTo();
  }

  return {
    form,
    lines,
    bins,
    errors: state.errors,
    selected: state.selected,
    viewOnly,
    confirm: state.confirm,
    dirty: state.touched,
    guard,
    setField,
    setLine,
    pick,
    startNew: () => {
      if ((list?.slips.length ?? 0) === 0) {
        screen.setMessages([{ kind: 'info', text: NO_SLIP_MESSAGE }]);
        return;
      }
      screen.setMessages([]);
      setState({ ...INITIAL, creating: true });
    },
    changeDate: async (date) => {
      await showFirst(await data.load(date));
    },
    reload: async () => {
      await showFirst(await data.load(list?.shipDate));
    },
    requestSave: () => {
      if (viewOnly) return;
      const saved = state.detail === null ? {} : linesFromDetail(state.detail);
      const issues = checkBatch(form, bins, lines, state.selected !== null, saved);
      const errors = issuesToErrors(issues);
      const parts = partitionErrors(errors, isShown);
      patch({ errors: parts.fieldErrors });
      screen.setMessages(parts.general.map((e) => ({ kind: 'error', text: e.message })));
      if (issues.length > 0) return;
      patch({ confirm: 'save' });
    },
    requestDelete: () => patch({ confirm: 'delete' }),
    cancelConfirm: () => patch({ confirm: null }),
    doSave: () => guarded(runSave),
    doDelete: () => guarded(runDelete),
  };
}
