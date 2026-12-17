// 出力に出せる項目の型（NFR8.77）。値（取引先名・単価・車番・数値）を持つ項目は、ここに置かない。
// 項目を足すのは設計の変更になる。

export interface ImportTableSummary {
  readonly legacy: string;
  readonly read: number;
  readonly target: string;
  readonly written: number;
}

export interface ImportSummary {
  readonly tables: readonly ImportTableSummary[];
  /** 桁の補正（`12.5` → `12.50`）や、空 → 空文字の補正をした個数。列の名前ごと。 */
  readonly paddedByColumn: Readonly<Record<string, number>>;
  readonly elapsedMs: number;
}

export interface ReconcileSummary {
  /** 正解データに含まれ、比べた伝票の数（N）。 */
  readonly slipsCompared: number;
  /** 取り込み先の伝票の数（M）。 */
  readonly slipsInDb: number;
  readonly valuesCompared: number;
  readonly matched: number;
  readonly differences: number;
  /** 比べられなかった伝票・項目の数（帳票が作れない伝票・帳票に出さなかったビンなど）。 */
  readonly notCompared: number;
  /** 警告（帳票に出さなかったビン）が空でない伝票の数。 */
  readonly warningSlips: number;
  /** 全伝票が正解データにあり、各伝票の控えが全項目（complete: true）で、比べた値が 1 件以上あるときだけ true。 */
  readonly fullCoverage: boolean;
  /** 項目が一部のみの伝票の数（控えが `complete: true` でない）。 */
  readonly partialSlips: number;
  /** 正解データの伝票に含まれない小数桁（0〜4）。 */
  readonly uncoveredDecimalPlaces: readonly number[];
  readonly pageMatch?: {
    readonly exactInteger: number;
    readonly legacyFloat32: number;
    readonly skipped: boolean;
  };
  readonly elapsedMs: number;
}

/** 差の 1 件。差の一覧（diffReport.ts）だけが、期待値・実測値を持つ。 */
export type DifferenceKind = 'mismatch' | 'missing-in-truth' | 'missing-in-new';

export interface Difference {
  readonly shipDate: string;
  readonly shipNo: number;
  readonly branchNo: number;
  readonly slipNo: number;
  readonly report: 'unit-weighing' | 'delivery-note' | 'pages';
  readonly item: string;
  readonly batchNo: number | null;
  readonly expected: string;
  readonly actual: string;
  readonly kind: DifferenceKind;
}
