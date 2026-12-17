import { parseArgs } from 'node:util';
import { z } from 'zod';
import { usageError } from './errors.ts';

// 引数と環境変数の読み込み。既定のパスは持たない。環境変数は引数より弱い。
// 引数はパス・フラグだけで、整数の引数は持たない（N6。文字から数への変換を書かない）。

type Env = Readonly<Record<string, string | undefined>>;

export interface ImportArgs {
  readonly kind: 'run';
  readonly legacyPath: string;
  readonly targetPath: string;
  readonly confirmedFictional: boolean;
  readonly expectSampleCounts: boolean;
}

export interface ReconcileArgs {
  readonly kind: 'run';
  readonly targetPath: string;
  readonly truthPath: string;
  readonly truthRecheckPath: string | undefined;
  readonly reportPath: string | undefined;
  readonly allowPartial: boolean;
}

export interface HelpArgs {
  readonly kind: 'help';
}

const pathText = z.string().min(1).max(4096);

function readOptions<T extends Record<string, { type: 'string' | 'boolean' }>>(
  argv: readonly string[],
  options: T,
  table: string,
) {
  try {
    return parseArgs({ args: [...argv], options, strict: true, allowPositionals: false }).values;
  } catch {
    // 未知の引数・値の欠け。例外の文は読まない（値を含みうる）。
    throw usageError(table);
  }
}

/** 引数 → 環境変数の順に、パスを 1 つ決める。どちらもなければ使い方の誤り。 */
function pathOf(arg: unknown, envValue: string | undefined, table: string): string {
  const candidate = typeof arg === 'string' ? arg : envValue;
  const parsed = pathText.safeParse(candidate);
  if (!parsed.success) throw usageError(table);
  return parsed.data;
}

function optionalPath(arg: unknown, table: string): string | undefined {
  if (arg === undefined) return undefined;
  const parsed = pathText.safeParse(arg);
  if (!parsed.success) throw usageError(table);
  return parsed.data;
}

export function parseImportArgs(argv: readonly string[], env: Env): ImportArgs | HelpArgs {
  const values = readOptions(
    argv,
    {
      legacy: { type: 'string' },
      target: { type: 'string' },
      'confirmed-fictional': { type: 'boolean' },
      'expect-sample-counts': { type: 'boolean' },
      help: { type: 'boolean' },
    },
    'args',
  );
  if (values.help === true) return { kind: 'help' };
  return {
    kind: 'run',
    legacyPath: pathOf(values.legacy, env['SHUKKA_LEGACY_DB'], 'args'),
    targetPath: pathOf(values.target, env['SHUKKA_IMPORT_TARGET'], 'args'),
    confirmedFictional: values['confirmed-fictional'] === true,
    expectSampleCounts: values['expect-sample-counts'] === true,
  };
}

export function parseReconcileArgs(argv: readonly string[], env: Env): ReconcileArgs | HelpArgs {
  const values = readOptions(
    argv,
    {
      target: { type: 'string' },
      truth: { type: 'string' },
      'truth-recheck': { type: 'string' },
      report: { type: 'string' },
      'allow-partial': { type: 'boolean' },
      help: { type: 'boolean' },
    },
    'args',
  );
  if (values.help === true) return { kind: 'help' };
  return {
    kind: 'run',
    targetPath: pathOf(values.target, env['SHUKKA_IMPORT_TARGET'], 'args'),
    truthPath: pathOf(values.truth, env['SHUKKA_TRUTH'], 'args'),
    truthRecheckPath: optionalPath(values['truth-recheck'], 'args'),
    reportPath: optionalPath(values.report, 'args'),
    allowPartial: values['allow-partial'] === true,
  };
}
