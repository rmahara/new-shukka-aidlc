import { existsSync, rmSync } from 'node:fs';
import Database from 'better-sqlite3';
import { openDatabase, runWriteTransaction } from '../../src/server/db/database.ts';
import type { Db } from '../../src/server/db/database.ts';
import { ensureSchema } from '../../src/server/db/schema.ts';
import { parseImportArgs } from '../common/args.ts';
import { dataError, ToolError, unexpectedError, usageError } from '../common/errors.ts';
import { EXIT } from '../common/exitCodes.ts';
import type { ExitCode } from '../common/exitCodes.ts';
import {
  printFailure,
  printImportSummary,
  printLeftovers,
  printNotice,
  printUsage,
} from '../common/output.ts';
import { checkPlace, defaultContext, samePath } from '../common/paths.ts';
import type { PathContext } from '../common/paths.ts';
import type { ImportSummary } from '../common/summary.ts';
import { countLeftovers, withWorkspace } from '../common/workspace.ts';
import { loadConstraints } from './constraints.ts';
import { assertLegacyFile, assertNoSidecars, copyLegacy } from './legacyCopy.ts';
import { LEGACY_TABLES } from './legacySchema.ts';
import { LegacyReader } from './legacyReader.ts';
import { MAPPERS, TARGET_TABLES } from './mapping.ts';
import { postCheck } from './postCheck.ts';
import { SettingsAccumulator } from './settings.ts';
import { toToolError } from './sqliteError.ts';
import { MAX_PROBLEMS, Validator } from './validate.ts';
import type { ValidationResult } from './validate.ts';
import { Writer } from './writer.ts';

// 取り込みの流れ（security-design §5.1）。旧 DB のコピーを読み取り専用で読み、事前の検査 → 1 つの書き込み取引 →
// 書いた後の検査。失敗は ToolError（値・例外の文を持たない）。

export interface ImportOptions {
  readonly legacyPath: string;
  readonly targetPath: string;
  readonly confirmedFictional: boolean;
  readonly expectSampleCounts: boolean;
}

/** テストの差し込み。本番の呼び出しでは渡さない。 */
export interface ImportHooks {
  /** true なら、事前の検査を外す（書き込み中の制約違反の確かめ用）。 */
  readonly skipPreValidation?: boolean;
  /** 書き込みの 2 回目の読みで、行ごとに呼ぶ（途中で失敗させる確かめ用）。 */
  readonly beforeRow?: (table: string, index: number) => void;
  /** 旧の表を読むたびに呼ぶ（読みの回数を数える）。 */
  readonly onRead?: (table: string) => void;
}

export interface ImportDeps {
  readonly context?: PathContext;
  readonly hooks?: ImportHooks;
}

export interface ImportResult {
  readonly summary: ImportSummary;
  readonly ignoreChecked: boolean;
}

const SIDECAR_SUFFIXES = ['', '-wal', '-shm', '-journal'] as const;

/** 取り込み先が、なければ OK、あれば 11 の表（ある表だけ）が空であること。もとからあったかを返す。 */
function ensureTargetEmpty(path: string): boolean {
  if (!existsSync(path)) return false;
  let db: Database.Database;
  try {
    db = new Database(path, { readonly: true, fileMustExist: true });
  } catch {
    throw usageError('target');
  }
  try {
    for (const table of TARGET_TABLES) {
      const exists = db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
        .get(table);
      if (exists === undefined) continue;
      const row = db.prepare('SELECT COUNT(*) AS n FROM ' + table).get() as { n: number };
      if (row.n > 0) throw usageError(table);
    }
  } catch (error: unknown) {
    throw error instanceof ToolError ? error : usageError('target');
  } finally {
    db.close();
  }
  return true;
}

function validationPass(reader: LegacyReader): ValidationResult {
  const memory = openDatabase(':memory:');
  try {
    ensureSchema(memory);
    const validator = new Validator(loadConstraints(memory, TARGET_TABLES));
    for (const table of LEGACY_TABLES) {
      for (const raw of reader.iterate(table.name)) validator.feed(table.name, raw);
    }
    return validator.finish();
  } finally {
    memory.close();
  }
}

function failValidation(result: ValidationResult): void {
  if (result.problems.length > 0) throw dataError(result.problems, result.omitted);
}

