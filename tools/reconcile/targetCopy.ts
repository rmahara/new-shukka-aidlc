import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { dataError, usageError } from '../common/errors.ts';
import { countTargetTables } from '../import-legacy/counts.ts';
import type { TruthSlipKey } from './truthSchema.ts';

// 突き合わせは、取り込み先そのものでなく、一時のコピーで行う（NFR7.54）。取り込み先は、バイト列を読むだけ。

const SIDECARS = ['', '-wal', '-shm'] as const;

/** 取り込み先を、閉じた状態でコピーする。`-wal`・`-shm` があれば一緒に（書き込み途中の分も、コピーで開くと反映される）。 */
export function copyTarget(targetPath: string, workDir: string): string {
  if (!existsSync(targetPath)) throw usageError('target', 'path');
  const dest = join(workDir, 'target-copy.db');
  for (const suffix of SIDECARS) {
    if (existsSync(targetPath + suffix)) copyFileSync(targetPath + suffix, dest + suffix);
  }
  return dest;
}

function sha256(path: string): string {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

/**
 * コピーを確かめる。(1) 元とバイト列が同じ（元は、開かず、読むだけ。WAL の取り込み先を開くと、横に `-wal` を作るため）。
 * (2) コピーが、11 の表を持つ取り込み先である。違えば終了コード 2（何も比べない）。
 */
export function verifyCopy(targetPath: string, copyPath: string): void {
  for (const suffix of SIDECARS) {
    const original = targetPath + suffix;
    const copy = copyPath + suffix;
    if (existsSync(original) !== existsSync(copy)) throw usageError('target', 'path');
    if (existsSync(original) && sha256(original) !== sha256(copy))
      throw usageError('target', 'path');
  }
  let db: Database.Database;
  try {
    db = new Database(copyPath, { fileMustExist: true });
  } catch {
    throw usageError('target');
  }
  try {
    countTargetTables(db);
  } catch {
    // 11 の表がない（取り込み先ではない）。
    throw usageError('target');
  } finally {
    db.close();
  }
}

export interface DbInfo {
  /** 取り込み先の全伝票のキー。 */
  readonly slips: readonly TruthSlipKey[];
  /** 出荷日の一覧（小さい順・重複なし）。 */
  readonly dates: readonly string[];
  /** 使用中のビンの小数桁（重複なし）。 */
  readonly decimalPlaces: readonly number[];
}

export function readDbInfo(copyPath: string): DbInfo {
  const db = new Database(copyPath, { fileMustExist: true });
  try {
    const rows = db
      .prepare(
        'SELECT ship_date, ship_no, branch_no, slip_no FROM slips ORDER BY ship_date, ship_no, branch_no, slip_no',
      )
      .all() as { ship_date: string; ship_no: number; branch_no: number; slip_no: number }[];
    const places = db
      .prepare('SELECT DISTINCT decimal_places AS p FROM bins WHERE is_in_use = 1 ORDER BY 1')
      .all() as { p: number }[];
    const slips = rows.map((r) => ({
      shipDate: r.ship_date,
      shipNo: r.ship_no,
      branchNo: r.branch_no,
      slipNo: r.slip_no,
    }));
    return {
      slips,
      dates: [...new Set(slips.map((s) => s.shipDate))],
      decimalPlaces: places.map((r) => r.p),
    };
  } catch {
    throw dataError([{ table: 'slips', reason: 'shape' }]);
  } finally {
    db.close();
  }
}
