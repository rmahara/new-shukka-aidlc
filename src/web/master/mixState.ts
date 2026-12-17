import { blankToNull } from './decimalText.ts';
import type { Bin, MixLineBody, MixWithLines } from './types.ts';

// 配合の画面（S-6b）の入力の状態。「未反映」の状態は、画面が持つ（サーバーは持たず、BR12.4 で値から確かめる）。
// 10 進の値は文字のまま。

export interface MixHeaderForm {
  readonly mixNumber: string;
  readonly mixName: string;
  readonly volumeSurcharge: string;
  readonly designStrength: string;
  readonly slump: string;
  readonly maxAggregateSize: string;
  readonly cementType: string;
  readonly fineAggregateRatio: string;
  readonly remarks: string;
}

export interface LineForm {
  readonly ratio: string;
  readonly unitQuantity: string;
  readonly tableUnitQuantity: string;
}

export interface MixFormState {
  /** 選んでいる配合の番号。新規入力のときは null。 */
  readonly selected: string | null;
  readonly header: MixHeaderForm;
  readonly lines: Readonly<Record<number, LineForm>>;
  /** 反映済みか（false が「未反映」）。 */
  readonly reflected: boolean;
  /** 保存済み（または新規）の入力の写し。違えば、入力の途中。 */
  readonly baseline: string;
  /** 一覧の選択の表示を消すための印。 */
  readonly tableKey: number;
}

export const BLANK_LINE: LineForm = { ratio: '', unitQuantity: '', tableUnitQuantity: '' };

const EMPTY_HEADER: MixHeaderForm = {
  mixNumber: '',
  mixName: '',
  volumeSurcharge: '',
  designStrength: '',
  slump: '',
  maxAggregateSize: '',
  cementType: '',
  fineAggregateRatio: '',
  remarks: '',
};

export type MixAction =
  | { readonly type: 'reset' }
  | { readonly type: 'load'; readonly mix: MixWithLines }
  | { readonly type: 'header'; readonly field: keyof MixHeaderForm; readonly value: string }
  | {
      readonly type: 'line';
      readonly binNumber: number;
      readonly field: 'ratio' | 'unitQuantity';
      readonly value: string;
    }
  | {
      readonly type: 'reflected';
      readonly tables: readonly { binNumber: number; tableUnitQuantity: string | null }[];
    };

function snapshot(header: MixHeaderForm, lines: Readonly<Record<number, LineForm>>): string {
  return JSON.stringify({ header, lines });
}

export function initialMixState(): MixFormState {
  return {
    selected: null,
    header: EMPTY_HEADER,
    lines: {},
    reflected: true,
    baseline: snapshot(EMPTY_HEADER, {}),
    tableKey: 0,
  };
}

const text = (value: number | string | null): string => (value === null ? '' : String(value));

function fromMix(mix: MixWithLines): Pick<MixFormState, 'header' | 'lines'> {
  const m = mix.mix;
  const lines: Record<number, LineForm> = {};
  for (const l of mix.lines) {
    lines[l.binNumber] = {
      ratio: text(l.ratio),
      unitQuantity: text(l.unitQuantity),
      tableUnitQuantity: text(l.tableUnitQuantity),
    };
  }
  return {
    header: {
      mixNumber: m.mixNumber,
      mixName: m.mixName,
      volumeSurcharge: m.volumeSurcharge,
      designStrength: text(m.designStrength),
      slump: text(m.slump),
      maxAggregateSize: text(m.maxAggregateSize),
      cementType: m.cementType,
      fineAggregateRatio: text(m.fineAggregateRatio),
      remarks: m.remarks,
    },
    lines,
  };
}

export function mixReducer(state: MixFormState, action: MixAction): MixFormState {
  switch (action.type) {
    case 'reset':
      return { ...initialMixState(), tableKey: state.tableKey + 1 };
    case 'load': {
      const loaded = fromMix(action.mix);
      return {
        ...state,
        ...loaded,
        selected: action.mix.mix.mixNumber,
        reflected: true,
        baseline: snapshot(loaded.header, loaded.lines),
      };
    }
    case 'header':
      return { ...state, header: { ...state.header, [action.field]: action.value } };
    case 'line': {
      const current = state.lines[action.binNumber] ?? BLANK_LINE;
      const next = { ...current, [action.field]: action.value };
      // 比率・単位量を変えたら「未反映」（配合表単位量は、反映の結果を出す欄）。
      return { ...state, reflected: false, lines: { ...state.lines, [action.binNumber]: next } };
    }
    case 'reflected': {
      const lines = { ...state.lines };
      for (const t of action.tables) {
        lines[t.binNumber] = {
          ...(lines[t.binNumber] ?? BLANK_LINE),
          tableUnitQuantity: text(t.tableUnitQuantity),
        };
      }
      return { ...state, lines, reflected: true };
    }
  }
}

export const isDirty = (state: MixFormState): boolean =>
  snapshot(state.header, state.lines) !== state.baseline;

/** 使用中のビンの、ビン別の値（画面が送る行は、ビン番号・比率・単位量・配合表単位量だけ。BR12.4）。 */
export function lineBodies(
  bins: readonly Bin[],
  lines: Readonly<Record<number, LineForm>>,
  withTable: boolean,
): readonly MixLineBody[] {
  return bins
    .filter((b) => b.isInUse)
    .map((b) => {
      const l = lines[b.binNumber] ?? BLANK_LINE;
      const base = {
        binNumber: b.binNumber,
        ratio: blankToNull(l.ratio),
        unitQuantity: blankToNull(l.unitQuantity),
      };
      return withTable ? { ...base, tableUnitQuantity: blankToNull(l.tableUnitQuantity) } : base;
    });
}