/** 2 回目の読み。変換は 1 回目と同じ純粋な関数で、C9 の順に書く。読んだ行数を返す。 */
function writePass(
  reader: LegacyReader,
  writer: Writer,
  beforeRow: ImportHooks['beforeRow'],
): Record<string, number> {
  const read: Record<string, number> = {};
  for (const { name } of LEGACY_TABLES) {
    const settings = new SettingsAccumulator();
    let index = 0;
    for (const raw of reader.iterate(name)) {
      beforeRow?.(name, index);
      index += 1;
      if (name === 'M_SETTEI') {
        const found = settings.add(raw);
        if (found.length > 0) throw dataError(found.slice(0, MAX_PROBLEMS));
        continue;
      }
      const mapped = MAPPERS[name]?.(raw);
      if (mapped === undefined) throw unexpectedError();
      if (!mapped.ok) throw dataError(mapped.problems.slice(0, MAX_PROBLEMS));
      for (const part of mapped.parts) writer.write(part);
    }
    read[name] = index;
    if (name === 'M_SETTEI') writeSettings(settings, writer);
  }
  return read;
}

function writeSettings(settings: SettingsAccumulator, writer: Writer): void {
  const built = settings.build();
  if (built.problems.length > 0) throw dataError(built.problems.slice(0, MAX_PROBLEMS));
  for (const part of built.parts) writer.write(part);
}

function removeCreated(path: string): void {
  for (const suffix of SIDECAR_SUFFIXES) rmSync(path + suffix, { force: true });
}

function writeTarget(
  reader: LegacyReader,
  targetPath: string,
  validation: ValidationResult | undefined,
  options: ImportOptions,
  hooks: ImportHooks,
): ImportSummary['tables'] {
  const db: Db = openDatabase(targetPath);
  try {
    ensureSchema(db);
    return runWriteTransaction(db, () => {
      const writer = new Writer(db);
      const read = writePass(reader, writer, hooks.beforeRow);
      return postCheck(db, {
        read: validation?.read ?? read,
        toWrite: validation?.toWrite ?? writer.writtenCounts(),
        expectSampleCounts: options.expectSampleCounts,
      });
    });
  } finally {
    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
    } finally {
      db.close();
    }
  }
}

function importFromCopy(
  copyPath: string,
  targetPath: string,
  targetExisted: boolean,
  options: ImportOptions,
  hooks: ImportHooks,
  started: number,
): ImportSummary {
  const reader = LegacyReader.open(copyPath, hooks.onRead);
  try {
    const missing = reader.missingStructure();
    if (missing.length > 0) throw dataError(missing);
    let validation: ValidationResult | undefined;
    if (hooks.skipPreValidation !== true) {
      validation = validationPass(reader);
      failValidation(validation);
    }
    const tables = writeTarget(reader, targetPath, validation, options, hooks);
    return { tables, paddedByColumn: validation?.padded ?? {}, elapsedMs: Date.now() - started };
  } catch (error: unknown) {
    // 道具が新しく作ったファイルは、失敗で残さない（もとからあった空のファイルは消さない）。
    if (!targetExisted) removeCreated(targetPath);
    throw toToolError(error, { table: 'target' });
  } finally {
    reader.close();
  }
}

export function importLegacy(options: ImportOptions, deps: ImportDeps = {}): ImportResult {
  // 確認がなければ、何も読まない（NFR8.75）。
  if (!options.confirmedFictional) throw usageError('confirmed-fictional');
  const context = deps.context ?? defaultContext();
  const legacy = checkPlace(options.legacyPath, context);
  const target = checkPlace(options.targetPath, context);
  if (samePath(legacy.path, target.path)) throw usageError('path', 'path');
  assertLegacyFile(legacy.path);
  assertNoSidecars(legacy.path);
  const targetExisted = ensureTargetEmpty(target.path);
  const started = Date.now();
  const summary = withWorkspace(context, (dir) =>
    importFromCopy(
      copyLegacy(legacy.path, dir),
      target.path,
      targetExisted,
      options,
      deps.hooks ?? {},
      started,
    ),
  );
  return { summary, ignoreChecked: legacy.ignoreChecked && target.ignoreChecked };
}

/** 入口から呼ぶ。引数を読み、取り込み、出力し、終了コードを返す。 */
export function runImportCli(
  argv: readonly string[],
  env: Readonly<Record<string, string | undefined>>,
  deps: ImportDeps = {},
): ExitCode {
  try {
    const args = parseImportArgs(argv, env);
    if (args.kind === 'help') {
      printUsage('import-legacy');
      return EXIT.ok;
    }
    const context = deps.context ?? defaultContext();
    if (countLeftovers(context) > 0) printLeftovers(countLeftovers(context));
    if (!args.confirmedFictional) {
      printNotice('confirm-missing');
      return EXIT.usage;
    }
    const result = importLegacy(args, { ...deps, context });
    printImportSummary(result.summary);
    if (!result.ignoreChecked) printNotice('ignore-unchecked');
    return EXIT.ok;
  } catch (error: unknown) {
    const failure = error instanceof ToolError ? error : unexpectedError();
    printFailure(failure);
    if (failure.exitCode === EXIT.usage) printUsage('import-legacy');
    return failure.exitCode;
  }
}
