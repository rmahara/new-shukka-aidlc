import { describe, expect, it } from 'vitest';
import { parseImportArgs, parseReconcileArgs } from '../../../tools/common/args.ts';
import { ToolError } from '../../../tools/common/errors.ts';
import { EXIT } from '../../../tools/common/exitCodes.ts';

function usageCode(run: () => unknown): number | undefined {
  try {
    run();
  } catch (error: unknown) {
    return error instanceof ToolError ? error.exitCode : undefined;
  }
  return undefined;
}

describe('引数と環境変数の読み込み', () => {
  it('引数も環境変数もなければ、使い方の誤り（終了コード 2）になる', () => {
    expect(usageCode(() => parseImportArgs([], {}))).toBe(EXIT.usage);
    expect(usageCode(() => parseReconcileArgs([], {}))).toBe(EXIT.usage);
  });

  it('未知の引数は、使い方の誤りになる', () => {
    expect(
      usageCode(() => parseImportArgs(['--legacy', 'a', '--target', 'b', '--nothing'], {})),
    ).toBe(EXIT.usage);
    expect(usageCode(() => parseReconcileArgs(['--unknown'], {}))).toBe(EXIT.usage);
  });

  it('--help は、何も読まずに help を返す', () => {
    expect(parseImportArgs(['--help'], {})).toEqual({ kind: 'help' });
    expect(parseReconcileArgs(['--help'], {})).toEqual({ kind: 'help' });
  });

  it('引数が環境変数に勝つ', () => {
    const args = parseImportArgs(['--legacy', 'from-arg.db', '--target', 't.db'], {
      SHUKKA_LEGACY_DB: 'from-env.db',
      SHUKKA_IMPORT_TARGET: 'env-target.db',
    });
    expect(args).toMatchObject({ kind: 'run', legacyPath: 'from-arg.db', targetPath: 't.db' });
  });

  it('環境変数だけでも、パスが決まる', () => {
    const args = parseReconcileArgs([], {
      SHUKKA_IMPORT_TARGET: 'env-target.db',
      SHUKKA_TRUTH: 'env-truth.json',
    });
    expect(args).toMatchObject({ targetPath: 'env-target.db', truthPath: 'env-truth.json' });
  });

  it('import: フラグの有無が、そのまま入る', () => {
    const base = ['--legacy', 'a', '--target', 'b'];
    expect(parseImportArgs(base, {})).toMatchObject({
      confirmedFictional: false,
      expectSampleCounts: false,
    });
    expect(
      parseImportArgs([...base, '--confirmed-fictional', '--expect-sample-counts'], {}),
    ).toMatchObject({ confirmedFictional: true, expectSampleCounts: true });
  });

  it('reconcile: 任意の引数とフラグが入る', () => {
    const args = parseReconcileArgs(
      ['--target', 't', '--truth', 'x', '--truth-recheck', 'y', '--report', 'r', '--allow-partial'],
      {},
    );
    expect(args).toMatchObject({
      truthRecheckPath: 'y',
      reportPath: 'r',
      allowPartial: true,
    });
  });

  it('値のない --legacy や、空のパスは、使い方の誤りになる', () => {
    expect(usageCode(() => parseImportArgs(['--legacy'], {}))).toBe(EXIT.usage);
    expect(usageCode(() => parseImportArgs(['--legacy', '', '--target', 'b'], {}))).toBe(
      EXIT.usage,
    );
  });

  it('既定のパスを持たない（空の環境変数は、未設定と同じ）', () => {
    expect(
      usageCode(() => parseImportArgs([], { SHUKKA_LEGACY_DB: '', SHUKKA_IMPORT_TARGET: '' })),
    ).toBe(EXIT.usage);
  });
});
