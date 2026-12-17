import { describe, expect, it } from 'vitest';
import { ToolError } from '../../../tools/common/errors.ts';
import { collectByRanges } from '../../../tools/reconcile/ranges.ts';
import type { FetchRange, FetchOutcome } from '../../../tools/reconcile/ranges.ts';

// 上限（500 伝票）を、偽の取得関数で再現する。伝票は (日付, 出荷No) の組。

interface Slip {
  readonly date: string;
  readonly no: number;
}

const LIMIT = 500;

function fetcherOf(slips: readonly Slip[], calls: FetchRange[] = []) {
  return (range: FetchRange): Promise<FetchOutcome<Slip>> => {
    calls.push(range);
    // 出荷No は 3 桁の文字（001〜999）。同じ桁数なので、文字の順がそのまま数の順になる。
    const from = range.shipNoFrom ?? '001';
    const to = range.shipNoTo ?? '999';
    const hit = slips.filter((s) => {
      const no = String(s.no).padStart(3, '0');
      return s.date >= range.dateFrom && s.date <= range.dateTo && no >= from && no <= to;
    });
    return Promise.resolve(hit.length > LIMIT ? { kind: 'too-many' } : { kind: 'ok', items: hit });
  };
}

function many(date: string, count: number, noOf: (i: number) => number): Slip[] {
  return Array.from({ length: count }, (_, i) => ({ date, no: noOf(i) }));
}

describe('ranges: 上限を超えるときの範囲の分け方', () => {
  it('上限以内なら、1 回で全件を取る（分けない）', async () => {
    const calls: FetchRange[] = [];
    const slips = many('2026-12-01', 10, (i) => i + 1);
    const got = await collectByRanges(['2026-12-01'], fetcherOf(slips, calls));
    expect(got).toHaveLength(10);
    expect(calls).toHaveLength(1);
  });

  it('501 伝票が複数の日にまたがるときは、出荷日で分けて、重複も欠けもなく取れる', async () => {
    const dates = ['2026-12-01', '2026-12-02', '2026-12-03'];
    const slips = dates.flatMap((d, k) => many(d, k === 0 ? 300 : 201, (i) => (i % 999) + 1));
    const got = await collectByRanges(dates, fetcherOf(slips));
    expect(got).toHaveLength(slips.length);
    expect(new Set(got.map((s) => s.date))).toEqual(new Set(dates));
  });

  it('1 日に 501 伝票あるときは、出荷No の範囲で分ける', async () => {
    const slips = many('2026-12-01', 501, (i) => (i % 3) * 300 + 1 + (Math.floor(i / 3) % 300));
    const calls: FetchRange[] = [];
    const got = await collectByRanges(['2026-12-01'], fetcherOf(slips, calls));
    expect(got).toHaveLength(501);
    expect(calls.some((c) => c.shipNoFrom !== undefined)).toBe(true);
    expect(
      calls.filter((c) => c.shipNoFrom !== undefined).every((c) => c.shipNoFrom?.length === 3),
    ).toBe(true);
  });

  it('1 つの出荷No だけで上限を超えるときは、分けられず、データの失敗（3）', async () => {
    const slips = many('2026-12-01', 501, () => 7);
    const error = await collectByRanges(['2026-12-01'], fetcherOf(slips)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).exitCode).toBe(3);
  });

  it('日付がない（伝票が 0 件）ときは、何も取らず、空を返す', async () => {
    const calls: FetchRange[] = [];
    expect(await collectByRanges([], fetcherOf([], calls))).toEqual([]);
    expect(calls).toHaveLength(0);
  });
});
