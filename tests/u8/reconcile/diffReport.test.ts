import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ToolError } from '../../../tools/common/errors.ts';
import { printDifferences } from '../../../tools/common/output.ts';
import type { Difference } from '../../../tools/common/summary.ts';
import { writeDiffReport } from '../../../tools/reconcile/diffReport.ts';
import { SMALL_KEY } from '../support/handTruth.ts';
import { capture } from '../support/runTool.ts';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'u8-diff-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

const WARNING = 'この出力には、実在のデータが含まれうる。コミットしない';

function diffs(count: number): Difference[] {
  return Array.from({ length: count }, (_, i) => ({
    ...SMALL_KEY,
    report: 'delivery-note' as const,
    item: 'item' + String(i),
    batchNo: null,
    expected: 'e' + String(i),
    actual: 'a' + String(i),
    kind: 'mismatch' as const,
  }));
}

describe('diffReport: 差の報告のファイル', () => {
  it('先頭に注意の行があり、全件が入る', () => {
    const path = join(dir, 'report.txt');
    writeDiffReport(path, diffs(300));
    const lines = readFileSync(path, 'utf8').trim().split('\n');
    expect(lines[0]).toBe(WARNING);
    expect(lines).toHaveLength(301);
  });

  it('既存のファイルは上書きせず、終了コード 2。中身は変わらない', () => {
    const path = join(dir, 'report.txt');
    writeFileSync(path, 'もとの内容', 'utf8');
    let error: unknown;
    try {
      writeDiffReport(path, diffs(1));
    } catch (e: unknown) {
      error = e;
    }
    expect(error).toBeInstanceOf(ToolError);
    expect((error as ToolError).exitCode).toBe(2);
    expect(readFileSync(path, 'utf8')).toBe('もとの内容');
  });

  it('画面には 200 件までと、残りの件数・総数が出て、先頭は注意の行', async () => {
    const run = await capture(() => {
      printDifferences(diffs(250));
      return 0;
    });
    const lines = run.stdout.split('\n');
    expect(lines[0]).toBe(WARNING);
    expect(lines).toHaveLength(1 + 200 + 1);
    expect(lines.at(-1)).toContain('ほか 50 件（総数 250）');
  });

  it('差が 0 件なら、何も出さず、ファイルも作らない（呼ばれない場合の確認）', async () => {
    const run = await capture(() => {
      printDifferences([]);
      return 0;
    });
    expect(run.stdout).toBe('');
    expect(existsSync(join(dir, 'report.txt'))).toBe(false);
  });
});
