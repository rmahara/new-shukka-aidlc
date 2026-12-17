import type { SlipSheet } from '../../src/shared/report.ts';
import type { Difference } from '../common/summary.ts';
import { slipKeyId } from './truthSchema.ts';
import type { Truth, TruthSlipKey } from './truthSchema.ts';

// ページ分けの比べ。ページ数・ページごとの先頭の行・最後の行・計算式の有無を、整数と真偽の完全一致で比べる（NFR7.55）。
// 2 方式（`exact-integer`・`legacy-float32`）のどちらが、旧アプリの結果に合うかを、全伝票で数える。

export interface PageSignature {
  readonly rowFrom: number;
  readonly rowTo: number;
  readonly showFormula: boolean;
}

export function pagesOf(sheet: SlipSheet): PageSignature[] {
  return sheet.pages.map((p) => ({
    rowFrom: p.rowFrom,
    rowTo: p.rowTo,
    showFormula: p.showFormula,
  }));
}

export function pagesEqual(a: readonly PageSignature[], b: readonly PageSignature[]): boolean {
  return (
    a.length === b.length &&
    a.every((p, i) => {
      const q = b[i];
      return (
        q !== undefined &&
        p.rowFrom === q.rowFrom &&
        p.rowTo === q.rowTo &&
        p.showFormula === q.showFormula
      );
    })
  );
}

export function pagesText(pages: readonly PageSignature[]): string {
  return pages
    .map((p) => String(p.rowFrom) + '-' + String(p.rowTo) + (p.showFormula ? 'F' : ''))
    .join(',');
}

export interface PageMatch {
  readonly exactInteger: number;
  readonly legacyFloat32: number;
  readonly skipped: boolean;
  readonly differences: readonly Difference[];
}

export interface SheetsByFit {
  readonly exactInteger: ReadonlyMap<string, SlipSheet>;
  readonly legacyFloat32: ReadonlyMap<string, SlipSheet>;
}

function pageDifference(key: TruthSlipKey, expected: string, actual: string): Difference {
  return {
    ...key,
    report: 'pages',
    item: 'pages',
    batchNo: null,
    expected,
    actual,
    kind: 'mismatch',
  };
}

/** 正解にページ情報のある伝票だけを、2 方式で比べる。どちらの方式も合わない伝票は、差にする。 */
export function comparePages(truth: Truth, sheets: SheetsByFit): PageMatch {
  const targets = truth.unitWeighing.filter((s) => s.pages !== undefined);
  if (targets.length === 0) {
    return { exactInteger: 0, legacyFloat32: 0, skipped: true, differences: [] };
  }
  let exactInteger = 0;
  let legacyFloat32 = 0;
  const differences: Difference[] = [];
  for (const slip of targets) {
    const id = slipKeyId(slip.key);
    const expected = slip.pages ?? [];
    const exact = sheets.exactInteger.get(id);
    const float = sheets.legacyFloat32.get(id);
    const okExact = exact !== undefined && pagesEqual(expected, pagesOf(exact));
    const okFloat = float !== undefined && pagesEqual(expected, pagesOf(float));
    if (okExact) exactInteger += 1;
    if (okFloat) legacyFloat32 += 1;
    if (!okExact && !okFloat) {
      const actual =
        'exact-integer: ' +
        (exact === undefined ? '-' : pagesText(pagesOf(exact))) +
        '; legacy-float32: ' +
        (float === undefined ? '-' : pagesText(pagesOf(float)));
      differences.push(pageDifference(slip.key, pagesText(expected), actual));
    }
  }
  return { exactInteger, legacyFloat32, skipped: false, differences };
}
