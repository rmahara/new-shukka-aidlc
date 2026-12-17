import { useCallback, useEffect, useEffectEvent, useState } from 'react';
import type { ResultError } from '../../shared/result.ts';
import type { UnitWeighingReport } from '../../shared/report.ts';
import { useSubmitGuard } from '../frame/useSubmitGuard.ts';
import type { MasterScreen } from '../master/useMasterScreen.ts';
import { getCriteria, getUnitWeighing, listSlipDates, saveCriteria } from './api.ts';
import type { CriteriaValue } from './api.ts';
import { checkCondition, checkCriteria, LOAD_FAILED_MESSAGE } from './reportChecks.ts';
import type { CriteriaText } from './reportChecks.ts';

export type Preview =
  | { readonly kind: 'none' }
  | { readonly kind: 'creating' }
  | { readonly kind: 'empty' }
  | { readonly kind: 'failed'; readonly messages: readonly string[] }
  | { readonly kind: 'shown'; readonly report: UnitWeighingReport };

export interface ConditionText {
  shipDateFrom: string;
  shipDateTo: string;
  shipNoFrom: string;
  shipNoTo: string;
  printCriteria: boolean;
}

const EMPTY_CRITERIA: CriteriaText = {
  cementThreshold: '',
  admixtureThreshold: '',
  waterThreshold: '',
  fineAggregateThreshold: '',
  coarseAggregateThreshold: '',
  chemicalThreshold: '',
  differenceDigits: '',
};

function todayText(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function criteriaText(value: CriteriaValue): CriteriaText {
  return { ...value, differenceDigits: String(value.differenceDigits) };
}

export interface UnitWeighingState {
  readonly loading: boolean;
  /** 初期値の読み込みの失敗の文（独立。なければ空）。 */
  readonly loadErrors: readonly string[];
  readonly condition: ConditionText;
  readonly criteria: CriteriaText;
  readonly errors: readonly ResultError[];
  readonly preview: Preview;
  readonly pending: boolean;
  setCondition(next: ConditionText): void;
  setCriteria(next: CriteriaText): void;
  reload(): void;
  createPreview(): Promise<void>;
}

/** S-5 の状態: 初期値の読み込み → 入力中 → 作成中 → 空／失敗／表示（BR61・BR66.1）。 */
export function useUnitWeighing(screen: MasterScreen): UnitWeighingState {
  const [loading, setLoading] = useState(true);
  const [loadErrors, setLoadErrors] = useState<readonly string[]>([]);
  const [condition, setCondition] = useState<ConditionText>({
    shipDateFrom: '',
    shipDateTo: '',
    shipNoFrom: '',
    shipNoTo: '',
    printCriteria: true,
  });
  const [criteria, setCriteria] = useState<CriteriaText>(EMPTY_CRITERIA);
  const [errors, setErrors] = useState<readonly ResultError[]>([]);
  const [preview, setPreview] = useState<Preview>({ kind: 'none' });
  const guard = useSubmitGuard();
  const { call } = screen;

  const [version, setVersion] = useState(0);
  const fetchInitial = useEffectEvent(() =>
    Promise.all([call(listSlipDates()), call(getCriteria())]),
  );

  // 初期値は、出荷日（u5）と基準（u3）を一緒に読む。どちらの失敗も、別々に知らせる（既定値で隠さない）。
  useEffect(() => {
    let cancelled = false;
    void fetchInitial().then(([dates, loaded]) => {
      if (cancelled) return;
      const problems: string[] = [];
      if (dates.ok && dates.value !== null) {
        const sorted = [...dates.value].sort();
        const first = sorted[0] ?? todayText();
        const last = sorted[sorted.length - 1] ?? todayText();
        setCondition((c) => ({ ...c, shipDateFrom: first, shipDateTo: last }));
      } else {
        problems.push(`出荷日の初期値を${LOAD_FAILED_MESSAGE}`);
      }
      if (loaded.ok && loaded.value !== null) setCriteria(criteriaText(loaded.value));
      else problems.push(`合否判定基準を${LOAD_FAILED_MESSAGE}`);
      setLoadErrors(problems);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [version]);

  const reload = useCallback(() => {
    setLoading(true);
    setVersion((v) => v + 1);
  }, []);

  const create = useCallback(async () => {
    setErrors([]);
    const checked = checkCondition(condition);
    const criteriaChecked = screen.isAdmin ? checkCriteria(criteria) : null;
    const problems = [...checked.errors, ...(criteriaChecked?.errors ?? [])];
    if (problems.length > 0 || !checked.ok || checked.value === null) {
      setErrors(problems);
      return;
    }
    if (criteriaChecked !== null && criteriaChecked.value !== null) {
      // 管理者だけ、先に基準を保存する（BR61.3）。失敗したら、欄ごとに知らせて終わる。
      const saved = await call(saveCriteria(criteriaChecked.value));
      if (!saved.ok) {
        setErrors(saved.errors);
        return;
      }
    }
    setPreview({ kind: 'creating' });
    const result = await call(getUnitWeighing(checked.value));
    if (result.ok && result.value !== null) {
      setPreview(
        result.value.slipCount === 0 ? { kind: 'empty' } : { kind: 'shown', report: result.value },
      );
      return;
    }
    const fieldErrors = result.errors.filter((e) => e.field !== '');
    if (fieldErrors.length > 0) {
      setErrors(fieldErrors);
      setPreview({ kind: 'none' });
      return;
    }
    setPreview({ kind: 'failed', messages: result.errors.map((e) => e.message) });
  }, [call, condition, criteria, screen.isAdmin]);

  return {
    loading,
    loadErrors,
    condition,
    criteria,
    errors,
    preview,
    pending: guard.pending,
    setCondition,
    setCriteria,
    reload,
    createPreview: async () => {
      await guard.run(create);
    },
  };
}
