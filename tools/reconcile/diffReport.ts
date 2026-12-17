import { writeFileSync } from 'node:fs';
import { differenceLines } from '../common/output.ts';
import { unexpectedError, usageError } from '../common/errors.ts';
import { codeOf } from '../common/errors.ts';
import type { Difference } from '../common/summary.ts';

// 差の一覧の全件を、--report のファイルへ書く。先頭に注意の行。既存のファイルは上書きしない（flag 'wx'）。
// 置き場所の検査（根の外、または根の local-data/・data/ の無視されるところ）は、呼び出し側（run.ts）が済ませる。

export function writeDiffReport(path: string, differences: readonly Difference[]): void {
  try {
    writeFileSync(path, differenceLines(differences).join('\n') + '\n', {
      encoding: 'utf8',
      flag: 'wx',
    });
  } catch (error: unknown) {
    if (codeOf(error) === 'EEXIST') throw usageError('report', 'path');
    throw unexpectedError();
  }
}
